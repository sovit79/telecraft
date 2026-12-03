# TeleCraft AI Agent Auto-Setup Guide

Follow these steps if a user asks you (Claude Code, OpenClaw, Hermes, Codex, Cursor, etc.) to install and configure **TeleCraft**.

## 1. Choose the Right Edition

Ask the user (or pick the best fit):

| Edition | Tools | Polling | When to Pick |
| --- | --- | --- | --- |
| `minimal` | 7 | No (send-only) | Minimal token budget, or alongside an existing OpenClaw/Hermes bot that already polls `getUpdates` |
| `standard` | 16 | Yes (recommended) | Everyday agent needing thinking streams, progress cards, inline approvals/choices, and media |
| `full` | 24 | Yes (recommended) | Full Telegram suite: polls, quizzes, forum topics, albums, commands, and Mini Apps |

## 2. Clone & Build

```bash
git clone https://github.com/sovit79/telecraft.git
cd telecraft
npm install
npm run build
```

## 3. Non-Interactive Configuration

Run `init --yes` with the chosen edition (`minimal`, `standard`, or `full`):

```bash
node dist/cli/index.js init --yes \
  --profile standard \
  --token "$TELEGRAM_BOT_TOKEN" \
  --chat "$TELEGRAM_DEFAULT_CHAT_ID"
```

This creates `.env` and `telecraft.config.json`, verifies the bot token via `getMe()`, and prints the exact `mcpServers` JSON snippet.

## 4. Verify Offline & Live

```bash
node dist/cli/index.js profiles       # Inspect all 3 editions
node dist/cli/index.js demo --fast    # Zero-token UX preview
node dist/cli/index.js doctor         # Verify Telegram token & chat
```

## 5. Teach Yourself the UX Rules

Read [`skills/telecraft/SKILL.md`](./skills/telecraft/SKILL.md) or fetch MCP resource `telecraft://playbook/decision-matrix` / prompt `telegram_ux_guide`.
