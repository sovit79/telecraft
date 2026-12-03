<div align="center">

<img src="./assets/hero-banner.svg" alt="TeleCraft — AI 에이전트용 텔레그램 네이티브 UX 툴킷" width="100%" />

# ✨ TeleCraft (텔레크래프트)

**AI 에이전트를 위한 텔레그램 네이티브 UX 툴킷 · TypeScript SDK · CLI · MCP 서버**

<p>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 20" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/grammY-Bot_API_9.3%2B-26A5E4?style=flat-square&logo=telegram&logoColor=white" alt="grammY" />
  <img src="https://img.shields.io/badge/MCP-3가지_에디션_(7%2F16%2F24)-8B5CF6?style=flat-square" alt="MCP 3 Editions" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-10B981?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="./README.md">🇺🇸 English</a> &nbsp;|&nbsp;
  <b>🇰🇷 한국어</b> &nbsp;|&nbsp;
  <a href="./AGENT_PLAYBOOK.md">📘 Agent UX Playbook</a> &nbsp;|&nbsp;
  <a href="./AGENT_SETUP.md">🤖 에이전트 자동 설치 가이드</a> &nbsp;|&nbsp;
  <a href="./skills/telecraft/SKILL.md">🧩 Drop-In Skill</a> &nbsp;|&nbsp;
  <a href="./examples/README.md">🧪 예제 7종</a>
</p>

</div>

---

## 🎯 에디션 선택 (1. 간결 / 2. 중간 ⭐ / 3. 최대)

에이전트의 컨텍스트 토큰과 용도에 따라 **3가지 에디션** 중 하나를 선택해 설치·실행할 수 있습니다 (`telecraft init` 마법사 또는 `--profile` 옵션).

| 에디션 | 제공 도구 수 | 프롬프트 | 폴링 필요? | 포함된 기능 | 추천 대상 |
| --- | --- | --- | --- | --- | --- |
| **1. Minimal (간결 버전)** | **7개** | 2개 | **불필요** (송신 전용) | `tg_thinking_start/update/finish` (`sendMessageDraft` + 폴백), `tg_send_message`, `tg_edit_message`, `tg_react` (`👀 → ✅`), `tg_send_chat_action` | 최소 토큰 예산, 또는 이미 폴링 중인 OpenClaw/Hermes 봇과 **충돌 없이** 리치 UX만 붙일 때 |
| **2. Standard (중간 버전 ⭐ 권장)** | **16개** | 4개 | **필요** | 간결 버전 전체 + `tg_progress_card`(진행률 바), `tg_send_card`, `tg_ask_approval`(승인 게이트), `tg_ask_choice`(버튼 선택), `tg_wait_for_event`, `tg_get_events`, `tg_delete_message`, `tg_pin_message`, `tg_send_media` | 진행률 카드, 버튼 승인/선택, 파일 전송이 필요한 대부분의 실전 에이전트 |
| **3. Full (최대 버전)** | **24개** | 6개 | **필요** | 중간 버전 전체 + `tg_send_poll`, `tg_stop_poll`(투표/퀴즈), `tg_create_topic`, `tg_manage_topic`(포럼 토픽), `tg_set_commands`, `tg_get_chat_info`, `tg_send_album`, `tg_miniapp_launch`(내장 미니앱) | 투표·퀴즈·포럼 토픽·앨범·명령어 메뉴·미니앱까지 텔레그램 풀스펙을 쓸 때 |

<details>
<summary>🔍 에디션별 정확한 도구 목록 보기 (또는 <code>node dist/cli/index.js profiles</code> 실행)</summary>

- **1. Minimal (7개):** `tg_thinking_start`, `tg_thinking_update`, `tg_thinking_finish`, `tg_send_message`, `tg_edit_message`, `tg_react`, `tg_send_chat_action`
- **2. Standard (+9개 = 16개):** `tg_progress_card`, `tg_send_card`, `tg_delete_message`, `tg_pin_message`, `tg_ask_approval`, `tg_ask_choice`, `tg_wait_for_event`, `tg_get_events`, `tg_send_media`
- **3. Full (+8개 = 24개):** `tg_send_poll`, `tg_stop_poll`, `tg_create_topic`, `tg_manage_topic`, `tg_set_commands`, `tg_get_chat_info`, `tg_send_album`, `tg_miniapp_launch`
- **커스텀 선택:** `TELECRAFT_TOOLS=tg_thinking_start,tg_thinking_finish,...` 로 원하는 도구만 골라 노출 가능

</details>

---

## ✨ 일반 봇 vs. TeleCraft 에이전트

<div align="center">
  <img src="./assets/telegram-ux-preview.svg" alt="일반 텍스트 봇과 TeleCraft 스마트 에이전트 비교" width="100%" />
</div>

---

## ⚡ 1분 설치 방법

### 방법 A: 원라인 설치 + 대화형 에디션 선택 마법사

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/sovit79/telecraft/main/install.ps1 | iex
```

**macOS / Linux:**
```bash
curl -fsSL https://raw.githubusercontent.com/sovit79/telecraft/main/install.sh | sh
```

*(원하는 버전을 미리 지정하려면: Windows는 `$env:TELECRAFT_PROFILE="minimal"`, macOS/Linux는 `TELECRAFT_PROFILE=minimal sh`)*

### 방법 B: 직접 클론 후 설치

```bash
git clone https://github.com/sovit79/telecraft.git
cd telecraft
npm install
npm run build

# 토큰 없이 6가지 텔레그램 UX 미리보기
node dist/cli/index.js demo

# 대화형 설정 마법사 실행 (1 간결 / 2 중간 / 3 최대 선택 + .env 자동 생성)
node dist/cli/index.js init
```

---

## 🔌 에디션별 MCP 서버 설정 예시

### 1. 간결 버전 (`minimal` · 7개 도구 · 폴링 충돌 제로)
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

### 2. 중간 버전 ⭐ 권장 (`standard` · 16개 도구)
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

### 3. 최대 버전 (`full` · 24개 도구 · 미니앱/토픽/투표 포함)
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

---

## 🛠️ CLI 명령어 요약

| 명령어 | 설명 |
| --- | --- |
| `telecraft init` | 대화형 설정 마법사 (1 간결 / 2 중간 / 3 최대 선택 후 `.env` & `telecraft.config.json` 생성) |
| `telecraft profiles` | 3가지 에디션 비교 및 포함 도구 목록 출력 |
| `telecraft mcp [--profile <에디션>]` | MCP stdio 서버 실행 |
| `telecraft demo [--fast]` | 봇 토큰 없이 6가지 UX 시나리오 터미널 시연 |
| `telecraft playbook [--profile <에디션>]` | 선택 에디션에 맞춘 에이전트 UX 플레이북 출력 |
| `telecraft doctor` | 봇 토큰(`getMe`), 채팅 메타데이터, 미니앱 설정 점검 |
| `telecraft send <텍스트>` | 리치 마크다운 메시지 테스트 발송 |

---

## 🧩 에이전트에게 UX 사용법 학습시키기

1. **Skill 파일:** [`skills/telecraft/SKILL.md`](./skills/telecraft/SKILL.md)를 에이전트 스킬 디렉터리에 넣으세요.
2. **MCP 프롬프트/리소스:** `telegram_ux_guide` 프롬프트 또는 `telecraft://playbook/profiles`, `telecraft://playbook/decision-matrix` 리소스를 읽게 하세요.
3. **자동 설치 지침:** [`AGENT_SETUP.md`](./AGENT_SETUP.md)를 에이전트에게 전달하면 설치부터 에디션 설정까지 스스로 수행합니다.

라이선스: [MIT](./LICENSE)
