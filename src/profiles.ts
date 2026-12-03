import type { TeleCraftProfile } from "./types.js";

export interface ProfileSpec {
  id: TeleCraftProfile;
  label: string;
  labelKo: string;
  tagline: string;
  taglineKo: string;
  pollingRequired: boolean;
  recommended?: boolean;
  tools: readonly string[];
  prompts: readonly string[];
  highlights: readonly string[];
  highlightsKo: readonly string[];
}

export const MINIMAL_TOOLS = [
  "tg_thinking_start",
  "tg_thinking_update",
  "tg_thinking_finish",
  "tg_send_message",
  "tg_edit_message",
  "tg_react",
  "tg_send_chat_action"
] as const;

export const STANDARD_EXTRA_TOOLS = [
  "tg_progress_card",
  "tg_send_card",
  "tg_delete_message",
  "tg_pin_message",
  "tg_ask_approval",
  "tg_ask_choice",
  "tg_wait_for_event",
  "tg_get_events",
  "tg_send_media"
] as const;

export const FULL_EXTRA_TOOLS = [
  "tg_send_poll",
  "tg_stop_poll",
  "tg_create_topic",
  "tg_manage_topic",
  "tg_set_commands",
  "tg_get_chat_info",
  "tg_send_album",
  "tg_miniapp_launch"
] as const;

export const STANDARD_TOOLS = [...MINIMAL_TOOLS, ...STANDARD_EXTRA_TOOLS] as const;
export const FULL_TOOLS = [...STANDARD_TOOLS, ...FULL_EXTRA_TOOLS] as const;

export const MINIMAL_PROMPTS = [
  "telegram_ux_guide",
  "ux_pattern_thinking_answer"
] as const;

export const STANDARD_PROMPTS = [
  ...MINIMAL_PROMPTS,
  "ux_pattern_approval_gate",
  "ux_pattern_task_progress"
] as const;

export const FULL_PROMPTS = [
  ...STANDARD_PROMPTS,
  "ux_pattern_decision_poll",
  "ux_pattern_topic_workspace"
] as const;

