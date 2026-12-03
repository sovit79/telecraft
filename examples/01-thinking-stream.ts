import { TeleCraft } from "../src/index.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const tg = new TeleCraft();
  const chatId = tg.getDefaultChatId();
  if (!tg.config.token || !chatId) {
    throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_DEFAULT_CHAT_ID in .env");
  }

  // Start a live thinking stream (uses Bot API 9.3+ sendMessageDraft, or auto-falls back to live edits)
  const thought = await tg.thinking.start({
    chatId,
    status: "searching",
    initialThought: "Scanning project configuration and logs",
    react: "👀"
  });

  await sleep(800);
  await thought.step("Found latency spike in redis-cache.ts", "coding");
  await thought.update({ progress: 45, force: true });

  await sleep(800);
  await thought.stream("Root cause identified: connection pool was capped at 4.\n\n", "writing");
  await sleep(750);
  await thought.stream("Recommending pool size = 24 with exponential backoff.");

  await sleep(600);
  const result = await thought.finish({
    finalText: [
      "### ✅ Analysis Complete",
      "",
      "Increased the Redis pool limit from `4` to `24` and enabled `keepAlive`.",
      "",
      "| Metric | Before | After |",
      "| --- | --- | --- |",
      "| P95 Latency | 420ms | 19ms |",
      "| Timeouts/hr | 34 | 0 |",
      "",
      "Preview secret token: ||tc_live_demo_secret||"
    ].join("\n"),
    showThinking: "expandable",
    thinkingTitle: "💭 Agent Reasoning (3 steps)",
    buttons: [
      [
        { type: "callback", text: "🧪 Run Benchmark", callbackData: "bench:run" },
        { type: "copy_text", text: "📋 Copy Config", copyText: "REDIS_POOL_SIZE=24" }
      ]
    ],
    reactEmoji: "✅"
  });

  console.log("Finalized message:", result);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
