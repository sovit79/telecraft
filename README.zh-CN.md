![TeleCraft — AI 智能体 Telegram 原生 UX 工具包](docs/images/banner.png)

# telecraft

[한국어](README.md) · [English](README.en.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md)

![license](https://img.shields.io/badge/license-MIT-22d3ee) ![version](https://img.shields.io/badge/version-v0.2.0-0ea5e9) ![platform](https://img.shields.io/badge/Node.js-%3E%3D20%20%7C%20Windows%20%2F%20macOS%20%2F%20Linux-f59e0b) ![mcp](https://img.shields.io/badge/MCP-3_Editions_(7%2F16%2F24)-22d3ee)

**TeleCraft** 是面向 AI 智能体（Claude Code、Cursor、Hermes、OpenClaw 与自定义 SDK）的 Telegram 原生 UX TypeScript SDK、CLI 与三档 MCP 服务器。

支持 Bot API 9.3+ `sendMessageDraft` 实时思考流式输出（含尾部防抖刷新）、折叠式推理 `<blockquote expandable>`、表情状态反馈（`👀 → ✅`）、实时进度条卡片、群聊安全审批门禁（`allowedUserIds`）、投票/测验、论坛主题、中日韩/表情等宽 Markdown 表格对齐、可选 JSON 状态持久化、Webhook 接入，以及带官方 HMAC-SHA256 `initData` 校验的内置 Mini App 服务器（`artifact`、`form`、`approval_diff`、`dashboard`）。

📝 概览页：**https://sovit79.github.io/telecraft/**

![TeleCraft v0.2.0 CLI 与 Vitest 28/28 实测](docs/images/terminal-demo.png)

本仓库仅记录在 Windows PC 上实际验证通过的代码与步骤（8 个测试套件、28 项测试全部通过）。仓库中不含任何 Bot Token，遵守平台条款由使用者自行负责。

---

## 30 秒安装

**Windows PowerShell**：

```powershell
irm https://raw.githubusercontent.com/sovit79/telecraft/main/install.ps1 | iex
```

**macOS / Linux**：

```bash
curl -fsSL https://raw.githubusercontent.com/sovit79/telecraft/main/install.sh | sh
```

---

## 三档版本（按需节省上下文 Token）

| 版本 | 工具数 | 提示词 | 需要轮询？ | 包含能力 |
| --- | --- | --- | --- | --- |
| **1. Minimal（精简）** | **7** | 2 | 否（仅发送） | `tg_thinking_start/update/finish`（含 `abort: true`）、`tg_send_message`、`tg_edit_message`、`tg_react`、`tg_send_chat_action` |
| **2. Standard ⭐（标准）** | **16** | 4 | 推荐 | Minimal + `tg_progress_card`、`tg_send_card`、`tg_ask_approval`、`tg_ask_choice`、`tg_wait_for_event`、`tg_get_events`、`tg_delete_message`、`tg_pin_message`、`tg_send_media` |
| **3. Full（完整）** | **24** | 6 | 推荐 | Standard + `tg_send_poll`、`tg_stop_poll`、`tg_create_topic`、`tg_manage_topic`、`tg_set_commands`、`tg_get_chat_info`、`tg_send_album`、`tg_miniapp_launch` |

![TeleCraft v0.2.0 架构图](docs/images/architecture.png)

---

## 相关项目

- [telegram-agent-live-chat](https://github.com/sovit79/telegram-agent-live-chat)
- [jcode-alibaba-token-plan](https://github.com/sovit79/jcode-alibaba-token-plan)
- [gridtile](https://github.com/sovit79/gridtile)

License: [MIT](./LICENSE)

---

## ☕ 赞助支持 (Solana)

```
7ezFFRe8fvEPPFySXcgUZoh9sHWN7De7gDCEVceVgDGm
```

SOL、USDC、USDT 均通过此单一地址接收（仅限 SPL 网络）。**通过 SPL 以外网络发送将无法找回**，任何要求汇往其他地址的人都是骗子。付费应用在官方商店购买是最好的支持，其次才是加密货币赞助。
