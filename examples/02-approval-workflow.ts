import { TeleCraft } from "../src/index.js";

async function main() {
  const tg = new TeleCraft();
  if (!tg.config.token || !tg.getDefaultChatId()) {
    throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_DEFAULT_CHAT_ID in .env");
  }

  await tg.start({ polling: true });
  console.log("Waiting for user to click Approve / Reject in Telegram...");

  const decision = await tg.ui.askApproval({
    title: "Deploy api-gateway v2.4.1 to Production?",
    body: "Includes **3 schema migrations** and rotates the edge signing key.",
    fields: [
      { label: "Environment", value: "prod-ap-northeast-2" },
      { label: "Commit", value: "8f3c21a" },
      { label: "Rollback Ready", value: "Yes (< 15s)" }
    ],
    details: "ALTER TABLE sessions ADD COLUMN device_fingerprint TEXT;",
    approveLabel: "🚀 Approve Deploy",
    rejectLabel: "🛑 Abort",
    extraActions: [{ id: "canary", label: "🐤 Canary 10% Only" }],
    wait: true,
    timeoutMs: 120_000
  });

  console.log("Approval outcome:", decision);
  await tg.stop();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
