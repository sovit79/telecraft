import crypto from "node:crypto";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import { chunkTelegramHtml } from "../format/chunker.js";
import { buildExpandableQuote, escapeHtml } from "../format/markdown.js";
import type { EventHub } from "../runtime/event-hub.js";
import type { RuntimeState } from "../runtime/state.js";
import type {
  ApprovalOptions,
  ApprovalResult,
  CallbackQueryCapturedEvent,
  CardOptions,
  ChatId,
  ChoiceOptions,
  ChoiceResult,
  InlineButtonSpec
} from "../types.js";
import { buildInlineKeyboard, renderRichText } from "./messages.js";

export function renderCardHtml(opts: CardOptions): string {
  const parts: string[] = [];
  const badge = opts.badge ? `${escapeHtml(opts.badge)} ` : "";
  parts.push(`${badge}<b>${escapeHtml(opts.title)}</b>`);

  if (opts.subtitle) {
    parts.push(`<i>${escapeHtml(opts.subtitle)}</i>`);
  }

  if (opts.body) {
    parts.push("");
    parts.push(renderRichText(opts.body, opts.parseMode ?? "markdown"));
  }

  if (opts.fields && opts.fields.length > 0) {
    parts.push("");
    let inlineBuf: string[] = [];
    const flushInline = () => {
      if (inlineBuf.length > 0) {
        parts.push(`• ${inlineBuf.join("  ·  ")}`);
        inlineBuf = [];
      }
    };
    for (const f of opts.fields) {
      const rendered = `<b>${escapeHtml(f.label)}:</b> ${escapeHtml(f.value)}`;
      if (f.inline) {
        inlineBuf.push(rendered);
      } else {
        flushInline();
        parts.push(`• ${rendered}`);
      }
    }
    flushInline();
  }

  if (opts.details) {
    parts.push("");
    parts.push(buildExpandableQuote(opts.detailsTitle ?? "Details", opts.details));
  }

  if (opts.footer) {
    parts.push("");
    parts.push(`<i>${escapeHtml(opts.footer)}</i>`);
  }

  return parts.join("\n");
}

function formatActor(user?: { username?: string; firstName?: string; id?: number }): string {
  if (!user) return "user";
  if (user.username) return `@${user.username}`;
  if (user.firstName) return user.firstName;
  return `user:${user.id ?? "unknown"}`;
}

export class InteractiveUI {
  constructor(
    private readonly client: TeleCraftBot,
    private readonly state: RuntimeState,
    private readonly events: EventHub,
    private readonly getDefaultChatId: () => ChatId | undefined
  ) {}

  /**
   * Wait for an authorized callback_query matching the prompt prefix.
   * Unauthorized users receive a polite toast and the waiter continues until timeout.
   */
  private async waitForAuthorizedCallback(params: {
    chatId: ChatId;
    messageId: number;
    prefix: string;
    allowedUserIds?: number[];
    timeoutMs: number;
  }): Promise<{ event?: CallbackQueryCapturedEvent; timedOut: boolean }> {
    const allowedSet =
      params.allowedUserIds && params.allowedUserIds.length > 0
        ? new Set(params.allowedUserIds)
        : null;
    const deadline = Date.now() + params.timeoutMs;

    while (true) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        return { timedOut: true };
      }

      const res = await this.events.waitForEvent(
        {
          types: ["callback_query"],
          chatId: params.chatId,
          messageId: params.messageId,
          callbackPrefix: params.prefix
        },
        remaining
      );

      if (res.timedOut || !res.event || res.event.type !== "callback_query") {
        return { timedOut: true };
      }

      if (allowedSet && (!res.event.user || !allowedSet.has(res.event.user.id))) {
        try {
          await this.client.callWithRetry(params.chatId, () =>
            this.client.api.answerCallbackQuery(res.event!.type === "callback_query" ? res.event!.callbackQueryId : "", {
              text: "⛔ Only authorized users can respond to this prompt."
            })
          );
        } catch {
          // ignore expired or synthetic callback query ids
        }
        continue;
      }

