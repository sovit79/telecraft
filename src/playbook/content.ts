import { PROFILE_SPECS } from "../profiles.js";
import type { TeleCraftProfile } from "../types.js";

export const PROFILES_OVERVIEW_MD = `# TeleCraft 3 Editions (Minimal / Standard / Full)

Choose how many Telegram UX tools are exposed to your agent:

| Edition | Tools | Polling Required? | Best For |
| --- | --- | --- | --- |
| **1. Minimal (간결)** | 7 tools | No (send-only) | Minimal token budget, or alongside existing OpenClaw/Hermes gateways |
| **2. Standard (중간 ⭐)** | 16 tools | Recommended | Everyday smart agents needing progress cards, approval buttons & media |
| **3. Full (최대)** | 24 tools | Recommended | Full Telegram suite: polls, quizzes, forum topics, albums & Mini Apps |
`;

export const UX_DECISION_MATRIX_MD = `# TeleCraft Agent UX Decision Matrix

Use Telegram's native UI primitives intentionally instead of dumping plain text walls.

| Situation | Best TeleCraft Tool / Method | Why & UX Benefit |
| --- | --- | --- |
| Quick acknowledgement ("got it, checking") | \`tg_react\` (\`["👀"]\`) | Zero chat noise; instant visual signal on the user's message. |
| Reasoning or multi-second answer generation | \`tg_thinking_start\` → \`tg_thinking_update\` → \`tg_thinking_finish\` | Live streaming via \`sendMessageDraft\` (or throttled edit fallback), status label (\`🔍 Searching...\`), and collapsible \`<blockquote expandable>\` thought trace on completion. |
| Multi-step workflow (deploy, research, CI, ETL) | \`tg_progress_card\` (repeated calls with same \`card_id\`) | Single live-updating card with progress bar \`██████░░░░ 60%\` and step icons (\`✅\`, \`⏳\`, \`⬜\`, \`❌\`). |
| Destructive or high-stakes action | \`tg_ask_approval\` (\`wait: true\`) | Styled approval card with \`✅ Approve\` / \`❌ Reject\` buttons; automatically updates card with actor & decision once clicked. |
| Selecting 1 of 2–8 discrete choices | \`tg_ask_choice\` (\`wait: true\`) | Crisp button grid instead of asking the user to type "option 2". |
| Team voting, feedback, or trivia | \`tg_send_poll\` (\`regular\` or \`quiz\`) | Native Telegram poll UI with optional multi-select, anonymous voting, or quiz explanations. |
| Long-lived project / parallel workstream in supergroup | \`tg_create_topic\` + pass \`thread_id\` | Keeps main chat clean and isolates topic-specific context. |
| Structured report, metadata, or action links | \`tg_send_card\` | Scannable badge + title + key-value fields + collapsible details + inline buttons. |
| Long logs, stack traces, or optional context | \`>> \` expandable blockquote or \`details\` field | Collapsed by default inside \`<blockquote expandable>\`; tap to expand. |
| Secrets, API keys, or spoilers | \`\\|\\|secret value\\|\\|\` | Hidden behind Telegram native \`<tg-spoiler>\` tap-to-reveal. |
| Complex forms, wide diffs, KPI dashboards, or rich artifacts | \`tg_miniapp_launch\` (\`form\` / \`approval_diff\` / \`dashboard\` / \`artifact\`) | Opens a Telegram-themed WebApp sheet and posts structured JSON back via authenticated \`/api/submit\` (supports \`wait: true\`). |

## Core Anti-Patterns to Avoid
1. **Do NOT** send separate messages like \`"Thinking..."\`, \`"Still working..."\`, \`"Done!"\` — use \`tg_thinking_start/update/finish\` or \`tg_progress_card\`.
2. **Do NOT** dump 200 lines of raw logs inline — put them in \`>> \` expandable quotes, a document (\`tg_send_media\`), or a Mini App \`artifact\`.
3. **Do NOT** ask users to reply \`"yes"\` or \`"1"\` in text when \`tg_ask_approval\` or \`tg_ask_choice\` can render one-tap buttons.
4. **Do NOT** forget \`thread_id\` when replying inside a Telegram Forum Topic.
`;

