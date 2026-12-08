import { describe, expect, it } from "vitest";
import { TeleCraft } from "../src/index.js";

interface ApiCallRecord {
  method: string;
  payload: Record<string, unknown>;
}

function createMockTeleCraft(options: { failDraft?: boolean } = {}) {
  const calls: ApiCallRecord[] = [];
  let nextMsgId = 100;

  const tg = new TeleCraft({
    token: "12345:TEST_TOKEN",
    defaultChatId: 999,
    polling: false,
    streamIntervalMs: 100,
    logLevel: "silent"
  });

  tg.client.api.config.use(async (_prev, method, payload) => {
    const rec = { method, payload: payload as Record<string, unknown> };
    calls.push(rec);

    if (method === "sendMessageDraft" && options.failDraft) {
      return {
        ok: false,
        error_code: 400,
        description: "Bad Request: method sendMessageDraft is only available in private chats"
      } as never;
    }

    if (method === "sendMessage") {
      nextMsgId++;
      return {
        ok: true,
        result: {
          message_id: nextMsgId,
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(rec.payload.chat_id ?? 999), type: "private" },
          text: String(rec.payload.text ?? "")
        }
      } as never;
    }

    return { ok: true, result: true } as never;
  });

  return { tg, calls };
}

describe("ThinkingManager", () => {
  it("streams via sendMessageDraft and finalizes with expandable thoughts and reactions", async () => {
    const { tg, calls } = createMockTeleCraft({ failDraft: false });

    const session = await tg.thinking.start({
      replyToMessageId: 55,
      status: "searching",
      initialThought: "Scanning codebase",
      react: "👀"
    });

    await session.step("Found root cause", "coding");
    await session.update({ text: "Patching auth.ts...", force: true });

    const finished = await session.finish({
      finalText: "**Done!** Issue resolved.",
      showThinking: "expandable",
      reactEmoji: "✅"
    });

    expect(finished.mode).toBe("draft");
    expect(finished.messageIds).toHaveLength(1);

    const methods = calls.map((c) => c.method);
    expect(methods).toContain("setMessageReaction");
    expect(methods).toContain("sendChatAction");
    expect(methods).toContain("sendMessageDraft");
    expect(methods).toContain("sendMessage");

    const finalMsg = calls.find((c) => c.method === "sendMessage");
    expect(String(finalMsg?.payload.text)).toContain("<blockquote expandable>");
    expect(String(finalMsg?.payload.text)).toContain("Scanning codebase");
    expect(String(finalMsg?.payload.text)).toContain("<b>Done!</b> Issue resolved.");

    const reactions = calls.filter((c) => c.method === "setMessageReaction");
    expect(reactions).toHaveLength(2);
    expect(JSON.stringify(reactions[0].payload.reaction)).toContain("👀");
    expect(JSON.stringify(reactions[1].payload.reaction)).toContain("✅");
  });

  it("automatically falls back to sendMessage + editMessageText when sendMessageDraft fails", async () => {
    const { tg, calls } = createMockTeleCraft({ failDraft: true });

    const session = await tg.thinking.start({
      chatId: -100123,
      status: "thinking",
      initialThought: "Analyzing group thread"
    });

    await session.step("Synthesizing answer");
    const finished = await session.finish({
      finalText: "Fallback **worked** cleanly."
    });

    expect(finished.mode).toBe("edit");
    const methods = calls.map((c) => c.method);
    expect(methods).toContain("sendMessageDraft");
    expect(methods).toContain("sendMessage");
    expect(methods).toContain("editMessageText");
  });

  it("aborts cleanly, edits fallback message, sets ❌ reaction, and clears session", async () => {
    const { tg, calls } = createMockTeleCraft({ failDraft: true });

    const session = await tg.thinking.start({
      chatId: -100123,
      replyToMessageId: 88,
      status: "thinking",
      react: "👀"
    });

    expect(tg.thinking.getSession(session.sessionId)).toBeDefined();
    await session.abort("Interrupted by user");
    expect(tg.thinking.getSession(session.sessionId)).toBeUndefined();

    const edited = calls.find((c) => c.method === "editMessageText");
    expect(String(edited?.payload.text)).toContain("Interrupted by user");

    const reactions = calls.filter((c) => c.method === "setMessageReaction");
    expect(JSON.stringify(reactions[reactions.length - 1].payload.reaction)).toContain("❌");

    await tg.stop();
  });

  it("flushes trailing throttled updates automatically and reacts to stop_generation events", async () => {
    const { tg, calls } = createMockTeleCraft({ failDraft: false });

    const session = await tg.thinking.start({
      chatId: 999,
      status: "writing",
      canStop: true
    });

    // Rapid unforced burst immediately after start should schedule a trailing flush
    await session.stream("Hello ");
    await session.stream("world!");

    await new Promise((r) => setTimeout(r, 180));
    const drafts = calls.filter((c) => c.method === "sendMessageDraft");
    expect(drafts.some((d) => String(d.payload.text).includes("Hello world!"))).toBe(true);

    // Inject native stop_generation event from user
    const active = tg.thinking.getSession(session.sessionId);
    tg.events.injectEvent({
      type: "stop_generation",
      chatId: 999,
      draftId: active?.draftId
    });

    await new Promise((r) => setTimeout(r, 60));
    expect(tg.thinking.getSession(session.sessionId)).toBeUndefined();
    await tg.stop();
  });

  it("serializes concurrent update and finish calls without sending duplicate fallback messages", async () => {
    const { tg, calls } = createMockTeleCraft({ failDraft: true });

    const session = await tg.thinking.start({
      chatId: -100123,
      status: "thinking"
    });

    const [, finished] = await Promise.all([
      session.update({ appendText: "late chunk", force: true }),
      session.finish({ finalText: "Final **answer**" })
    ]);

    expect(finished.messageIds).toHaveLength(1);
    const sentMessages = calls.filter((c) => c.method === "sendMessage");
    expect(sentMessages).toHaveLength(1);

    const lastEdit = calls.filter((c) => c.method === "editMessageText").pop();
    expect(String(lastEdit?.payload.text)).toContain("<b>answer</b>");
    await tg.stop();
  });
});
