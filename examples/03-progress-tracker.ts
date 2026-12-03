import { TeleCraft } from "../src/index.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const tg = new TeleCraft();
  if (!tg.config.token || !tg.getDefaultChatId()) {
    throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_DEFAULT_CHAT_ID in .env");
  }

  const cardId = "ci-build-demo";

  await tg.progress.upsert({
    cardId,
    title: "Nightly CI & Security Pipeline",
    subtitle: "Branch: main",
    steps: [
      { label: "Install & Typecheck", status: "running" },
      { label: "Unit & Integration Tests", status: "pending" },
      { label: "Container Image Build", status: "pending" },
      { label: "Deploy Staging", status: "pending" }
    ]
  });

  await sleep(1200);
  await tg.progress.upsert({
    cardId,
    title: "Nightly CI & Security Pipeline",
    subtitle: "Branch: main",
    steps: [
      { label: "Install & Typecheck", status: "done", detail: "1.4s" },
      { label: "Unit & Integration Tests", status: "running", detail: "running 64 specs" },
      { label: "Container Image Build", status: "pending" },
      { label: "Deploy Staging", status: "pending" }
    ]
  });

  await sleep(1200);
  await tg.progress.upsert({
    cardId,
    title: "Nightly CI & Security Pipeline",
    subtitle: "Branch: main",
    steps: [
      { label: "Install & Typecheck", status: "done", detail: "1.4s" },
      { label: "Unit & Integration Tests", status: "done", detail: "64/64 passed" },
      { label: "Container Image Build", status: "done", detail: "linux/amd64" },
      { label: "Deploy Staging", status: "done", detail: "healthy" }
    ],
    percent: 100,
    footer: "Pipeline completed in 6.2s",
    buttons: [[{ type: "url", text: "🌐 Open Staging", url: "https://example.com/staging" }]]
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
