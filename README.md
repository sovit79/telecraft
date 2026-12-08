<div align="center">

<img src="./assets/hero-banner.svg" alt="TeleCraft — Telegram Native UX Toolkit, SDK, CLI & MCP Server for AI Agents" width="100%" />

# ✨ TeleCraft

**Telegram Native UX Toolkit, TypeScript SDK, CLI & MCP Server for AI Agents**

<p>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 20" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/grammY-Bot_API_9.3%2B-26A5E4?style=flat-square&logo=telegram&logoColor=white" alt="grammY" />
  <img src="https://img.shields.io/badge/MCP-3_Editions_(7%2F16%2F24_Tools)-8B5CF6?style=flat-square" alt="MCP 3 Editions" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-10B981?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <b>🇺🇸 English</b> &nbsp;|&nbsp;
  <a href="./README.ko.md">🇰🇷 한국어</a> &nbsp;|&nbsp;
  <a href="./AGENT_PLAYBOOK.md">📘 Agent UX Playbook</a> &nbsp;|&nbsp;
  <a href="./AGENT_SETUP.md">🤖 Agent Auto-Setup</a> &nbsp;|&nbsp;
  <a href="./skills/telecraft/SKILL.md">🧩 Drop-In Skill</a> &nbsp;|&nbsp;
  <a href="./examples/README.md">🧪 Examples</a>
</p>

</div>

---

## 🎯 Choose Your Edition (3 Tiers)

Don't waste LLM context tokens on tools you don't need. Pick **Minimal**, **Standard ⭐**, or **Full** during `telecraft init` or via `--profile`:

| Edition | Tools | Prompts | Polling Needed? | Included Capabilities | Best For |
| --- | --- | --- | --- | --- | --- |
| **1. Minimal (간결)** | **7** | 2 | **No** (send-only) | `tg_thinking_start/update/finish` (`sendMessageDraft` + fallback), `tg_send_message`, `tg_edit_message`, `tg_react` (`👀 → ✅`), `tg_send_chat_action` | Minimal context footprint, or running alongside an existing OpenClaw/Hermes gateway with zero `getUpdates` conflicts |
| **2. Standard (중간 ⭐)** | **16** | 4 | **Yes** | Everything in Minimal + `tg_progress_card`, `tg_send_card`, `tg_ask_approval`, `tg_ask_choice`, `tg_wait_for_event`, `tg_get_events`, `tg_delete_message`, `tg_pin_message`, `tg_send_media` | Everyday production AI agents needing progress bars, human-in-the-loop button gates, and file/media sharing |
| **3. Full (최대)** | **24** | 6 | **Yes** | Everything in Standard + `tg_send_poll`, `tg_stop_poll`, `tg_create_topic`, `tg_manage_topic`, `tg_set_commands`, `tg_get_chat_info`, `tg_send_album`, `tg_miniapp_launch` | Full Telegram native suite: team polls & quizzes, Forum Topic workspaces, media albums, slash menus & Mini Apps |

<details>
<summary>🔍 Inspect exact tool lists per edition (or run <code>node dist/cli/index.js profiles</code>)</summary>

- **Minimal (7):** `tg_thinking_start`, `tg_thinking_update`, `tg_thinking_finish`, `tg_send_message`, `tg_edit_message`, `tg_react`, `tg_send_chat_action`
- **Standard (+9 = 16):** `tg_progress_card`, `tg_send_card`, `tg_delete_message`, `tg_pin_message`, `tg_ask_approval`, `tg_ask_choice`, `tg_wait_for_event`, `tg_get_events`, `tg_send_media`
- **Full (+8 = 24):** `tg_send_poll`, `tg_stop_poll`, `tg_create_topic`, `tg_manage_topic`, `tg_set_commands`, `tg_get_chat_info`, `tg_send_album`, `tg_miniapp_launch`
- **Custom Whitelist:** Set `TELECRAFT_TOOLS=tg_thinking_start,tg_thinking_finish,...` to expose any exact subset.

</details>

---

## ✨ Plain Bot vs. TeleCraft Agent

<div align="center">
  <img src="./assets/telegram-ux-preview.svg" alt="Plain Text Bot vs TeleCraft Smart Agent" width="100%" />
</div>

---

## ⚡ 1-Minute Installation

### Option A: One-Line Installer + Interactive Edition Wizard

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/sovit79/telecraft/main/install.ps1 | iex
```

**macOS / Linux:**
```bash
curl -fsSL https://raw.githubusercontent.com/sovit79/telecraft/main/install.sh | sh
```

*(Pre-select a tier directly: `$env:TELECRAFT_PROFILE="minimal"` on Windows, or `TELECRAFT_PROFILE=minimal sh` on macOS/Linux.)*

### Option B: Manual Clone & Setup

```bash
git clone https://github.com/sovit79/telecraft.git
cd telecraft
npm install
npm run build

# Preview all 6 Telegram UX patterns right away (no bot token needed):
node dist/cli/index.js demo