export const UX_EXAMPLES_MD = `# TeleCraft 10 Concrete Tool-Call Recipes

## 1. Silent Receipt + Thinking Stream + Collapsible Thought Trace
1. \`tg_thinking_start({ chat_id, reply_to_message_id, status: "searching", initial_thought: "Scanning repository files", react: "👀" })\`
2. \`tg_thinking_update({ session_id, status: "coding", thought_step: "Found root cause in auth middleware", append_text: "Checking token expiry...", progress: 55 })\`
3. \`tg_thinking_finish({ session_id, final_text: "**Fixed!** Updated JWT leeway to 30s.", show_thinking: "expandable", react_emoji: "✅", buttons: [[{ type: "callback", text: "🧪 Run Tests", callbackData: "run:tests" }]] })\`

## 2. Live 4-Step Deployment Progress Card
- Start: \`tg_progress_card({ card_id: "deploy-prod", title: "Production Deploy v2.4", steps: [{ label: "Build bundle", status: "running" }, { label: "Run tests", status: "pending" }, { label: "Rollout", status: "pending" }] })\`
- Update: \`tg_progress_card({ card_id: "deploy-prod", title: "Production Deploy v2.4", percent: 66, steps: [{ label: "Build bundle", status: "done", detail: "1.8s" }, { label: "Run tests", status: "done", detail: "42/42 passed" }, { label: "Rollout", status: "running", detail: "canary 50%" }] })\`

## 3. High-Stakes Approval Gate
\`tg_ask_approval({ title: "Drop staging table users_legacy?", body: "Affects **14,200 rows**. Backup snapshot \`snap-20261204\` is ready.", fields: [{ label: "Env", value: "staging-us-east" }, { label: "Risk", value: "High" }], approve_label: "🗑️ Confirm Drop", reject_label: "🛑 Cancel", wait: true, timeout_ms: 120000 })\`

## 4. Quick Choice Grid
\`tg_ask_choice({ title: "Choose target environment", options: [{ id: "dev", label: "🧪 Dev" }, { id: "stg", label: "🚧 Staging" }, { id: "prod", label: "🚀 Production" }], columns: 3, wait: true })\`

## 5. Architecture Decision Poll
\`tg_send_poll({ question: "Which queue backend for v3?", options: ["Redis Streams", "NATS JetStream", "RabbitMQ", "Postgres SKIP LOCKED"], is_anonymous: false, allows_multiple_answers: false })\`

## 6. Interactive Knowledge Quiz
\`tg_send_poll({ question: "Which Bot API method streams live partial drafts?", options: ["editMessageLive", "sendMessageDraft", "streamText", "sendTypingChunk"], type: "quiz", correct_option_id: 1, explanation: "**sendMessageDraft** (Bot API 9.3+) animates ephemeral drafts before final \`sendMessage\`." })\`

## 7. Dedicated Forum Topic Workspace
1. \`tg_create_topic({ name: "🚀 Release v2.4", icon_color: "blue" })\` -> returns \`thread_id\`
2. \`tg_send_card({ thread_id, badge: "📌", title: "Release Checklist", body: "Tracking all tasks for v2.4 here." })\`

## 8. Rich Summary Card with Copy Button & Expandable Logs
\`tg_send_card({ badge: "✅", title: "Build #412 Succeeded", fields: [{ label: "Commit", value: "a91f3c2" }, { label: "Duration", value: "24.3s" }], details: "vite v6.0 building...\\ndist/index.js 42.1 kB", details_title: "Build Logs", buttons: [[{ type: "copy_text", text: "📋 Copy Commit", copyText: "a91f3c2" }, { type: "url", text: "🔗 Open CI", url: "https://example.com/ci/412" }]] })\`

## 9. Multi-Image Visual Report Album
\`tg_send_album({ items: [{ type: "photo", source: "./charts/latency.png", caption: "**P95 Latency** dropped 38%" }, { type: "photo", source: "./charts/errors.png", caption: "Error rate near 0%" }] })\`

## 10. Mini App Interactive Config Form
\`tg_miniapp_launch({ title: "Configure Alert Rules", spec: { kind: "form", title: "Alert Rule Editor", fields: [{ name: "service", label: "Service", type: "text", required: true }, { name: "threshold", label: "Error % Threshold", type: "number", defaultValue: 2.5 }, { name: "channel", label: "Severity", type: "select", options: [{ label: "Warn", value: "warn" }, { label: "Critical", value: "critical" }] }] } })\`
`;

