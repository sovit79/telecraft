# TeleCraft Runnable Examples

Every example demonstrates how an AI agent can use TeleCraft to deliver rich, native Telegram UX instead of plain text messages.

## Prerequisites

1. Build TeleCraft or use `tsx`:
   ```bash
   npm install
   ```
2. Set your bot token and target chat ID in `.env` (or environment variables):
   ```bash
   TELEGRAM_BOT_TOKEN=123456:ABC...
   TELEGRAM_DEFAULT_CHAT_ID=-1001234567890
   ```

## Examples

| File | What It Demonstrates | Command |
| --- | --- | --- |
| `01-thinking-stream.ts` | Live `sendMessageDraft` thinking stream + fallback, collapsible `<blockquote expandable>` thought trace, `👀` → `✅` reactions, follow-up buttons | `npx tsx examples/01-thinking-stream.ts` |
| `02-approval-workflow.ts` | High-stakes deploy confirmation card with `askApproval({ wait: true })` and automatic post-click card edit | `npx tsx examples/02-approval-workflow.ts` |
| `03-progress-tracker.ts` | 4-step live-updating CI/CD progress bar card (`██████░░░░ 60%`) | `npx tsx examples/03-progress-tracker.ts` |
| `04-poll-and-quiz.ts` | Native Telegram multi-choice poll + interactive quiz with Markdown explanation | `npx tsx examples/04-poll-and-quiz.ts` |
| `05-forum-topics.ts` | Creating a dedicated Forum Topic (`thread_id`) and posting structured cards inside it | `npx tsx examples/05-forum-topics.ts` |
| `06-miniapp-form.ts` | Hosting dynamic Mini App form & diff viewer + receiving `web_app_data` | `npx tsx examples/06-miniapp-form.ts` |
| `07-full-smart-agent.ts` | End-to-end smart Telegram agent choosing the best UX per user command (`/think`, `/deploy`, `/approve`, `/quiz`, `/form`, `/topic`) | `npx tsx examples/07-full-smart-agent.ts` |
