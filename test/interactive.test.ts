import { describe, expect, it } from "vitest";
import { TeleCraft } from "../src/index.js";

function createMockTeleCraft() {
  const calls: Array<{ method: string; payload: Record<string, unknown> }> = [];
  let nextMsgId = 200;

  const tg = new TeleCraft({
    token: "12345:TEST_TOKEN",
    defaultChatId: -100555,
    polling: false,
    logLevel: "silent"
  });

  tg.client.api.config.use(async (_prev, method, payload) => {
    const rec = { method, payload: payload as Record<string, unknown> };
    calls.push(rec);

    if (method === "sendMessage") {
      nextMsgId++;
      return {
        ok: true,
        result: {
          message_id: nextMsgId,
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(rec.payload.chat_id ?? -100555), type: "supergroup" },
          text: String(rec.payload.text ?? "")
        }
      } as never;
    }

    return { ok: true, result: true } as never;
  });

  return { tg, calls };
}

describe("InteractiveUI & RuntimeState", () => {
  it("shortens >64-byte callback payloads and resolves them back on click", async () => {
    const { tg, calls } = createMockTeleCraft();
    const longPayload = "action:deploy:" + "x".repeat(120);

    await tg.ui.sendCard({
      badge: "🚀",
      title: "Deploy Ready",
      body: "Click below to confirm.",
      fields: [{ label: "Env", value: "prod" }],
      details: "Detailed logs line 1\nDetailed logs line 2",
      buttons: [
        [
          { type: "callback", text: "Deploy", callbackData: longPayload },
          { type: "copy_text", text: "Copy", copyText: "abc123" }
        ]
      ]
    });

    const sent = calls.find((c) => c.method === "sendMessage");
    const markup = sent?.payload.reply_markup as {
      inline_keyboard: Array<Array<{ callback_data?: string }>>;
    };
    const compact = markup.inline_keyboard[0][0].callback_data!;
    expect(Buffer.byteLength(compact, "utf8")).toBeLessThanOrEqual(64);
    expect(compact.startsWith("tc:")).toBe(true);
    expect(tg.state.resolveCallback(compact)).toBe(longPayload);
  });

  it("handles askApproval wait flow and edits the card with actor & decision", async () => {
    const { tg, calls } = createMockTeleCraft();

    const approvalPromise = tg.ui.askApproval({
      title: "Drop staging DB?",
      body: "Irreversible operation.",
      wait: true,
      timeoutMs: 5000
    });

    // Wait one microtask tick so sendMessage completes and waiter is registered
    await new Promise((r) => setTimeout(r, 40));

    const sent = calls.find((c) => c.method === "sendMessage");
    const markup = sent?.payload.reply_markup as {
      inline_keyboard: Array<Array<{ callback_data?: string }>>;
    };
    const approveData = markup.inline_keyboard[0][0].callback_data!;

    tg.events.injectEvent({
      type: "callback_query",
      chatId: -100555,
      messageId: 201,
      callbackQueryId: "cbq_1",
      data: approveData,
      user: { id: 42, username: "alice", firstName: "Alice" }
    });

    const result = await approvalPromise;
    expect(result.approved).toBe(true);
    expect(result.decision).toBe("approve");
    expect(result.timedOut).toBe(false);
    expect(result.user?.username).toBe("alice");

    const edited = calls.find((c) => c.method === "editMessageText");
    expect(String(edited?.payload.text)).toContain("Approved");
    expect(String(edited?.payload.text)).toContain("@alice");
  });

  it("handles askChoice timeout cleanly", async () => {
    const { tg, calls } = createMockTeleCraft();

    const res = await tg.ui.askChoice({
      title: "Pick region",
      options: [
        { id: "us", label: "US" },
        { id: "eu", label: "EU" }
      ],
      wait: true,
      timeoutMs: 40
    });

    expect(res.timedOut).toBe(true);
    expect(res.selectedId).toBeUndefined();
    const edited = calls.find((c) => c.method === "editMessageText");
    expect(String(edited?.payload.text)).toContain("timed out");
  });

  it("enforces allowedUserIds on askApproval and renders inline fields side-by-side", async () => {
    const { tg, calls } = createMockTeleCraft();

    const approvalPromise = tg.ui.askApproval({
      title: "Deploy to Prod?",
      fields: [
        { label: "Env", value: "prod", inline: true },
        { label: "Region", value: "ap-northeast-2", inline: true },
        { label: "Owner", value: "@alice" }
      ],
      allowedUserIds: [42],
      wait: true,
      timeoutMs: 5000
    });

    await new Promise((r) => setTimeout(r, 40));

    const sent = calls.find((c) => c.method === "sendMessage");
    expect(String(sent?.payload.text)).toContain("• <b>Env:</b> prod  ·  <b>Region:</b> ap-northeast-2");
    expect(String(sent?.payload.text)).toContain("• <b>Owner:</b> @alice");

    const markup = sent?.payload.reply_markup as {
      inline_keyboard: Array<Array<{ callback_data?: string }>>;
    };
    const approveData = markup.inline_keyboard[0][0].callback_data!;

    // Unauthorized user clicks first -> should receive denial toast and keep waiting
    tg.events.injectEvent({
      type: "callback_query",
      chatId: -100555,
      messageId: 201,
      callbackQueryId: "cbq_unauth",
      data: approveData,
      user: { id: 999, username: "mallory" }
    });

    await new Promise((r) => setTimeout(r, 40));

    // Authorized user clicks -> should resolve
    tg.events.injectEvent({
      type: "callback_query",
      chatId: -100555,
      messageId: 201,
      callbackQueryId: "cbq_auth",
      data: approveData,
      user: { id: 42, username: "alice" }
    });

    const result = await approvalPromise;
    expect(result.approved).toBe(true);
    expect(result.user?.id).toBe(42);

    const answers = calls.filter((c) => c.method === "answerCallbackQuery");
    expect(answers.some((a) => String(a.payload.text).includes("Only authorized users"))).toBe(true);
    expect(answers.some((a) => String(a.payload.text).includes("Approved!"))).toBe(true);
  });
});