export const FORMATTING_GUIDE_MD = `# TeleCraft Telegram Markdown & HTML Formatting Guide

TeleCraft automatically converts Markdown into Telegram-safe HTML and splits messages > 4000 chars without breaking open tags.

Supported Markdown extensions:
- **Bold**: \`**text**\` or \`__text__\`
- **Italic**: \`*text*\` or \`_text_\` (safe around \`snake_case_identifiers\`)
- **Bold + Italic**: \`***text***\`
- **Strikethrough**: \`~~text~~\`
- **Inline code**: \`\\\`code\\\`\`
- **Fenced code blocks**: \`\`\`ts ... \`\`\` or \`~~~\`
- **Tables**: Standard \`| col | col |\` Markdown tables (CJK/Korean/Emoji display-width aligned inside \`<pre>\`)
- **Links**: \`[Label](https://example.com)\` (supports balanced parentheses in URLs)
- **Spoilers**: \`||hidden secret||\` → tap-to-reveal \`<tg-spoiler>\`
- **Blockquote**: lines starting with \`> \`
- **Expandable (collapsible) Blockquote**: lines starting with \`>> \` OR wrapped in \`<thinking>...</thinking>\`
- **Task checkboxes**: \`- [x] Done\` and \`- [ ] Todo\`
`;

export function buildPlaybookForProfile(profile: TeleCraftProfile = "full"): string {
  const spec = PROFILE_SPECS[profile];
  const enabledList = spec.tools.map((t) => `\`${t}\``).join(", ");
  const header = [
    `# TeleCraft Playbook (${spec.label})`,
    "",
    `Active tools (${spec.tools.length}): ${enabledList}`,
    "",
    "Only call tools listed above. Prefer reactions (`tg_react`), thinking streams (`tg_thinking_start/update/finish`), and structured formatting over plain text walls."
  ].join("\n");

  if (profile === "minimal") {
    const minimalMatrix = `## Available UX Patterns (Minimal Edition)
| Situation | Tool | Why |
| --- | --- | --- |
| Quick receipt | \`tg_react\` (\`["👀"]\`) | Zero noise acknowledgement |
| Reasoning / >3s work | \`tg_thinking_start\` → \`tg_thinking_update\` → \`tg_thinking_finish\` | Live streaming draft + collapsible \`<blockquote expandable>\` reasoning + \`✅\` |
| Rich message / edit | \`tg_send_message\` / \`tg_edit_message\` | Markdown tables, \`>> \` expandable logs, \`\\|\\|spoilers\\|\\|\` |
| Typing indicator | \`tg_send_chat_action\` | Native header indicator |`;
    return [header, minimalMatrix, FORMATTING_GUIDE_MD].join("\n\n");
  }

  if (profile === "standard") {
    const standardMatrix = `## Available UX Patterns (Standard Edition)
| Situation | Tool | Why |
| --- | --- | --- |
| Quick receipt | \`tg_react\` | Zero noise acknowledgement |
| Reasoning / >3s work | \`tg_thinking_start\` → \`tg_thinking_update\` → \`tg_thinking_finish\` | Live streaming + collapsible thought trace |
| Multi-step workflow | \`tg_progress_card\` | Live-updating progress bar card |
| Risky action | \`tg_ask_approval\` (\`wait: true\`) | Interactive Approve/Reject card |
| 2–8 options | \`tg_ask_choice\` (\`wait: true\`) | Tappable button grid |
| Structured report | \`tg_send_card\` | Badge, fields, expandable details & buttons |
| Files / images | \`tg_send_media\` | Photo, document, audio, voice, video |`;
    return [header, standardMatrix, FORMATTING_GUIDE_MD].join("\n\n");
  }

  return [header, UX_DECISION_MATRIX_MD, "---", UX_EXAMPLES_MD, "---", FORMATTING_GUIDE_MD].join(
    "\n\n"
  );
}

export function buildFullPlaybook(): string {
  return [
    PROFILES_OVERVIEW_MD,
    "---",
    UX_DECISION_MATRIX_MD,
    "---",
    UX_EXAMPLES_MD,
    "---",
    FORMATTING_GUIDE_MD
  ].join("\n\n");
}