export const PROFILE_SPECS: Record<TeleCraftProfile, ProfileSpec> = {
  minimal: {
    id: "minimal",
    label: "1. Minimal",
    labelKo: "1. 간결 버전 (Minimal)",
    tagline: "Zero-conflict send-only UX: live thinking drafts, expandable reasoning, reactions, and rich Markdown.",
    taglineKo: "폴링 충돌 없는 초경량 UX: 생각중 스트리밍, 접이식 추론, 이모지 리액션, 리치 마크다운",
    pollingRequired: false,
    tools: MINIMAL_TOOLS,
    prompts: MINIMAL_PROMPTS,
    highlights: [
      "7 focused MCP tools (tiny context footprint)",
      "Bot API 9.3+ sendMessageDraft + auto editMessageText fallback",
      "Collapsible <blockquote expandable> thought traces & tables",
      "Status reactions (👀 → ✅) & typing heartbeat",
      "Works 100% send-only alongside existing OpenClaw/Hermes gateways"
    ],
    highlightsKo: [
      "7개 핵심 MCP 도구만 노출 (최소 컨텍스트 토큰 사용)",
      "Bot API 9.3+ sendMessageDraft 실시간 스트리밍 + 자동 편집 폴백",
      "접이식 추론(<blockquote expandable>), 마크다운 표, 스포일러 지원",
      "이모지 리액션(👀 → ✅) 및 typing 하트비트",
      "폴링이 필요 없어 기존 OpenClaw/Hermes 봇 게이트웨이와 충돌 제로"
    ]
  },
  standard: {
    id: "standard",
    label: "2. Standard (Recommended)",
    labelKo: "2. 중간 버전 ⭐ 권장 (Standard)",
    tagline: "Balanced everyday agent UX: adds progress cards, rich cards, human approvals, button choices, and media.",
    taglineKo: "실전 에이전트 표준: 간결 버전 + 라이브 진행률 카드 + 승인/선택 버튼 + 파일/이미지 전송",
    pollingRequired: true,
    recommended: true,
    tools: STANDARD_TOOLS,
    prompts: STANDARD_PROMPTS,
    highlights: [
      "16 MCP tools (includes all 7 Minimal tools)",
      "Live-updating multi-step Progress Bar Cards",
      "Interactive Approval Gates & Choice Grids with waitForEvent",
      "Rich Cards with badge, fields, expandable details & copy buttons",
      "Media/File sending (photo, document, voice, video, sticker)"
    ],
    highlightsKo: [
      "16개 MCP 도구 (간결 버전 7개 전부 포함)",
      "라이브 다단계 진행률 바 카드 (██████░░░░ 60%)",
      "인라인 버튼 승인 게이트(tg_ask_approval) & 선택 그리드(tg_ask_choice)",
      "배지·필드·접이식 상세·복사 버튼이 포함된 리치 카드(tg_send_card)",
      "로컬 파일/URL/file_id 기반 미디어 및 문서 전송(tg_send_media)"
    ]
  },
  full: {
    id: "full",
    label: "3. Full (Maximum)",
    labelKo: "3. 최대 버전 (Full)",
    tagline: "Complete Telegram native suite: adds polls, quizzes, forum topic workspaces, albums, commands, and Mini Apps.",
    taglineKo: "텔레그램 풀스펙: 중간 버전 + 투표/퀴즈 + 포럼 토픽 + 미디어 앨범 + 명령어 메뉴 + 미니앱",
    pollingRequired: true,
    tools: FULL_TOOLS,
    prompts: FULL_PROMPTS,
    highlights: [
      "All 24 MCP tools & 6 MCP prompts",
      "Native Polls & Interactive Quizzes with explanations",
      "Forum Topic creation & isolation (thread_id workspaces)",
      "2–10 item Media Albums & dynamic Bot Command menus",
      "Built-in Telegram Mini App Server (artifact, form, approval_diff)"
    ],
    highlightsKo: [
      "전체 24개 MCP 도구 + 6개 MCP 프롬프트 + 5개 리소스",
      "네이티브 투표(Poll) 및 해설 포함 퀴즈(Quiz)",
      "슈퍼그룹 포럼 토픽 생성 및 스레드별 작업 격리",
      "2~10장 묶음 미디어 앨범(tg_send_album) & `/` 명령어 메뉴 등록",
      "내장 텔레그램 미니앱 서버 (문서 뷰어, 동적 폼, Diff 승인 UI)"
    ]
  }
};

export function resolveProfile(input?: string | null): TeleCraftProfile {
  const norm = String(input ?? "").trim().toLowerCase();
  if (norm === "1" || norm === "minimal" || norm === "min" || norm === "lite") {
    return "minimal";
  }
  if (norm === "2" || norm === "standard" || norm === "std" || norm === "medium" || norm === "mid") {
    return "standard";
  }
  if (norm === "3" || norm === "full" || norm === "max") {
    return "full";
  }
  return "full";
}

export function getEnabledToolSet(
  profile: TeleCraftProfile = "full",
  customTools?: string[]
): Set<string> {
  if (customTools && customTools.length > 0) {
    return new Set(customTools.map((t) => t.trim()).filter(Boolean));
  }
  return new Set(PROFILE_SPECS[profile].tools);
}

export function getEnabledPromptSet(profile: TeleCraftProfile = "full"): Set<string> {
  return new Set(PROFILE_SPECS[profile].prompts);
}

export function formatProfilesTable(): string {
  const lines: string[] = [
    "TeleCraft Editions (3 Profiles)",
    "═══════════════════════════════",
    ""
  ];

  for (const key of ["minimal", "standard", "full"] as const) {
    const spec = PROFILE_SPECS[key];
    lines.push(`${spec.label}  [${spec.tools.length} tools | polling: ${spec.pollingRequired ? "recommended" : "not needed"}]`);
    lines.push(`  ${spec.tagline}`);
    lines.push(`  Tools: ${spec.tools.join(", ")}`);
    lines.push("");
  }

  lines.push("Select an edition via:");
  lines.push("  • Interactive wizard : telecraft init");
  lines.push("  • CLI flag           : telecraft mcp --profile <minimal|standard|full>");
  lines.push("  • Env variable       : TELECRAFT_PROFILE=standard");
  lines.push("  • Config file        : telecraft.config.json -> { \"profile\": \"standard\" }");
  return lines.join("\n");
}
