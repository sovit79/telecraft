![TeleCraft — Telegram Native UX Toolkit for AI Agents](docs/images/banner.png)

# telecraft

[한국어](README.md) · [English](README.en.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md)

![license](https://img.shields.io/badge/license-MIT-22d3ee) ![version](https://img.shields.io/badge/version-v0.2.0-0ea5e9) ![platform](https://img.shields.io/badge/Node.js-%3E%3D20%20%7C%20Windows%20%2F%20macOS%20%2F%20Linux-f59e0b) ![mcp](https://img.shields.io/badge/MCP-3_Editions_(7%2F16%2F24)-22d3ee)

**TeleCraft** is a TypeScript SDK, CLI, and 3-tier MCP server that gives AI agents (Claude Code, Cursor, Hermes, OpenClaw, or custom SDK bots) native Telegram UI instead of plain text walls.

Includes Bot API 9.3+ `sendMessageDraft` live thinking streams with trailing flush, collapsible `<blockquote expandable>` reasoning traces, status reactions (`👀 → ✅`), live progress bar cards, group-safe approval gates (`allowedUserIds`), polls & quizzes, Forum Topics, CJK/Emoji-aligned Markdown tables, optional JSON state persistence, webhook ingestion, and an HMAC-SHA256 verified built-in Mini App server (`artifact`, `form`, `approval_diff`, `dashboard`).

📝 Overview page: **https://sovit79.github.io/telecraft/**

![TeleCraft v0.2.0 Real CLI & Vitest 28/28 Run](docs/images/terminal-demo.png)

This repository contains only procedures and code verified on a Windows PC (8 test suites, 28 passing tests). No bot tokens are committed. Compliance with Telegram Bot API terms is the user's responsibility.

---

## 30-Second Install

**Windows PowerShell**:

```powershell
irm https://raw.githubusercontent.com/sovit79/telecraft/main/install.ps1 | iex
```

**macOS / Linux**:

```bash
curl -fsSL https://raw.githubusercontent.com/sovit79/telecraft/main/install.sh | sh
```

**Hand it to an AI agent**:

```text
Install this repo on my PC: https://github.com/sovit79/telecraft
Read AI-INSTALL.md and follow it exactly. Ask me only for the Telegram Bot Token and optional chat ID.
```

---

## 3-Tier Editions (Context-Budget Friendly)

| Edition | Tools | Prompts | Polling? | Highlights |
| --- | --- | --- | --- | --- |
| **1. Minimal** | **7** | 2 | No (send-only) | `tg_thinking_start/update/finish` (incl. `abort: true`), `tg_send_message`, `tg_edit_message`, `tg_react`, `tg_send_chat_action` |
| **2. Standard ⭐** | **16** | 4 | Recommended | Minimal + `tg_progress_card`, `tg_send_card`, `tg_ask_approval`, `tg_ask_choice`, `tg_wait_for_event`, `tg_get_events`, `tg_delete_message`, `tg_pin_message`, `tg_send_media` |
| **3. Full** | **24** | 6 | Recommended | Standard + `tg_send_poll`, `tg_stop_poll`, `tg_create_topic`, `tg_manage_topic`, `tg_set_commands`, `tg_get_chat_info`, `tg_send_album`, `tg_miniapp_launch` |

---

## Architecture (v0.2.0)

![TeleCraft v0.2.0 Architecture](docs/images/architecture.png)

### Six Production Traps Fixed in v0.2.0
1. **Inline `web_app` buttons can't call `Telegram.WebApp.sendData()`**: Bridged via `POST /api/submit/:appId` with official Telegram HMAC-SHA256 `initData` verification + per-app submit tokens, powering `launch({ wait: true })`.
2. **Dropped tail tokens & concurrent `finish()` race**: Added trailing debounced flush + per-session async serialization queue + `stop_generation` auto-abort + heartbeat TTL.
3. **Misaligned Korean/CJK/Emoji Markdown tables**: Replaced `.length` padding with Unicode `displayWidth()` (CJK/Emoji = 2 cols).
4. **Mid-tag HTML truncation on media captions**: Replaced `.slice(0, 1020)` with tag-safe `truncateTelegramHtml()` + plain-text entity fallback.
5. **Unauthorized group members clicking Approval buttons**: Added `allowedUserIds` guard returning a polite toast while keeping the prompt open.
6. **`</script>` breakout XSS & unbounded maps**: Added `safeJsonForScript()`, CSP headers, `RuntimeState` JSON persistence (`TELECRAFT_STATE_FILE`), global 30 req/s rate pacing, and 5xx/network retries.

---

## Verification Evidence (2026-12-08)

| Claim | Pass Condition | Observed |
| --- | --- | --- |
| Typecheck | `npm run typecheck` exit 0 | PASS (`tsc --noEmit`) |
| Build | `npm run build` exit 0 | PASS (`dist/` emitted) |
| Test suite | `npm test` all green | PASS (**8 files, 28/28 tests**) |
| CLI smoke | `--version`, `profiles`, `demo --fast` | PASS (`telecraft v0.2.0`) |
| Mini App auth round-trip | Bad token 403, tampered `initData` 401, signed HMAC 200 → resolves `wait: true` | PASS (`test/miniapp.test.ts`) |

---

## Related Projects

- [telegram-agent-live-chat](https://github.com/sovit79/telegram-agent-live-chat)
- [jcode-alibaba-token-plan](https://github.com/sovit79/jcode-alibaba-token-plan)
- [gridtile](https://github.com/sovit79/gridtile)

License: [MIT](./LICENSE)

---

## ☕ Support (Solana)

```
7ezFFRe8fvEPPFySXcgUZoh9sHWN7De7gDCEVceVgDGm
```

SOL, USDC, and USDT are all accepted at this single address (SPL network only). **Funds sent over any non-SPL network are unrecoverable**, and anyone asking you to send to a different address is a scammer. For paid apps, purchasing from the official Store is the best support; crypto comes second.
