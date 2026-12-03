import { TeleCraft } from "../src/index.js";

async function main() {
  const tg = new TeleCraft();
  if (!tg.config.token || !tg.getDefaultChatId()) {
    throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_DEFAULT_CHAT_ID in .env");
  }

  // Note: Requires a supergroup with Topics enabled and bot admin rights (can_manage_topics)
  const topic = await tg.topics.create({
    name: "🚀 Release v2.4 Workspace",
    iconColor: "blue"
  });
  console.log("Created topic:", topic);

  await tg.ui.sendCard({
    threadId: topic.threadId,
    badge: "🧵",
    title: "Dedicated Thread Initialized",
    body: "All release checks, approvals, and rollouts for **v2.4** will live in this topic.",
    fields: [
      { label: "Thread ID", value: String(topic.threadId) },
      { label: "Owner", value: "Release Agent" }
    ]
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