      return { event: res.event, timedOut: false };
    }
  }

  async sendCard(opts: CardOptions): Promise<{ chatId: ChatId; messageId: number }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const html = renderCardHtml(opts);
    const chunks = chunkTelegramHtml(html, 4000);
    const markup = buildInlineKeyboard(opts.buttons, this.state);

    let firstMessageId = 0;
    for (let i = 0; i < chunks.length; i++) {
      const isFirst = i === 0;
      const isLast = i === chunks.length - 1;
      const sent = await this.client.safeSendHtml(chatId, chunks[i], {
        ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
        ...(isFirst && opts.replyToMessageId !== undefined
          ? { reply_to_message_id: opts.replyToMessageId }
          : {}),
        ...(isLast && markup ? { reply_markup: markup } : {}),
        ...(opts.disableWebPagePreview ? { link_preview_options: { is_disabled: true } } : {}),
        ...(opts.protectContent ? { protect_content: true } : {}),
        ...(opts.disableNotification ? { disable_notification: true } : {})
      });
      if (isFirst) firstMessageId = sent.message_id;
    }

    return { chatId, messageId: firstMessageId };
  }

  async askApproval(opts: ApprovalOptions): Promise<ApprovalResult> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const flowId = crypto.randomUUID().slice(0, 8);
    const prefix = `apr:${flowId}:`;

    const primaryRow: InlineButtonSpec[] = [
      {
        type: "callback",
        text: opts.approveLabel ?? "✅ Approve",
        callbackData: `${prefix}approve`
      },
      {
        type: "callback",
        text: opts.rejectLabel ?? "❌ Reject",
        callbackData: `${prefix}reject`
      }
    ];

    const rows: InlineButtonSpec[][] = [primaryRow];
    if (opts.extraActions && opts.extraActions.length > 0) {
      rows.push(
        opts.extraActions.map((act) => ({
          type: "callback" as const,
          text: act.label,
          callbackData: `${prefix}${act.id}`
        }))
      );
    }

    const baseHtml = renderCardHtml({
      badge: "🛡️",
      title: opts.title,
      body: opts.body,
      fields: opts.fields,
      details: opts.details,
      detailsTitle: "Inspect payload"
    });

    const sent = await this.client.safeSendHtml(chatId, baseHtml, {
      ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
      ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {}),
      ...(opts.protectContent ? { protect_content: true } : {}),
      ...(opts.disableNotification ? { disable_notification: true } : {}),
      reply_markup: buildInlineKeyboard(rows, this.state)
    });

    if (opts.wait === false) {
      return {
        messageId: sent.message_id,
        chatId,
        decision: "pending",
        approved: false,
        timedOut: false
      };
    }

    const res = await this.waitForAuthorizedCallback({
      chatId,
      messageId: sent.message_id,
      prefix,
      allowedUserIds: opts.allowedUserIds,
      timeoutMs: opts.timeoutMs ?? 120_000
    });

    if (res.timedOut || !res.event) {
      if (opts.resolveUpdateMode !== "keep") {
        await this.client.safeEditHtml(
          chatId,
          sent.message_id,
          `${baseHtml}\n\n⏱️ <i>Approval request timed out.</i>`
        );
      }
      return {
        messageId: sent.message_id,
        chatId,
        decision: "timeout",
        approved: false,
        timedOut: true
      };
    }

    const decision = res.event.data.slice(prefix.length);
    const approved = decision === "approve";
    const actor = formatActor(res.event.user);
    const toast = approved ? "Approved!" : decision === "reject" ? "Rejected" : `Selected: ${decision}`;

    try {
      await this.client.callWithRetry(chatId, () =>
        this.client.api.answerCallbackQuery(res.event!.callbackQueryId, {
          text: toast
        })
      );
    } catch {
      // ignore expired callback query id in synthetic tests
    }

    if (opts.resolveUpdateMode !== "keep") {
      const statusIcon = approved ? "✅" : decision === "reject" ? "❌" : "📌";
      const statusText = approved ? "Approved" : decision === "reject" ? "Rejected" : decision;
      await this.client.safeEditHtml(
        chatId,
        sent.message_id,
        `${baseHtml}\n\n${statusIcon} <b>${escapeHtml(statusText)}</b> by ${escapeHtml(actor)}`
      );
    }

    return {
      messageId: sent.message_id,
      chatId,
      decision,
      approved,
      timedOut: false,
      user: res.event.user,
      rawCallbackData: res.event.data
    };
  }

  async askChoice(opts: ChoiceOptions): Promise<ChoiceResult> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const flowId = crypto.randomUUID().slice(0, 8);
    const prefix = `chc:${flowId}:`;
    const cols = Math.max(1, Math.min(4, opts.columns ?? 2));

    const rows: InlineButtonSpec[][] = [];
    for (let i = 0; i < opts.options.length; i += cols) {
      rows.push(
        opts.options.slice(i, i + cols).map((opt) => ({
          type: "callback" as const,
          text: opt.label,
          callbackData: `${prefix}${opt.id}`
        }))
      );
    }

    const baseHtml = renderCardHtml({
      badge: "🎯",
      title: opts.title,
      body: opts.body
    });

    const sent = await this.client.safeSendHtml(chatId, baseHtml, {
      ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
      ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {}),
      ...(opts.protectContent ? { protect_content: true } : {}),
      ...(opts.disableNotification ? { disable_notification: true } : {}),
      reply_markup: buildInlineKeyboard(rows, this.state)
    });

    if (opts.wait === false) {
      return {
        messageId: sent.message_id,
        chatId,
        timedOut: false
      };
    }

    const res = await this.waitForAuthorizedCallback({
      chatId,
      messageId: sent.message_id,
      prefix,
      allowedUserIds: opts.allowedUserIds,
      timeoutMs: opts.timeoutMs ?? 120_000
    });

    if (res.timedOut || !res.event) {
      if (opts.resolveUpdateMode !== "keep") {
        await this.client.safeEditHtml(
          chatId,
          sent.message_id,
          `${baseHtml}\n\n⏱️ <i>Selection timed out.</i>`
        );
      }
      return {
        messageId: sent.message_id,
        chatId,
        timedOut: true
      };
    }

    const selectedId = res.event.data.slice(prefix.length);
    const matched = opts.options.find((o) => o.id === selectedId);
    const selectedLabel = matched?.label ?? selectedId;

    try {
      await this.client.callWithRetry(chatId, () =>
        this.client.api.answerCallbackQuery(res.event!.callbackQueryId, {
          text: `Selected: ${selectedLabel}`
        })
      );
    } catch {
      // ignore in synthetic tests
    }

    if (opts.resolveUpdateMode !== "keep") {
      const actor = formatActor(res.event.user);
      await this.client.safeEditHtml(
        chatId,
        sent.message_id,
        `${baseHtml}\n\n✅ <b>Selected:</b> ${escapeHtml(selectedLabel)} (by ${escapeHtml(actor)})`
      );
    }

    return {
      messageId: sent.message_id,
      chatId,
      selectedId,
      selectedLabel,
      timedOut: false,
      user: res.event.user
    };
  }
}
