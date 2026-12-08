![TeleCraft — AIエージェント向け Telegram ネイティブ UX ツールキット](docs/images/banner.png)

# telecraft

[한국어](README.md) · [English](README.en.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md)

![license](https://img.shields.io/badge/license-MIT-22d3ee) ![version](https://img.shields.io/badge/version-v0.2.0-0ea5e9) ![platform](https://img.shields.io/badge/Node.js-%3E%3D20%20%7C%20Windows%20%2F%20macOS%20%2F%20Linux-f59e0b) ![mcp](https://img.shields.io/badge/MCP-3_Editions_(7%2F16%2F24)-22d3ee)

**TeleCraft** は、AI エージェント（Claude Code・Cursor・Hermes・OpenClaw・独自 SDK）が Telegram でプレーンテキストの壁ではなく **ネイティブ Telegram UI** を使えるようにする TypeScript SDK・CLI・3段階 MCP サーバーです。

Bot API 9.3+ `sendMessageDraft` リアルタイム思考ストリーミング（末尾デバウンスフラッシュ対応）、折りたたみ推論 `<blockquote expandable>`、絵文字リアクション（`👀 → ✅`）、ライブ進捗カード、グループ安全な承認ゲート（`allowedUserIds`）、投票・クイズ、フォーラムトピック、CJK/絵文字幅対応 Markdown テーブル、JSON 状態永続化、Webhook 対応、公式 HMAC-SHA256 `initData` 検証付き Mini App サーバー（`artifact`・`form`・`approval_diff`・`dashboard`）を内蔵しています。

📝 概要ページ: **https://sovit79.github.io/telecraft/**

![TeleCraft v0.2.0 CLI と Vitest 28/28 検証結果](docs/images/terminal-demo.png)

本リポジトリは Windows PC で実際にビルド・検証した手順とコードのみを含みます（8 テストスイート・28/28 テスト通過）。トークンは一切含まれていません。規約遵守は利用者の責任です。

---

## 30 秒インストール

**Windows PowerShell**:

```powershell
irm https://raw.githubusercontent.com/sovit79/telecraft/main/install.ps1 | iex
```

**macOS / Linux**:

```bash
curl -fsSL https://raw.githubusercontent.com/sovit79/telecraft/main/install.sh | sh
```

---

## 3 段階エディション（コンテキスト消費を最適化）

| エディション | ツール数 | プロンプト | ポーリング必要？ | 主な機能 |
| --- | --- | --- | --- | --- |
| **1. Minimal（最小）** | **7** | 2 | 不要（送信専用） | `tg_thinking_start/update/finish`（`abort: true` 対応）、`tg_send_message`、`tg_edit_message`、`tg_react`、`tg_send_chat_action` |
| **2. Standard ⭐（標準）** | **16** | 4 | 推奨 | Minimal + `tg_progress_card`、`tg_send_card`、`tg_ask_approval`、`tg_ask_choice`、`tg_wait_for_event`、`tg_get_events`、`tg_delete_message`、`tg_pin_message`、`tg_send_media` |
| **3. Full（フル）** | **24** | 6 | 推奨 | Standard + `tg_send_poll`、`tg_stop_poll`、`tg_create_topic`、`tg_manage_topic`、`tg_set_commands`、`tg_get_chat_info`、`tg_send_album`、`tg_miniapp_launch` |

![TeleCraft v0.2.0 アーキテクチャ](docs/images/architecture.png)

---

## 関連プロジェクト

- [telegram-agent-live-chat](https://github.com/sovit79/telegram-agent-live-chat)
- [jcode-alibaba-token-plan](https://github.com/sovit79/jcode-alibaba-token-plan)
- [gridtile](https://github.com/sovit79/gridtile)

License: [MIT](./LICENSE)

---

## ☕ サポート (Solana)

```
7ezFFRe8fvEPPFySXcgUZoh9sHWN7De7gDCEVceVgDGm
```

SOL・USDC・USDT はすべてこの 1 つのアドレスで受け付けます（SPL ネットワーク専用）。**SPL 以外のネットワークで送金すると回収不能**であり、別のアドレスを要求する相手はすべて詐欺です。有料アプリは公式ストアでの購入が最も大きな支援となり、暗号資産はその次です。
