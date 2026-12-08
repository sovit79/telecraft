import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { InputFile } from "grammy";
import { afterEach, describe, expect, it } from "vitest";
import { RuntimeState, TeleCraft, resolveInputSource } from "../src/index.js";

describe("RuntimeState persistence, EventHub webhook & MediaUX", () => {
  const tmpFiles: string[] = [];

  afterEach(() => {
    for (const f of tmpFiles) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
    tmpFiles.length = 0;
  });

  it("persists >64-byte callbacks and progress cards to disk and restores them on restart", () => {
    const stateFile = path.join(os.tmpdir(), `telecraft-state-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
    tmpFiles.push(stateFile);

    const state1 = new RuntimeState({ stateFile, maxProgressCards: 2 });
    const longCb = "action:approve:deployment:" + "z".repeat(100);
    const shortId = state1.registerCallback(longCb);
    state1.setProgressCard("card-1", {
      cardId: "card-1",
      chatId: 123,
      messageId: 10,
      title: "Build 1",
      updatedAt: 1000
    });
    state1.setProgressCard("card-2", {
      cardId: "card-2",
      chatId: 123,
      messageId: 11,
      title: "Build 2",
      updatedAt: 2000
    });
    // Adding 3rd card should evict oldest ("card-1")
    state1.setProgressCard("card-3", {
      cardId: "card-3",
      chatId: 123,
      messageId: 12,
      title: "Build 3",
      updatedAt: 3000
    });
    state1.flushToDisk();

    expect(state1.progressCards.has("card-1")).toBe(false);
    expect(state1.progressCards.has("card-2")).toBe(true);
    expect(state1.progressCards.has("card-3")).toBe(true);

    const state2 = new RuntimeState({ stateFile });
    expect(state2.resolveCallback(shortId)).toBe(longCb);
    expect(state2.progressCards.get("card-3")?.messageId).toBe(12);
  });

  it("ingests webhook updates (message & edited_message) via EventHub.handleUpdate", async () => {
    const tg = new TeleCraft({
      token: "12345:TEST_TOKEN",
      polling: false,
      logLevel: "silent"
    });

    // Mock getMe so bot.init() succeeds offline
    tg.client.api.config.use(async (_prev, method) => {
      if (method === "getMe") {
        return {
          ok: true,
          result: {
            id: 999999,
            is_bot: true,
            first_name: "TeleCraftTest",
            username: "telecraft_test_bot",
            can_join_groups: true,
            can_read_all_group_messages: false,
            supports_inline_queries: false
          }
        } as never;
      }
      return { ok: true, result: true } as never;
    });

    await tg.events.handleUpdate({
      update_id: 1,
      message: {
        message_id: 77,
        date: 1700000000,
        chat: { id: 555, type: "private", first_name: "Bob" },
        from: { id: 555, is_bot: false, first_name: "Bob", username: "bob" },
        text: "Hello webhook!"
      }
    });

    await tg.events.handleUpdate({
      update_id: 2,
      edited_message: {
        message_id: 77,
        date: 1700000000,
        edit_date: 1700000010,
        chat: { id: 555, type: "private", first_name: "Bob" },
        from: { id: 555, is_bot: false, first_name: "Bob", username: "bob" },
        text: "Hello edited webhook!"
      }
    });

    const msgs = tg.events.getRecentEvents({ types: ["message", "edited_message"], chatId: 555 });
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({ type: "message", text: "Hello webhook!" });
    expect(msgs[1]).toMatchObject({ type: "edited_message", text: "Hello edited webhook!" });

    await tg.stop();
  });

  it("resolves Buffer, data URI, base64:, rejects missing local paths, and truncates long HTML captions safely", async () => {
    expect(resolveInputSource(Buffer.from("hello"), "hello.txt")).toBeInstanceOf(InputFile);
    expect(resolveInputSource("data:image/png;base64,iVBORw0KGgo=")).toBeInstanceOf(InputFile);
    expect(resolveInputSource("base64:SGVsbG8=")).toBeInstanceOf(InputFile);
    expect(resolveInputSource("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(resolveInputSource("AgACAgIAAxkBAAI")).toBe("AgACAgIAAxkBAAI");
    expect(() => resolveInputSource("./no/such/file.png")).toThrow(/Media file not found/);

    const calls: Array<{ method: string; payload: Record<string, unknown> }> = [];
    const tg = new TeleCraft({
      token: "12345:TEST_TOKEN",
      defaultChatId: 123,
      polling: false,
      logLevel: "silent"
    });
    tg.client.api.config.use(async (_prev, method, payload) => {
      calls.push({ method, payload: payload as Record<string, unknown> });
      return {
        ok: true,
        result: { message_id: 401, date: 1700000000, chat: { id: 123, type: "private" } }
      } as never;
    });

    await tg.media.send({
      type: "photo",
      source: "https://example.com/chart.png",
      caption: `**Very long bold caption** ${"detail ".repeat(220)}`,
      protectContent: true,
      disableNotification: true
    });

    const sent = calls.find((c) => c.method === "sendPhoto");
    const caption = String(sent?.payload.caption ?? "");
    expect(caption.length).toBeLessThanOrEqual(1020);
    expect((caption.match(/<b>/g) || []).length).toBe((caption.match(/<\/b>/g) || []).length);
    expect(sent?.payload.protect_content).toBe(true);
    expect(sent?.payload.disable_notification).toBe(true);

    await tg.stop();
  });
});
