import { markdownToTelegramHtml } from "../format/markdown.js";
import { renderMiniAppHtml } from "../miniapp/templates.js";
import { renderCardHtml } from "../ux/interactive.js";
import { renderProgressCardHtml } from "../ux/progress.js";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  magenta: "\x1b[35m",
  blue: "\x1b[34m"
};

function box(title: string, lines: string[], color = C.cyan): void {
  const width = 72;
  const top = `${color}┌─ ${C.bold}${title}${C.reset}${color} ${"─".repeat(Math.max(2, width - title.length - 4))}┐${C.reset}`;
  const bottom = `${color}└${"─".repeat(width)}┘${C.reset}`;
  process.stdout.write(`${top}\n`);
  for (const raw of lines) {
    for (const line of raw.split("\n")) {
      process.stdout.write(`${color}│${C.reset} ${line}\n`);
    }
  }
  process.stdout.write(`${bottom}\n\n`);
}

/**
 * Zero-token animated showcase of TeleCraft's 6 Telegram native UX patterns.
 */
export async function runDemo(options: { fast?: boolean } = {}): Promise<void> {
  const delay = async (ms: number) => {
    if (!options.fast) await sleep(ms);
  };

  process.stdout.write(
    `\n${C.bold}${C.cyan}✨ TeleCraft — Telegram Native UX Showcase (Zero-Token Demo)${C.reset}\n` +
      `${C.dim}Previewing how AI agents render native Telegram UI instead of plain text walls.${C.reset}\n\n`
  );

  // Scenario 1: Thinking Stream + Reactions + Collapsible Thought Trace
  box(
    "1/6 Thinking Stream (sendMessageDraft) + Reactions + Expandable Quote",
    [
      `${C.yellow}[Reaction]${C.reset} User msg #1042  ->  👀  (agent acknowledged silently)`,
      `${C.cyan}[Draft #918273]${C.reset} 🔍 Searching repository...`,
      `${C.dim}  • Scanning auth middleware${C.reset}`,
      `${C.dim}  • Inspecting JWT verification tolerances${C.reset}`
    ],
    C.cyan
  );
  await delay(500);

  const finalHtml = markdownToTelegramHtml(
    `<thinking>\n• Scanned auth/jwt.ts\n• Found clockSkew=0 causing false rejections\n</thinking>\n\n**Fix Ready:** Increased \`clockTolerance\` to \`30s\` and added unit coverage.`
  );
  box(
    "1/6 Finalized Permanent Message + Reaction Upgrade",
    [
      `${C.green}[Reaction]${C.reset} User msg #1042  ->  ✅`,
      `${C.bold}[Telegram HTML]${C.reset}`,
      finalHtml,
      `${C.blue}[Buttons]${C.reset} [ 🧪 Run Tests ]  [ 📋 Copy Fix ]`
    ],
    C.green
  );
  await delay(550);

  // Scenario 2: Live Progress Bar Card
  const progressHtml = renderProgressCardHtml({
    title: "Production Release v2.4.0",
    subtitle: "Cluster: ap-northeast-2",
    percent: 75,
    steps: [
      { label: "Typecheck & Build", status: "done", detail: "2.1s" },
      { label: "Run 48 Integration Tests", status: "done", detail: "all green" },
      { label: "Canary Rollout (50%)", status: "running", detail: "healthy p95=18ms" },
      { label: "Full Traffic Shift", status: "pending" }
    ],
    footer: "Updated live via editMessageText (card_id: release-240)"
  });
  box("2/6 Live Multi-Step Progress Card", [progressHtml], C.magenta);
  await delay(550);

  // Scenario 3: Interactive Approval Gate
  const approvalHtml = renderCardHtml({
    badge: "🛡️",
    title: "Approve Database Migration #88?",
    body: "Adds index `idx_events_created_at` concurrently on **production**.",
    fields: [
      { label: "Target", value: "prod-postgres-primary" },
      { label: "Estimated Lock", value: "0ms (CONCURRENTLY)" }
    ],
    details: "CREATE INDEX CONCURRENTLY idx_events_created_at ON events(created_at DESC);"
  });
  box(
    "3/6 Interactive Approval Gate (waitForEvent -> auto-edit)",
    [
      approvalHtml,
      `${C.blue}[Buttons]${C.reset} [ ✅ Approve ]  [ ❌ Reject ]  [ 🔍 Dry Run ]`,
      `${C.green}[On Tap]${C.reset} Toast: "Approved!" -> Card edited: "✅ Approved by @alice"`
    ],
    C.yellow
  );
  await delay(550);

  // Scenario 4: Native Poll & Quiz
  box(
    "4/6 Native Telegram Poll & Interactive Quiz",
    [
      `📊 ${C.bold}Poll:${C.reset} "Which architecture should v3 use?"`,
      `   ○ Event-driven Workers   ○ Modular Monolith   ○ Edge Functions`,
      ``,
      `🧠 ${C.bold}Quiz:${C.reset} "Which Bot API method animates partial streaming drafts?"`,
      `   ● sendMessageDraft  ✅`,
      `   ${C.dim}Explanation: Bot API 9.3+ sendMessageDraft animates drafts before final sendMessage.${C.reset}`
    ],
    C.blue
  );
  await delay(550);

  // Scenario 5: Forum Topic Workspace
  box(
    "5/6 Forum Topic Workspace (Supergroups)",
    [
      `🧵 ${C.bold}createForumTopic${C.reset}("🚀 Release v2.4", icon_color: blue) -> thread_id: 4096`,
      `📌 All build cards, approvals, and diffs stay isolated inside thread #4096!`
    ],
    C.cyan
  );
  await delay(550);

  // Scenario 6: Mini App WebApp Preview
  const miniHtml = renderMiniAppHtml(
    {
      kind: "approval_diff",
      title: "Review Auth Patch",
      filePath: "src/auth/jwt.ts",
      diff: "@@ -12,1 +12,1 @@\n- clockTolerance: 0\n+ clockTolerance: 30"
    },
    "demo_app_1"
  );
  box(
    "6/6 Telegram Mini App (WebApp Artifact / Form / Diff)",
    [
      `📱 Generated self-contained Telegram-themed HTML (${miniHtml.length} bytes)`,
      `🔘 Inline Button: [ 🚀 Open Diff Viewer (web_app) ]`,
      `📥 Submits structured JSON back to agent via Telegram.WebApp.sendData(...)`
    ],
    C.green
  );

  process.stdout.write(`${C.bold}${C.green}Done!${C.reset} Run ${C.cyan}telecraft playbook${C.reset} or ${C.cyan}telecraft mcp${C.reset} next.\n\n`);
}
