import { TeleCraft } from "../src/index.js";

async function main() {
  const tg = new TeleCraft();
  if (!tg.config.token || !tg.getDefaultChatId()) {
    throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_DEFAULT_CHAT_ID in .env");
  }

  const vote = await tg.polls.send({
    question: "Which caching strategy should our agent memory use?",
    options: ["Redis Streams", "SQLite WAL", "In-Memory LRU + Snapshot", "Postgres UNLOGGED"],
    isAnonymous: false,
    allowsMultipleAnswers: false
  });
  console.log("Decision poll sent:", vote);

  const quiz = await tg.polls.send({
    question: "Which Telegram Bot API method animates streaming AI drafts before finalizing?",
    options: ["editMessageLive", "sendMessageDraft", "streamReply", "sendTypingBuffer"],
    type: "quiz",
    correctOptionId: 1,
    explanation: "**sendMessageDraft** (Bot API 9.3+) streams ephemeral drafts cleanly before `sendMessage`."
  });
  console.log("Quiz sent:", quiz);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
