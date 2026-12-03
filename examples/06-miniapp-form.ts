import { TeleCraft } from "../src/index.js";

async function main() {
  const tg = new TeleCraft();
  if (!tg.config.token || !tg.getDefaultChatId()) {
    throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_DEFAULT_CHAT_ID in .env");
  }

  await tg.start({ polling: true, miniApp: true });

  const launched = await tg.miniApp.launch({
    messageText: "📝 **Configure Agent Alert Rules**\nOpen the form below to submit structured settings.",
    buttonText: "⚙️ Open Config Form",
    spec: {
      kind: "form",
      title: "Alert Rule Configurator",
      subtitle: "Submits structured JSON directly to the bot",
      submitLabel: "Save Alert Rule",
      fields: [
        { name: "service", label: "Service Name", type: "text", required: true, placeholder: "payments-api" },
        { name: "errorBudgetPct", label: "Error Threshold (%)", type: "number", defaultValue: 1.5 },
        {
          name: "severity",
          label: "Severity",
          type: "select",
          defaultValue: "high",
          options: [
            { label: "Low", value: "low" },
            { label: "Medium", value: "medium" },
            { label: "High", value: "high" }
          ]
        },
        { name: "pagerDuty", label: "Notify PagerDuty on breach", type: "checkbox", defaultValue: true }
      ]
    }
  });

  console.log("Mini App launched:", launched);
  console.log("Waiting up to 120s for web_app_data submission...");

  const ev = await tg.events.waitForEvent({ types: ["web_app_data"] }, 120_000);
  console.log("Received Mini App submission:", ev);

  await tg.stop();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