# Run the interactive setup wizard (choose 1 Minimal / 2 Standard / 3 Full):
node dist/cli/index.js init
```

> **Using an AI coding agent to install?** Hand [`AGENT_SETUP.md`](./AGENT_SETUP.md) to Claude Code, OpenClaw, Hermes, or Codex.

---

## 🔌 MCP Server Setup (Per Edition)

Add one of the snippets below to **Claude Desktop**, **Claude Code**, **Cursor**, **OpenClaw**, or **Hermes** (`stdout` is strictly JSON-RPC; all logs go to `stderr`):

### 1. Minimal Edition (7 tools · Zero Polling Conflicts)
```json
{
  "mcpServers": {
    "telecraft": {
      "command": "node",
      "args": ["D:/github/telecraft/dist/mcp/index.js", "--profile", "minimal"],
      "env": {
        "TELEGRAM_BOT_TOKEN": "123456:ABC_YOUR_TOKEN",
        "TELEGRAM_DEFAULT_CHAT_ID": "-1001234567890"
      }
    }
  }
}
```

### 2. Standard Edition ⭐ Recommended (16 tools)
```json
{
  "mcpServers": {
    "telecraft": {
      "command": "node",
      "args": ["D:/github/telecraft/dist/mcp/index.js", "--profile", "standard"],
      "env": {
        "TELEGRAM_BOT_TOKEN": "123456:ABC_YOUR_TOKEN",
        "TELEGRAM_DEFAULT_CHAT_ID": "-1001234567890",
        "TELECRAFT_POLLING": "true"
      }
    }
  }
}
```

### 3. Full Edition (24 tools · All Features + Mini Apps)
```json
{
  "mcpServers": {
    "telecraft": {
      "command": "node",
      "args": ["D:/github/telecraft/dist/mcp/index.js", "--profile", "full"],
      "env": {
        "TELEGRAM_BOT_TOKEN": "123456:ABC_YOUR_TOKEN",
        "TELEGRAM_DEFAULT_CHAT_ID": "-1001234567890",
        "TELECRAFT_POLLING": "true",
        "TELECRAFT_MINIAPP_PUBLIC_URL": "https://your-tunnel.trycloudflare.com"
      }
    }
  }
}
```

### Built-In MCP Prompts & Resources
- **Prompts (2 / 4 / 6 depending on tier):** `telegram_ux_guide`, `ux_pattern_thinking_answer`, `ux_pattern_approval_gate`, `ux_pattern_task_progress`, `ux_pattern_decision_poll`, `ux_pattern_topic_workspace`
- **Resources (5):** `telecraft://playbook/profiles`, `telecraft://playbook/decision-matrix`, `telecraft://playbook/examples`, `telecraft://playbook/formatting`, `telecraft://runtime/recent-events`

---

## 📦 TypeScript SDK Quick Start

```ts
import { TeleCraft } from "telecraft";

const tg = new TeleCraft({
  token: process.env.TELEGRAM_BOT_TOKEN!,
  defaultChatId: process.env.TELEGRAM_DEFAULT_CHAT_ID
});

await tg.start({ polling: true });

// 1. Live thinking stream + typing heartbeat + collapsible thought trace
const thought = await tg.thinking.start({
  status: "searching",
  initialThought: "Scanning deployment logs",
  react: "👀"
});
await thought.step("Identified timeout in worker pool", "coding");
await thought.stream("Preparing patched config...\n");
await thought.finish({
  finalText: "**Resolved!** Increased worker timeout to `30s`.",
  showThinking: "expandable",
  buttons: [[{ type: "copy_text", text: "📋 Copy Env", copyText: "WORKER_TIMEOUT=30000" }]],
  reactEmoji: "✅"
});

// 2. Interactive approval gate (waits for tap and auto-updates card)
const approval = await tg.ui.askApproval({
  title: "Apply patch to production?",
  fields: [{ label: "Service", value: "worker-eu" }],
  wait: true
});
```

---

## 🏗️ Architecture

```mermaid
flowchart LR
    Agent["🤖 AI Agent (Claude · OpenClaw · Hermes · SDK)"]
    Profile["🎛️ Edition Profile\nMinimal (7) · Standard (16) · Full (24)"]
    MCP["🔌 TeleCraft MCP Server"]
    SDK["📦 TeleCraft TypeScript SDK"]
    Hub["🔄 EventHub & RuntimeState\nShort-ID Callbacks · Reactions · Waiters"]
    Grammy["⚡ Rate-Limited grammY Client\nsendMessageDraft + Safe HTML Fallback"]
    MiniApp["📱 MiniAppServer (Artifact · Form · Diff)"]
    TG["💬 Telegram Bot API 9.3+"]

    Agent --> Profile --> MCP --> SDK
    Agent -->|import| SDK
    SDK --> Hub
    SDK --> Grammy --> TG
    SDK --> MiniApp --> TG
    TG -->|Polling: callbacks, reactions, poll_answer, web_app_data| Hub
```

---

## 🛠️ CLI Commands

| Command | Description |
| --- | --- |
| `telecraft init` | Interactive setup wizard (pick Minimal / Standard / Full, save `.env` + `telecraft.config.json`) |
| `telecraft profiles` | Compare all 3 editions and exact included tools |
| `telecraft mcp [--profile <tier>]` | Start the MCP stdio server |
| `telecraft demo [--fast]` | Zero-token terminal showcase of all 6 Telegram UX patterns |
| `telecraft playbook [--profile <tier>]` | Print the Agent UX Playbook tailored to an edition |
| `telecraft doctor` | Validate bot token (`getMe`), chat metadata, and Mini App config |
| `telecraft send <text>` | Send a rich Markdown message (`--chat <id> --thread <id>`) |

---

## 🧪 Tests & CI

```bash
npm run typecheck
npm run build
npm test
```

License: [MIT](./LICENSE)


---

## ☕ 후원 (Solana)

```
7ezFFRe8fvEPPFySXcgUZoh9sHWN7De7gDCEVceVgDGm
```

SOL·USDC·USDT 모두 이 주소 하나로 받는다 (SPL 네트워크). **SPL 외 네트워크로 보내면 회수 불가**이며, 이 주소와 다른 주소를 요구하는 사람은 전부 사기다. 유료 애는 스토어 구매가 가장 좋은 후원, 코인은 그 다음이다.
