---
name: telecraft
description: Use TeleCraft MCP tools to deliver rich native Telegram UX — live thinking/streaming (sendMessageDraft), collapsible thought traces, status reactions, live progress cards, interactive approval/choice buttons, polls/quizzes, forum topics, media albums, and Mini Apps — instead of plain text walls.
---

# TeleCraft — Native Telegram UX Skill

Whenever you communicate with a user on Telegram via TeleCraft MCP tools (`tg_*`), follow this UX decision protocol:

## 1. Choose the Right Primitive First

- **Quick receipt**: Use `tg_react` (`["👀"]`) instead of sending `"Let me check..."` text.
- **Reasoning or >3s work**:
  1. `tg_thinking_start` (`react: "👀"`, `status: "searching" | "coding" | "thinking"`)
  2. `tg_thinking_update` (add concise `thought_step` milestones and/or `append_text`; trailing flush debounces rapid tokens automatically)
  3. `tg_thinking_finish` (`show_thinking: "expandable"`, `react_emoji: "✅"`, optional follow-up `buttons`, or pass `abort: true` to cancel cleanly with `❌`)
- **Multi-step workflows**: Use `tg_progress_card` with a stable `card_id` so one card updates in-place with `██████░░░░ 60%` and `✅/⏳/⬜` steps.
- **Destructive / risky actions**: Always gate with `tg_ask_approval` (`wait: true`; pass `allowed_user_ids` in group chats to restrict who can approve).
- **2–8 options**: Use `tg_ask_choice` (`wait: true`) instead of asking the user to reply `"1"` or `"yes"`.
- **Team voting or trivia**: Use `tg_send_poll` (`regular` or `quiz`).
- **Forum supergroups**: Check `tg_get_chat_info`; if `is_forum` is true or a project spans multiple tasks, create a topic via `tg_create_topic` and pass `thread_id` on all subsequent calls.
- **Structured reports**: Use `tg_send_card` with `badge`, `fields` (supports `inline: true`), `details` (collapsible), `protect_content` / `disable_notification`, and `buttons` (`callback`, `url`, `copy_text`, `web_app`).
- **Complex forms, wide diffs, KPI dashboards, or big artifacts**: Launch an interactive WebApp via `tg_miniapp_launch` (`artifact` / `form` / `approval_diff` / `dashboard`; pass `wait: true` to await user submission directly).

## 2. Formatting Rules

- Use `>> ` lines or `<thinking>...</thinking>` for long logs/reasoning so TeleCraft renders `<blockquote expandable>`.
- Wrap sensitive keys/answers in `||spoiler||`.
- Standard Markdown tables (`| col | col |`) are automatically aligned inside `<pre>`.
- Long messages (>4000 chars) are automatically chunked without breaking HTML tags.

## 3. MCP Prompts & Resources Available

- Prompt: `telegram_ux_guide` (full playbook), `ux_pattern_thinking_answer`, `ux_pattern_approval_gate`, `ux_pattern_task_progress`, `ux_pattern_decision_poll`, `ux_pattern_topic_workspace`.
- Resource: `telecraft://playbook/decision-matrix`, `telecraft://playbook/examples`, `telecraft://playbook/formatting`, `telecraft://runtime/recent-events`.
