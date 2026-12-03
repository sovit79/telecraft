# TeleCraft Agent UX Playbook

> Give this guide to any AI agent (Claude, Codex, OpenClaw, Hermes, LangGraph, or custom agents) so it uses Telegram's full native UI instead of plain text walls.

---

## 1. UX Decision Matrix

| Situation | TeleCraft MCP Tool / SDK Call | Why |
| --- | --- | --- |
| Silent acknowledgement | `tg_react` (`["👀"]`) | Instant feedback without spamming the chat timeline |
| Thinking / multi-second reasoning | `tg_thinking_start` → `tg_thinking_update` → `tg_thinking_finish` | Animated `sendMessageDraft` preview + `<blockquote expandable>` thought trace + `✅` upgrade |
| Multi-step workflow (CI, deploy, research) | `tg_progress_card` (reuse `card_id`) | One live-updating progress bar card (`██████░░░░ 60%`) |
| Destructive or high-stakes action | `tg_ask_approval` (`wait: true`) | Explicit Approve/Reject buttons; card auto-edits with actor & decision |
| Discrete selection (2–8 choices) | `tg_ask_choice` (`wait: true`) | Tappable button grid instead of asking users to type numbers |
| Group voting or trivia | `tg_send_poll` (`regular` / `quiz`) | Native Telegram poll/quiz UI |
| Parallel project / long workstream | `tg_create_topic` + `thread_id` | Dedicated Forum Topic keeping main chat uncluttered |
| Rich structured summary | `tg_send_card` | Badge, title, key-value fields, expandable details, and action buttons |
| Long logs / raw traces | `>> ` lines or `details` field | Collapsed inside `<blockquote expandable>` until tapped |
| Sensitive tokens / spoilers | `\|\|secret\|\|` | Hidden behind native tap-to-reveal `<tg-spoiler>` |
| Wide tables, forms, or code diffs | `tg_miniapp_launch` | Interactive Telegram-themed WebApp posting structured JSON back |

---

## 2. Concrete Tool Recipes

### Recipe A — Thinking Stream with Collapsible Reasoning
```json
// 1. Start
{ "tool": "tg_thinking_start", "args": { "reply_to_message_id": 101, "status": "searching", "initial_thought": "Checking config files", "react": "👀" } }
// 2. Update
{ "tool": "tg_thinking_update", "args": { "session_id": "think_xxx", "status": "coding", "thought_step": "Found bottleneck in pool.ts", "append_text": "Optimizing pool...", "progress": 60 } }
// 3. Finish
{ "tool": "tg_thinking_finish", "args": { "session_id": "think_xxx", "final_text": "**Fixed!** Reduced latency by 90%.", "show_thinking": "expandable", "react_emoji": "✅" } }
```

### Recipe B — Live Progress Tracker
Call `tg_progress_card` repeatedly with the same `card_id`:
```json
{
  "card_id": "deploy-42",
  "title": "Deploy v2.4",
  "steps": [
    { "label": "Build", "status": "done", "detail": "1.8s" },
    { "label": "Tests", "status": "running", "detail": "40/48" },
    { "label": "Rollout", "status": "pending" }
  ]
}
```

### Recipe C — Approval Gate Before Risky Action
```json
{
  "title": "Delete 12 stale staging snapshots?",
  "body": "Frees **48 GB**. Production snapshots are untouched.",
  "fields": [{ "label": "Region", "value": "ap-northeast-2" }],
  "wait": true,
  "timeout_ms": 120000
}
```

### Recipe D — Forum Topic Isolation
1. `tg_create_topic({ name: "🔍 Incident #402", icon_color: "red" })` → returns `thread_id`.
2. Pass `thread_id` to all subsequent calls in that workstream.

---

## 3. Anti-Patterns to Avoid
- **Never** post `"Thinking..."`, `"Almost done..."`, `"Finished!"` as three separate messages.
- **Never** dump > 40 lines of raw logs directly in the main message body — use `details`, `>> ` expandable blockquotes, `tg_send_media` (`.txt`/`.log` document), or `tg_miniapp_launch`.
- **Never** ignore `thread_id` when responding to a message inside a Forum Topic.
- **Never** assume `callback_data` is limited when using TeleCraft — payloads > 64 bytes are auto-mapped transparently.
