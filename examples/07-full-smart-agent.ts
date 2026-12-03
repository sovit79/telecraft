import { TeleCraft } from "../src/index.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Full showcase bot that routes each command to the most expressive Telegram UX pattern.
 */
async function main() {
  const tg = new TeleCraft();
  if (!tg.config.token) {
    throw new Error("Set TELEGRAM_BOT_TOKEN in .env");
  }

  await tg.messages.setCommands({
    commands: [
      { command: "think", description: "Live thinking stream + collapsible thought process" },
      { command: "progress", description: "Live-updating multi-step progress card" },
      { command: "approve", description: "Interactive approval card with button callback" },
      { command: "quiz", description: "Interactive Telegram quiz with explanation" },
      { command: "card", description: "Rich card with fields, details, and copy button" }
    ]
  });

  tg.events.subscribe(async (ev) => {
    if (ev.type !== "message") return;
    const text = ev.text.trim();
    const chatId = ev.chatId;
    const threadId = ev.threadId;
    const replyToMessageId = ev.messageId;

    if (text.startsWith("/think")) {
      const s = await tg.thinking.start({
        chatId,
        threadId,
        replyToMessageId,
        status: "thinking",
        initialThought: "Parsing your question",
        react: "👀"
      });
      await sleep(700);
      await s.step("Cross-checking architecture notes", "searching");
      await sleep(700);
      await s.stream("Here is the concise summary:\n\n");
      await s.finish({
        finalText: "**Answer:** Use `sendMessageDraft` for fluid live previews and `<blockquote expandable>` to keep reasoning tidy.",
        showThinking: "expandable",
        reactEmoji: "✅"
      });
      return;
    }

    if (text.startsWith("/progress")) {
      const cardId = `job-${Date.now()}`;
      await tg.progress.upsert({
        chatId,
        threadId,
        replyToMessageId,
        cardId,
        title: "Smart Agent Task Runner",
        steps: [
          { label: "Collect context", status: "running" },
          { label: "Synthesize report", status: "pending" },
          { label: "Verify output", status: "pending" }
        ]
      });
      await sleep(900);
      await tg.progress.upsert({
        chatId,
        threadId,
        cardId,
        title: "Smart Agent Task Runner",
        steps: [
          { label: "Collect context", status: "done", detail: "12 files" },
          { label: "Synthesize report", status: "done", detail: "1.1k tokens" },
          { label: "Verify output", status: "done", detail: "0 warnings" }
        ],
        percent: 100
      });
      return;
    }

    if (text.startsWith("/approve")) {
      await tg.ui.askApproval({
        chatId,
        threadId,
        replyToMessageId,
        title: "Run automated cleanup?",
        body: "Will prune **42 stale preview branches**.",
        wait: true,
        timeoutMs: 60_000
      });
      return;
    }

    if (text.startsWith("/quiz")) {
      await tg.polls.send({
        chatId,
        threadId,
        replyToMessageId,
        question: "What is Telegram's callback_data max byte limit?",
        options: ["32 bytes", "64 bytes", "256 bytes", "1024 bytes"],
        type: "quiz",
        correctOptionId: 1,
        explanation: "Telegram limits `callback_data` to **64 bytes** — TeleCraft auto-hashes longer payloads transparently!"
      });
      return;
    }

    if (text.startsWith("/card")) {
      await tg.ui.sendCard({
        chatId,
        threadId,
        replyToMessageId,
        badge: "✨",
        title: "TeleCraft Capabilities",
        body: "Rich cards support **Markdown**, tables, ||spoilers||, and collapsible quotes.",
        fields: [
          { label: "Streaming", value: "sendMessageDraft + edit fallback" },
          { label: "Buttons", value: "callback, url, web_app, copy_text" }
        ],
        details: "Expandable logs or reasoning live cleanly inside here.",
        buttons: [[{ type: "copy_text", text: "📋 Copy Install Cmd", copyText: "npx telecraft demo" }]]
      });
    }
  });

  await tg.start({ polling: true });
  console.log("Smart Showcase Agent is running. Send /think, /progress, /approve, /quiz, or /card in Telegram!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
