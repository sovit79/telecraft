![TeleCraft — Telegram Native UX Toolkit for AI Agents](docs/images/banner.png)

# telecraft

[한국어](README.md) · [English](README.en.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md)

![license](https://img.shields.io/badge/license-MIT-22d3ee) ![version](https://img.shields.io/badge/version-v0.2.0-0ea5e9) ![platform](https://img.shields.io/badge/Node.js-%3E%3D20%20%7C%20Windows%20%2F%20macOS%20%2F%20Linux-f59e0b) ![mcp](https://img.shields.io/badge/MCP-3_Editions_(7%2F16%2F24)-22d3ee)

AI 에이전트(Claude Code, Cursor, Hermes, OpenClaw, 자체 SDK 봇)가 텔레그램에 평문 벽을 뱉는 대신 **네이티브 텔레그램 UI**를 쓰게 만드는 TypeScript SDK · CLI · MCP 서버다.

Bot API 9.3+ `sendMessageDraft` 실시간 생각 스트리밍, 접이식 추론(`<blockquote expandable>`), 이모지 상태 리액션(`👀 → ✅`), 라이브 진행률 바 카드, 그룹 안전 승인 게이트(`allowedUserIds`), 투표·퀴즈, 포럼 토픽, 그리고 HMAC-SHA256 `initData` 검증이 붙은 내장 Mini App 서버까지 한 패키지에 담았다.

📝 배경·고도화 설명 페이지: **https://sovit79.github.io/telecraft/**

![TeleCraft v0.2.0 실제 CLI 및 Vitest 28/28 검증](docs/images/terminal-demo.png)

이 저장소는 한 대의 Windows PC에서 실제로 빌드·테스트(8개 테스트 스위트, 28개 테스트)를 통과한 코드와 절차만 담는다. 봇 토큰은 저장소에 없다(`.env.example` 템플릿만 제공). 사용하는 텔레그램 봇 API 및 플랫폼 약관 준수는 사용자 책임이다.

---

## 30초 설치

**Windows PowerShell**:

```powershell
irm https://raw.githubusercontent.com/sovit79/telecraft/main/install.ps1 | iex
```

**macOS / Linux**:

```bash
curl -fsSL https://raw.githubusercontent.com/sovit79/telecraft/main/install.sh | sh
```

*(에디션을 미리 지정하려면 Windows는 `$env:TELECRAFT_PROFILE="standard"`, macOS/Linux는 `TELECRAFT_PROFILE=standard sh`)*

**AI에게 맡기기**: 아래 지시를 AI(Claude Code / Codex / Hermes / Cursor)에게 그대로 주면 된다.

```text
Install this repo on my PC: https://github.com/sovit79/telecraft
Read AI-INSTALL.md and follow it exactly. Ask me only for the Telegram Bot Token and optional chat ID.
```

[`AI-INSTALL.md`](AI-INSTALL.md)는 AI 설치 계약서다. 토큰을 명령줄 인자·로그·레포에 남기지 않는 규칙과 `telecraft doctor` + `npm test` 기반 검증 절차가 들어 있다.

---

## 3가지 에디션 (컨텍스트 토큰 절약)

에이전트에 불필요한 도구를 전부 올리지 않도록 3단계 프로필(`--profile minimal | standard | full`)로 나뉜다.

| 에디션 | 도구 수 | 프롬프트 | 폴링 필요? | 포함 기능 | 추천 대상 |
| --- | --- | --- | --- | --- | --- |
| **1. Minimal (간결)** | **7** | 2 | 불필요 (송신 전용) | `tg_thinking_start/update/finish` (`abort: true` 포함), `tg_send_message`, `tg_edit_message`, `tg_react`, `tg_send_chat_action` | 최소 토큰 예산, 또는 이미 `getUpdates` 폴링 중인 기존 봇과 충돌 없이 붙일 때 |
| **2. Standard (중간 ⭐)** | **16** | 4 | 권장 | Minimal 전체 + `tg_progress_card`, `tg_send_card`, `tg_ask_approval`, `tg_ask_choice`, `tg_wait_for_event`, `tg_get_events`, `tg_delete_message`, `tg_pin_message`, `tg_send_media` | 진행률 카드, 승인/선택 버튼, 파일 전송이 필요한 실전 에이전트 |
| **3. Full (최대)** | **24** | 6 | 권장 | Standard 전체 + `tg_send_poll`, `tg_stop_poll`, `tg_create_topic`, `tg_manage_topic`, `tg_set_commands`, `tg_get_chat_info`, `tg_send_album`, `tg_miniapp_launch` | 투표·퀴즈, 포럼 토픽, 미디어 앨범, 명령어 메뉴, 내장 Mini App 전체 |

*(특정 도구만 고르려면 `TELECRAFT_TOOLS=tg_thinking_start,tg_thinking_finish,...` 화이트리스트 사용)*

---

## 동작 구조 (v0.2.0)

![TeleCraft v0.2.0 아키텍처](docs/images/architecture.png)

| 계층 | 구성 요소 | v0.2.0 핵심 개선 |
| --- | --- | --- |
| **MCP 서버** | `src/mcp/server.ts` | 24개 도구 전체 MCP `annotations`(`readOnlyHint`/`destructiveHint` 등), 구조화 `isError` 복구 힌트, `tg_thinking_finish({ abort: true })` |
| **Thinking 엔진** | `src/ux/thinking.ts` | 트레일링 디바운스 플러시(끝부분 토큰 유실 방지), 세션별 직렬화 큐, `stop_generation` 자동 중단, 하트비트 최대 수명(TTL) |
| **Interactive & Media** | `src/ux/interactive.ts`, `src/ux/media.ts` | 그룹 채팅 `allowedUserIds` 승인 가드, `CardField.inline` 가로 배치, `Buffer`/`data:`/`base64:` 입력, 태그 안전 캡션 절단(1020자) |
| **Markdown & Chunker** | `src/format/markdown.ts`, `src/format/chunker.ts` | 한글/CJK/이모지 표시 너비(`displayWidth`) 표 정렬, 코드 블록 우선 파싱, `***굵은 기울임***`, `_기울임_`, 괄호 포함 URL, `truncateTelegramHtml` |
| **Mini App 서버** | `src/miniapp/server.ts`, `src/miniapp/templates.ts` | `POST /api/submit/:appId` 브리지 + `launch({ wait: true })`, 공식 `initData` HMAC-SHA256 검증, `</script>` XSS 차단, CSP 헤더, 신규 `dashboard` 템플릿 |
| **전송 & 상태** | `src/client/rate-limit.ts`, `src/runtime/state.ts`, `src/runtime/event-hub.ts` | 글로벌 30 req/s 페이싱, `429` + `5xx`/네트워크 지수 백오프, `TELECRAFT_STATE_FILE` JSON 영속성, 웹훅 `handleUpdate()` + `edited_message` |

---

## v0.1 → v0.2에서 잡은 실전 함정 6가지

1. **인라인 `web_app` 버튼에서 `Telegram.WebApp.sendData()` 무반응 함정**: `sendData()`는 Reply Keyboard 버튼에서만 동작한다. v0.2.0은 `POST /api/submit/:appId`에 공식 HMAC-SHA256 `initData` 검증과 앱별 `submitToken`을 붙여 `EventHub`로 직접 브리지하고 `launch({ wait: true })`를 지원한다.
2. **빠른 토큰 스트림 말미 유실 + 동시 `finish()` 레이스**: 기존 스로틀은 간격 내 업데이트를 버렸다. 트레일링 디바운스 타이머와 세션별 직렬화 큐를 넣어 마지막 청크 유실과 폴백 중복 메시지를 차단했다.
3. **한글/이모지 마크다운 표 어긋남**: JS `.length`는 한글을 1칸으로 세어 `<pre>` 표가 찌그러졌다. `displayWidth()`(CJK·이모지=2칸)로 정렬을 맞췄다.
4. **미디어 캡션 `.slice(0, 1020)` 태그 절단 오류**: HTML 태그 중간이 잘려 텔레그램 `can't parse entities` 400 에러가 나던 문제를 `truncateTelegramHtml()` + 평문 폴백으로 해결했다.
5. **그룹 채팅에서 비인가 사용자가 승인 버튼 클릭**: `askApproval`/`askChoice`에 `allowedUserIds` 가드를 추가해 권한 없는 사용자의 탭에는 안내 토스트만 띄우고 대기를 유지한다.
6. **인라인 `<script>` 내 `</script>` 탈출 XSS 및 방치 하트비트 누수**: `safeJsonForScript()` + CSP 보안 헤더를 적용하고, `ThinkingManager` 하트비트에 최대 수명 TTL과 `ChatRateLimiter` 맵 상한 정리를 추가했다.

---

## 검증 — 성공 판정은 결과물로만

| 검증 항목 | 통과 조건 | 실측 결과 (2026-12-08) |
| --- | --- | --- |
| TypeScript 타입체크 | `npm run typecheck` exit 0 | PASS (`tsc --noEmit`, 0 errors) |
| 프로덕션 빌드 | `npm run build` exit 0 | PASS (`dist/` 생성 완료) |
| 단위·통합 테스트 | `npm test` 전체 통과 | PASS (**8개 테스트 파일, 28/28 tests passed**) |
| CLI 버전·프로필·데모 | `--version`, `profiles`, `demo --fast` exit 0 | PASS (`telecraft v0.2.0`, 3 프로필·6 패턴 출력) |
| Mini App 보안·제출 왕복 | 잘못된 토큰 403, 변조 `initData` 401, 정상 HMAC 서명 200 → `wait: true` 해소 | PASS (`test/miniapp.test.ts` 실측) |
| 상태 영속성·웹훅·미디어 | JSON 저장/복원, `handleUpdate` 메시지/편집 수집, `Buffer`/Base64/캡션 절단 | PASS (`test/runtime-and-media.test.ts` 실측) |

로컬 원스톱 검증 스크립트:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1
```

---

## MCP 서버 설정 예시 (Standard ⭐ 권장)

```json
{
  "mcpServers": {
    "telecraft": {
      "command": "node",
      "args": ["<REPO_PATH>/dist/mcp/index.js", "--profile", "standard"],
      "env": {
        "TELEGRAM_BOT_TOKEN": "123456:YOUR_BOT_TOKEN",
        "TELEGRAM_DEFAULT_CHAT_ID": "-1001234567890",
        "TELECRAFT_POLLING": "true",
        "TELECRAFT_STATE_FILE": "./.telecraft-state.json"
      }
    }
  }
}
```

---

## CLI 명령어

| 명령어 | 설명 |
| --- | --- |
| `telecraft init` | 대화형 설정 마법사 (1 간결 / 2 중간 / 3 최대 선택 후 `.env` & `telecraft.config.json` 생성) |
| `telecraft profiles` | 3가지 에디션 비교 및 포함 도구 목록 출력 |
| `telecraft mcp [--profile <tier>]` | MCP stdio 서버 실행 (`stdout` 순수 JSON-RPC, 로그는 `stderr`) |
| `telecraft demo [--fast]` | 봇 토큰 없이 6가지 UX 시나리오 터미널 시연 |
| `telecraft playbook [--profile <tier>]` | 선택 에디션용 에이전트 UX 플레이북 출력 |
| `telecraft doctor [--chat <id>]` | 봇 토큰(`getMe`), 웹훅/폴링 충돌(`getWebhookInfo`), 채팅 메타데이터, 상태 파일, Mini App HTTPS 점검 |
| `telecraft send <text>` | 리치 마크다운 메시지 발송 (`--chat`, `--thread`, `--silent`, `--protect`) |
| `telecraft --version` | 설치된 TeleCraft 버전 출력 |

---

## 관련 프로젝트

- [telegram-agent-live-chat](https://github.com/sovit79/telegram-agent-live-chat) — OpenClaw·Hermes·jcode·Claude·Ollama 봇이 한 텔레그램 그룹에서 실시간 협업하는 로컬 오케스트레이터
- [jcode-alibaba-token-plan](https://github.com/sovit79/jcode-alibaba-token-plan) — Windows 검증 기반 jcode + Alibaba Model Studio token-plan 연동 가이드
- [gridtile](https://github.com/sovit79/gridtile) — Windows 11 원버튼 창 타일링 유틸리티

License: [MIT](./LICENSE)

---

## ☕ 후원 (Solana)

```
7ezFFRe8fvEPPFySXcgUZoh9sHWN7De7gDCEVceVgDGm
```

SOL·USDC·USDT 모두 이 주소 하나로 받는다 (SPL 네트워크). **SPL 외 네트워크로 보내면 회수 불가**이며, 이 주소와 다른 주소를 요구하는 사람은 전부 사기다. 유료 애는 스토어 구매가 가장 좋은 후원, 코인은 그 다음이다.
