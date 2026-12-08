# AI-INSTALL.md — 설치 계약서 (AI Agent Contract)

You are an AI agent installing and configuring **TeleCraft v0.2.0** on the user's PC.
Follow this contract strictly. Ask the user **only** for the Telegram Bot Token (from `@BotFather`), desired edition (`minimal` / `standard` / `full`), and optional default `chat_id`.

## Rules (Non-Negotiable)

1. **Never put `TELEGRAM_BOT_TOKEN` in shell command arguments (`--token ...`), commit history, logs, or chat replies.** Write it only into `.env` (gitignored) or let the user enter it interactively during `telecraft init`.
2. **Never commit `.env`, `telecraft.config.json`, or `.telecraft-state.json`.**
3. **Avoid polling conflicts (`409 Conflict`)**: If the user already runs another bot process (OpenClaw/Hermes/webhook) on the same bot token, default to `--profile minimal` (send-only, zero `getUpdates` polling) or verify webhook status via `telecraft doctor`.
4. **Judge success by real artifacts only**:
   - Offline check: `npm run typecheck`, `npm run build`, `npm test` (28/28 pass), `node dist/cli/index.js --version`.
   - Live check (when token is configured): `node dist/cli/index.js doctor` reports `Bot getMe()` and zero webhook/polling conflict warnings.
5. **Do not modify unrelated MCP servers** in the user's Claude/Cursor/Hermes config file; merge only the `"telecraft"` entry.

## Procedure

### 1. Clone & Build

```bash
git clone https://github.com/sovit79/telecraft.git
cd telecraft
npm install
npm run build
```

### 2. Verify Build & Tests Offline

**Windows PowerShell:**
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1
```

**macOS / Linux:**
```bash
npm run typecheck && npm run build && npm test && node dist/cli/index.js --version
```

### 3. Configure Edition & Secrets Safely

Run the interactive wizard (recommended so the token never hits shell history):

```bash
node dist/cli/index.js init
```

Or create `.env` directly without echoing the secret to stdout/logs, setting:
- `TELEGRAM_BOT_TOKEN=<from user>`
- `TELEGRAM_DEFAULT_CHAT_ID=<optional>`
- `TELECRAFT_PROFILE=standard` (`minimal` if sharing token with an existing poller)
- `TELECRAFT_POLLING=true` (`false` for `minimal`)
- `TELECRAFT_STATE_FILE=./.telecraft-state.json` (optional persistence across restarts)

### 4. Verify Live Connection

```bash
node dist/cli/index.js doctor
```

Confirm `Status: OK` and verify there is no active webhook conflict warning when `TELECRAFT_POLLING=true`.

### 5. Register MCP Server

Add the `telecraft` entry (using absolute path to `dist/mcp/index.js`) to the user's MCP client config, and copy `skills/telecraft/SKILL.md` into the agent's skill directory if requested.
