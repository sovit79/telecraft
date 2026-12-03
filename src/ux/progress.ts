import crypto from "node:crypto";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import { escapeHtml } from "../format/markdown.js";
import type { RuntimeState } from "../runtime/state.js";
import type {
  ChatId,
  ProgressCardOptions,
  ProgressCardState,
  ProgressStep,
  ProgressStepStatus
} from "../types.js";
import { buildInlineKeyboard } from "./messages.js";

const STEP_ICON: Record<ProgressStepStatus, string> = {
  pending: "⬜",
  running: "⏳",
  done: "✅",
  failed: "❌",
  skipped: "⏭️"
};

/**
 * Render an ASCII/Unicode progress bar like `██████░░░░ 60%`.
 */
export function renderProgressBar(percent: number, width = 10): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = Math.round((clamped / 100) * width);
  const empty = Math.max(0, width - filled);
  return `${"█".repeat(filled)}${"░".repeat(empty)} ${clamped}%`;
}

export function computeAutoPercent(steps: ProgressStep[]): number {
  if (steps.length === 0) return 0;
  let score = 0;
  for (const s of steps) {
    if (s.status === "done" || s.status === "skipped") score += 1;
    else if (s.status === "running") score += 0.4;
  }
  return Math.round((score / steps.length) * 100);
}

export function renderProgressCardHtml(opts: ProgressCardOptions): string {
  const pct = opts.percent ?? computeAutoPercent(opts.steps);
  const bar = renderProgressBar(pct, 12);

  const lines: string[] = [];
  lines.push(`<b>📊 ${escapeHtml(opts.title)}</b>`);
  if (opts.subtitle) {
    lines.push(`<i>${escapeHtml(opts.subtitle)}</i>`);
  }
  lines.push("");
  lines.push(`<code>${escapeHtml(bar)}</code>`);
  lines.push("");

  for (const step of opts.steps) {
    const icon = STEP_ICON[step.status] ?? "⬜";
    const label =
      step.status === "running"
        ? `<b>${escapeHtml(step.label)}</b>`
        : escapeHtml(step.label);
    const detail = step.detail ? ` — <i>${escapeHtml(step.detail)}</i>` : "";
    lines.push(`${icon} ${label}${detail}`);
  }

  if (opts.footer) {
    lines.push("");
    lines.push(`<i>${escapeHtml(opts.footer)}</i>`);
  }

  return lines.join("\n");
}

export class ProgressManager {
  constructor(
    private readonly client: TeleCraftBot,
    private readonly state: RuntimeState,
    private readonly getDefaultChatId: () => ChatId | undefined
  ) {}

  async upsert(opts: ProgressCardOptions): Promise<ProgressCardState> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const cardId = opts.cardId ?? `prog_${crypto.randomUUID().slice(0, 8)}`;
    const existing = this.state.progressCards.get(cardId);
    const targetMessageId = opts.messageId ?? existing?.messageId;

    const html = renderProgressCardHtml(opts);
    const markup = buildInlineKeyboard(opts.buttons, this.state);

    if (targetMessageId) {
      await this.client.safeEditHtml(chatId, targetMessageId, html, {
        ...(markup ? { reply_markup: markup } : {})
      });
      const updated: ProgressCardState = {
        cardId,
        chatId,
        threadId: opts.threadId ?? existing?.threadId,
        messageId: targetMessageId,
        title: opts.title,
        updatedAt: Date.now()
      };
      this.state.progressCards.set(cardId, updated);
      return updated;
    }

    const sent = await this.client.safeSendHtml(chatId, html, {
      ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
      ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {}),
      ...(markup ? { reply_markup: markup } : {})
    });

    const created: ProgressCardState = {
      cardId,
      chatId,
      threadId: opts.threadId,
      messageId: sent.message_id,
      title: opts.title,
      updatedAt: Date.now()
    };
    this.state.progressCards.set(cardId, created);
    return created;
  }
}
