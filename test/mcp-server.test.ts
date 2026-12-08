import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { TeleCraft } from "../src/index.js";
import { createTeleCraftMcpServer } from "../src/mcp/server.js";

function createMockTeleCraft() {
  const calls: Array<{ method: string; payload: Record<string, unknown> }> = [];
  let nextMsgId = 300;

  const tg = new TeleCraft({
    token: "12345:TEST_TOKEN",
    defaultChatId: 777,
    polling: false,
    streamIntervalMs: 100,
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
          chat: { id: Number(rec.payload.chat_id ?? 777), type: "private" },
          text: String(rec.payload.text ?? "")
        }
      } as never;
    }

    if (method === "sendPoll") {
      nextMsgId++;
      return {
        ok: true,
        result: {
          message_id: nextMsgId,
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(rec.payload.chat_id ?? 777), type: "private" },
          poll: {
            id: "poll_99",
            question: String(rec.payload.question ?? ""),
            options: [],
            total_voter_count: 0,
            is_closed: false,
            is_anonymous: true,
            type: String(rec.payload.type ?? "regular"),
            allows_multiple_answers: false
          }
        }
      } as never;
    }

    if (method === "createForumTopic") {
      return {
        ok: true,
        result: {
          message_thread_id: 4096,
          name: String(rec.payload.name ?? ""),
          icon_color: 0x6fb9f0
        }
      } as never;
    }

    return { ok: true, result: true } as never;
  });

  return { tg, calls };
}

describe("TeleCraft MCP Server", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const fn of cleanups) {
      await fn();
    }
    cleanups.length = 0;
  });

  it("registers all 24 tools, 6 prompts, and 5 resources and executes tool calls cleanly", async () => {
    const { tg, calls } = createMockTeleCraft();
    const mcpServer = createTeleCraftMcpServer(tg);
    const client = new Client({ name: "test-client", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await mcpServer.connect(serverTransport);
    await client.connect(clientTransport);

    cleanups.push(async () => {
      await client.close();
      await mcpServer.close();
      await tg.stop();
    });

    const toolsRes = await client.listTools();
    expect(toolsRes.tools).toHaveLength(24);

    const promptsRes = await client.listPrompts();
    expect(promptsRes.prompts).toHaveLength(6);

    const resourcesRes = await client.listResources();
    expect(resourcesRes.resources).toHaveLength(5);

    const profilesRes = await client.readResource({ uri: "telecraft://playbook/profiles" });
    expect((profilesRes.contents[0] as { text: string }).text).toContain("Minimal");

    // 1. Read playbook resource & prompt
    const matrixRes = await client.readResource({ uri: "telecraft://playbook/decision-matrix" });
    expect(matrixRes.contents[0]).toMatchObject({
      mimeType: "text/markdown"
    });
    expect((matrixRes.contents[0] as { text: string }).text).toContain("tg_thinking_start");

    const promptRes = await client.getPrompt({ name: "telegram_ux_guide" });
    expect(promptRes.messages[0].content).toMatchObject({ type: "text" });

    // 2. Thinking start -> update -> finish
    const startRes = await client.callTool({
      name: "tg_thinking_start",
      arguments: {
        reply_to_message_id: 10,
        status: "searching",
        initial_thought: "Inspecting logs",
        react: "👀"
      }
    });
    const startJson = JSON.parse((startRes.content as Array<{ text: string }>)[0].text);
    expect(startJson.session_id).toMatch(/^think_/);

    await client.callTool({
      name: "tg_thinking_update",
      arguments: {
        session_id: startJson.session_id,
        thought_step: "Found bottleneck",
        append_text: "Fixing timeout...",
        force: true
      }
    });

    const finishRes = await client.callTool({
      name: "tg_thinking_finish",
      arguments: {
        session_id: startJson.session_id,
        final_text: "**Fixed!**",
        show_thinking: "expandable",
        react_emoji: "✅"
      }
    });
    const finishJson = JSON.parse((finishRes.content as Array<{ text: string }>)[0].text);
    expect(finishJson.messageIds).toHaveLength(1);

    // 3. Card, React, Poll, Progress Card, Forum Topic
    await client.callTool({
      name: "tg_send_card",
      arguments: {
        badge: "✨",
        title: "Summary",
        fields: [{ label: "Status", value: "OK" }]
      }
    });

    await client.callTool({
      name: "tg_react",
      arguments: { message_id: 10, emojis: ["🔥"] }
    });

    const pollRes = await client.callTool({
      name: "tg_send_poll",
      arguments: {
        question: "Pick option?",
        options: ["A", "B"]
      }
    });
    const pollJson = JSON.parse((pollRes.content as Array<{ text: string }>)[0].text);
    expect(pollJson.pollId).toBe("poll_99");

    const progRes = await client.callTool({
      name: "tg_progress_card",
      arguments: {
        card_id: "job-1",
        title: "Deploy",
        steps: [
          { label: "Build", status: "done" },
          { label: "Test", status: "running" }
        ]
      }
    });
    const progJson = JSON.parse((progRes.content as Array<{ text: string }>)[0].text);
    expect(progJson.cardId).toBe("job-1");

    const topicRes = await client.callTool({
      name: "tg_create_topic",
      arguments: {
        name: "Release v2",
        icon_color: "blue"
      }
    });
    const topicJson = JSON.parse((topicRes.content as Array<{ text: string }>)[0].text);
    expect(topicJson.threadId).toBe(4096);

    const methods = calls.map((c) => c.method);
    expect(methods).toContain("sendMessageDraft");
    expect(methods).toContain("sendPoll");
    expect(methods).toContain("createForumTopic");

    // 4. Verify tool annotations, abort: true on tg_thinking_finish, and structured isError recovery hints
    const getInfoTool = toolsRes.tools.find((t) => t.name === "tg_get_chat_info");
    expect(getInfoTool?.annotations?.readOnlyHint).toBe(true);
    const delTool = toolsRes.tools.find((t) => t.name === "tg_delete_message");
    expect(delTool?.annotations?.destructiveHint).toBe(true);

    const s2 = await client.callTool({
      name: "tg_thinking_start",
      arguments: { status: "thinking" }
    });
    const s2Json = JSON.parse((s2.content as Array<{ text: string }>)[0].text);
    const abortRes = await client.callTool({
      name: "tg_thinking_finish",
      arguments: {
        session_id: s2Json.session_id,
        abort: true,
        abort_reason: "User switched topic"
      }
    });
    expect(JSON.parse((abortRes.content as Array<{ text: string }>)[0].text)).toMatchObject({
      session_id: s2Json.session_id,
      aborted: true
    });

    // Trigger structured error (missing file path on tg_send_media)
    const errRes = await client.callTool({
      name: "tg_send_media",
      arguments: {
        type: "document",
        source: "./definitely-does-not-exist-file.pdf"
      }
    });
    expect(errRes.isError).toBe(true);
    const errJson = JSON.parse((errRes.content as Array<{ text: string }>)[0].text);
    expect(errJson.error).toContain("Media file not found");
    expect(errJson.hint).toContain("Verify the local file path");
  });
});
