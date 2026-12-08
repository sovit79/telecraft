import crypto from "node:crypto";
import type { ReactionTypeEmoji } from "@grammyjs/types";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import { chunkTelegramHtml, truncateTelegramHtml } from "../format/chunker.js";
import { buildExpandableQuote, escapeHtml } from "../format/markdown.js";
import type { Logger } from "../logger.js";
import type { EventHub } from "../runtime/event-hub.js";
import type { RuntimeState } from "../runtime/state.js";
import type {
  ChatId,
  ThinkingFinishOptions,
  ThinkingSessionState,
  ThinkingStartOptions,
  ThinkingStatus,
  ThinkingUpdateOptions
} from "../types.js";
import { buildInlineKeyboard, renderRichText } from "./messages.js";
import { renderProgressBar } from "./progress.js";

export const STATUS_PRESETS: Record<ThinkingStatus, string> = {
  thinking: "🧠 Thinking...",
  searching: "🔍 Searching...",
  coding: "💻 Writing code...",
  tool: "⚙️ Running tool...",
  writing: "✍️ Drafting response...",
  custom: "✨ Working..."
};

function generateDraftId(): number {
  return Math.max(1, Math.floor(Math.random() * 2_000_000_000));
}

function formatStatusHeader(session: ThinkingSessionState): string {
  const label = session.statusLabel || STATUS_PRESETS[session.status] || STATUS_PRESETS.thinking;
  const parts = [`<b>${escapeHtml(label)}</b>`];
  if (session.progress !== undefined) {
    parts.push(`<code>${escapeHtml(renderProgressBar(session.progress, 10))}</code>`);
  }
  return parts.join("\n");
}

function renderStreamingPreview(session: ThinkingSessionState): string {
  const sections: string[] = [formatStatusHeader(session)];

  if (session.thoughtSteps.length > 0) {
    const omitted = Math.max(0, session.thoughtSteps.length - 4);
    const recent = session.thoughtSteps.slice(-4);
    const lines: string[] = [];
    if (omitted > 0) {
      lines.push(`<i>… ${omitted} earlier ${omitted === 1 ? "step" : "steps"}</i>`);
    }
    for (const s of recent) {
      lines.push(`• ${escapeHtml(s)}`);
    }
    sections.push(`<blockquote>${lines.join("\n")}</blockquote>`);
  }

  if (session.text.trim()) {
    const raw = session.text.trim();
    const tail = raw.length > 3200 ? `…\n${raw.slice(-3200)}` : raw;
    sections.push(escapeHtml(tail));
  }

  const combined = sections.join("\n\n");
  return truncateTelegramHtml(combined, 3995);
}

export class ThinkingSessionHandle {
  constructor(
    readonly sessionId: string,
    private readonly manager: ThinkingManager
  ) {}

  get isAborted(): boolean {
    return Boolean(this.manager.getSession(this.sessionId)?.aborted);
  }

  step(thoughtStep: string, status?: ThinkingStatus): Promise<ThinkingSessionState> {
    return this.manager.update(this.sessionId, {
      thoughtStep,
      ...(status ? { status } : {}),
      force: true
    });
  }

  stream(appendText: string, status: ThinkingStatus = "writing"): Promise<ThinkingSessionState> {
    return this.manager.update(this.sessionId, {
      appendText,
      status
    });
  }

  update(opts: ThinkingUpdateOptions): Promise<ThinkingSessionState> {
    return this.manager.update(this.sessionId, opts);
  }

  finish(opts: ThinkingFinishOptions): Promise<{
    sessionId: string;
    chatId: ChatId;
    messageIds: number[];
    mode: "draft" | "edit";
  }> {
    return this.manager.finish(this.sessionId, opts);
  }

  abort(reason?: string): Promise<void> {
    return this.manager.abort(this.sessionId, reason);
  }
}

/**
 * Manages live thinking indicators and streaming responses using Bot API 9.3+ sendMessageDraft,
 * with automatic fallback to sendMessage + throttled editMessageText, trailing flush debouncing,
 * per-session serialization, and native stop_generation handling.
 */
export class ThinkingManager {
  private readonly heartbeats = new Map<string, ReturnType<typeof setInterval>>();
  private readonly flushTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly sessionQueues = new Map<string, Promise<unknown>>();
  private readonly unsubscribeEvents?: () => void;

  constructor(
    private readonly client: TeleCraftBot,
    private readonly state: RuntimeState,
    private readonly logger: Logger,
    private readonly getDefaultChatId: () => ChatId | undefined,
    private readonly streamIntervalMs = 650,
    events?: EventHub,
    private readonly maxHeartbeatMs = 10 * 60_000
  ) {
    if (events) {
      this.unsubscribeEvents = events.subscribe((ev) => {
        if (ev.type !== "stop_generation") return;
        for (const session of this.state.thinkingSessions.values()) {
          if (session.finished) continue;
          const chatMatches = String(session.chatId) === String(ev.chatId);
          const draftMatches = ev.draftId === undefined || session.draftId === ev.draftId;
          if (chatMatches && draftMatches) {
            session.aborted = true;
            void this.abort(session.sessionId, "Stopped by user.").catch(() => {});
          }
        }
      });
    }
  }

  private enqueue<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.sessionQueues.get(sessionId) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const cleanup = next.then(
      () => {
        if (this.sessionQueues.get(sessionId) === cleanup) {
          this.sessionQueues.delete(sessionId);
        }
      },
      () => {
        if (this.sessionQueues.get(sessionId) === cleanup) {
          this.sessionQueues.delete(sessionId);
        }
      }
    );
    this.sessionQueues.set(sessionId, cleanup);
    return next;
  }

  async start(opts: ThinkingStartOptions = {}): Promise<ThinkingSessionHandle> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const sessionId = `think_${crypto.randomUUID().slice(0, 10)}`;
    const draftId = generateDraftId();

    const initialMode: "draft" | "edit" = opts.mode === "edit" ? "edit" : "draft";
    const session: ThinkingSessionState = {
      sessionId,
      chatId,
      threadId: opts.threadId,
      replyToMessageId: opts.replyToMessageId,
      draftId,
      mode: initialMode,
      status: opts.status ?? "thinking",
      statusLabel: opts.statusLabel,
      thoughtSteps: opts.initialThought ? [opts.initialThought] : [],
      text: "",
      startedAt: Date.now(),
      lastSentAt: 0,
      lastRendered: "",
      finished: false,
      aborted: false,
      canStop: opts.canStop,
      startReacted: false
    };

    this.state.thinkingSessions.set(sessionId, session);

    // Optional reaction on user's message (non-fatal if group forbids reactions)
    const reactEmoji = opts.react === undefined ? "👀" : opts.react;
    if (reactEmoji && opts.replyToMessageId !== undefined) {
      try {
        await this.client.callWithRetry(chatId, () =>
          this.client.api.setMessageReaction(chatId, opts.replyToMessageId!, [
            { type: "emoji", emoji: reactEmoji as ReactionTypeEmoji["emoji"] }
          ])
        );
        session.startReacted = true;
      } catch (err) {
        this.logger.debug("Initial thinking reaction skipped (non-fatal)", {
          chatId,
          err: err instanceof Error ? err.message : String(err)
        });
      }
    }

    // Optional typing indicator
    if (opts.typingAction !== false) {
      try {
        await this.client.callWithRetry(chatId, () =>
          this.client.api.sendChatAction(chatId, "typing", {
            ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {})
          })
        );
      } catch (err) {
        this.logger.debug("sendChatAction typing failed (non-fatal)", {
          chatId,
          err: err instanceof Error ? err.message : String(err)
        });
      }
    }

    await this.enqueue(sessionId, async () => {
      if (session.finished) return;
      const preview = renderStreamingPreview(session);
      await this.pushPreview(session, preview);
    });

    if (opts.typingAction !== false && !session.finished) {
      this.startHeartbeat(session);
    }

    return new ThinkingSessionHandle(sessionId, this);
  }

  private startHeartbeat(session: ThinkingSessionState): void {
    this.stopHeartbeat(session.sessionId);
    const timer = setInterval(() => {
      const expired = Date.now() - session.startedAt > this.maxHeartbeatMs;
      if (session.finished || expired || !this.state.thinkingSessions.has(session.sessionId)) {
        if (expired) {
          this.logger.warn("Thinking heartbeat auto-stopped after max duration", {
            sessionId: session.sessionId,
            maxHeartbeatMs: this.maxHeartbeatMs
          });
        }
        this.stopHeartbeat(session.sessionId);
        return;
      }
      void this.client
        .callWithRetry(session.chatId, () =>
          this.client.api.sendChatAction(session.chatId, "typing", {
            ...(session.threadId !== undefined ? { message_thread_id: session.threadId } : {})
          })
        )
        .catch(() => {
          // ignore transient typing errors
        });
    }, 4500);
    if (typeof timer.unref === "function") {
      timer.unref();
    }
    this.heartbeats.set(session.sessionId, timer);
  }

  private stopHeartbeat(sessionId: string): void {
    const timer = this.heartbeats.get(sessionId);
    if (timer) {
      clearInterval(timer);
      this.heartbeats.delete(sessionId);
    }
  }

  private clearFlushTimer(sessionId: string): void {
    const timer = this.flushTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      this.flushTimers.delete(sessionId);
    }
  }

  private scheduleTrailingFlush(session: ThinkingSessionState): void {
    if (this.flushTimers.has(session.sessionId) || session.finished) return;
    const elapsed = Date.now() - session.lastSentAt;
    const waitMs = Math.max(20, this.streamIntervalMs - elapsed);
    const timer = setTimeout(() => {
      this.flushTimers.delete(session.sessionId);
      if (session.finished || !this.state.thinkingSessions.has(session.sessionId)) return;
      void this.enqueue(session.sessionId, async () => {
        if (session.finished) return;
        const latestPreview = renderStreamingPreview(session);
        if (latestPreview !== session.lastRendered) {
          await this.pushPreview(session, latestPreview);
        }
      }).catch((err) => {
        this.logger.debug("Trailing thinking flush failed (non-fatal)", {
          sessionId: session.sessionId,
          err: err instanceof Error ? err.message : String(err)
        });
      });
    }, waitMs);
    if (typeof timer.unref === "function") {
      timer.unref();
    }
    this.flushTimers.set(session.sessionId, timer);
  }

  dispose(): void {
    this.unsubscribeEvents?.();
    for (const sessionId of [...this.heartbeats.keys()]) {
      this.stopHeartbeat(sessionId);
    }
    for (const sessionId of [...this.flushTimers.keys()]) {
      this.clearFlushTimer(sessionId);
    }
  }

  getSession(sessionId: string): ThinkingSessionState | undefined {
    return this.state.thinkingSessions.get(sessionId);
  }

  async update(sessionId: string, opts: ThinkingUpdateOptions): Promise<ThinkingSessionState> {
    const session = this.state.thinkingSessions.get(sessionId);
    if (!session) {
      throw new Error(`Thinking session not found: ${sessionId}`);
    }
    if (session.finished) {
      return session;
    }

    if (opts.status !== undefined) session.status = opts.status;
    if (opts.statusLabel !== undefined) session.statusLabel = opts.statusLabel;
    if (opts.progress !== undefined) session.progress = opts.progress;
    if (opts.thoughtStep) session.thoughtSteps.push(opts.thoughtStep);
    if (opts.text !== undefined) {
      session.text = opts.text;
    } else if (opts.appendText !== undefined) {
      session.text += opts.appendText;
    }

    const preview = renderStreamingPreview(session);
    if (preview === session.lastRendered) {
      return session;
    }

    const now = Date.now();
    const due = now - session.lastSentAt >= this.streamIntervalMs;
    if (opts.force || due) {
      this.clearFlushTimer(sessionId);
      await this.enqueue(sessionId, async () => {
        if (session.finished) return;
        const latest = renderStreamingPreview(session);
        if (latest !== session.lastRendered) {
          await this.pushPreview(session, latest);
        }
      });
    } else {
      this.scheduleTrailingFlush(session);
    }

    return session;
  }

  private async pushPreview(session: ThinkingSessionState, html: string): Promise<void> {
    if (session.finished) return;

    if (session.mode === "draft") {
      try {
        await this.client.sendMessageDraft({
          chatId: session.chatId,
          draftId: session.draftId,
          text: html,
          threadId: session.threadId,
          parseMode: "HTML",
          canStop: session.canStop
        });
        session.lastSentAt = Date.now();
        session.lastRendered = html;
        return;
      } catch (err) {
        this.logger.info("sendMessageDraft unsupported or failed; falling back to edit mode", {
          chatId: session.chatId,
          err: err instanceof Error ? err.message : String(err)
        });
        session.mode = "edit";
      }
    }

    if (session.finished) return;

    // Fallback edit mode
    if (!session.messageId) {
      const sent = await this.client.safeSendHtml(session.chatId, html, {
        ...(session.threadId !== undefined ? { message_thread_id: session.threadId } : {}),
        ...(session.replyToMessageId !== undefined
          ? { reply_to_message_id: session.replyToMessageId }
          : {})
      });
      session.messageId = sent.message_id;
    } else {
      await this.client.safeEditHtml(
        session.chatId,
        session.messageId,
        html,
        {},
        this.streamIntervalMs
      );
    }
    session.lastSentAt = Date.now();
    session.lastRendered = html;
  }

  async finish(
    sessionId: string,
    opts: ThinkingFinishOptions
  ): Promise<{
    sessionId: string;
    chatId: ChatId;
    messageIds: number[];
    mode: "draft" | "edit";
  }> {
    const session = this.state.thinkingSessions.get(sessionId);
    if (!session) {
      throw new Error(`Thinking session not found: ${sessionId}`);
    }
    session.finished = true;
    this.stopHeartbeat(sessionId);
    this.clearFlushTimer(sessionId);

    return this.enqueue(sessionId, async () => {
      const parts: string[] = [];
      const showThinking = opts.showThinking ?? "expandable";
      if (session.thoughtSteps.length > 0 && showThinking !== "hidden") {
        const title = opts.thinkingTitle ?? "💭 Thought process";
        const body = session.thoughtSteps.map((s) => `• ${s}`).join("\n");
        if (showThinking === "expandable") {
          parts.push(buildExpandableQuote(title, body));
        } else {
          parts.push(`<blockquote><b>${escapeHtml(title)}</b>\n${escapeHtml(body)}</blockquote>`);
        }
      }

      const mainHtml = renderRichText(opts.finalText, opts.parseMode ?? "markdown");
      if (mainHtml) {
        parts.push(mainHtml);
      }

      const fullHtml = parts.join("\n\n") || " ";
      const chunks = chunkTelegramHtml(fullHtml, 4000);
      const markup = buildInlineKeyboard(opts.buttons, this.state);
      const commonSendFlags = {
        ...(opts.disableWebPagePreview ? { link_preview_options: { is_disabled: true } } : {}),
        ...(opts.protectContent ? { protect_content: true } : {}),
        ...(opts.disableNotification ? { disable_notification: true } : {})
      };

      const messageIds: number[] = [];

      if (session.mode === "edit" && session.messageId) {
        await this.client.safeEditHtml(session.chatId, session.messageId, chunks[0], {
          ...(chunks.length === 1 && markup ? { reply_markup: markup } : {}),
          ...(opts.disableWebPagePreview ? { link_preview_options: { is_disabled: true } } : {})
        });
        messageIds.push(session.messageId);

        for (let i = 1; i < chunks.length; i++) {
          const isLast = i === chunks.length - 1;
          const sent = await this.client.safeSendHtml(session.chatId, chunks[i], {
            ...(session.threadId !== undefined ? { message_thread_id: session.threadId } : {}),
            ...(isLast && markup ? { reply_markup: markup } : {}),
            ...commonSendFlags
          });
          messageIds.push(sent.message_id);
        }
      } else {
        // Draft mode finalizes via persistent sendMessage
        for (let i = 0; i < chunks.length; i++) {
          const isFirst = i === 0;
          const isLast = i === chunks.length - 1;
          const sent = await this.client.safeSendHtml(session.chatId, chunks[i], {
            ...(session.threadId !== undefined ? { message_thread_id: session.threadId } : {}),
            ...(isFirst && session.replyToMessageId !== undefined
              ? { reply_to_message_id: session.replyToMessageId }
              : {}),
            ...(isLast && markup ? { reply_markup: markup } : {}),
            ...commonSendFlags
          });
          messageIds.push(sent.message_id);
        }
      }

      const finishEmoji = opts.reactEmoji === undefined ? "✅" : opts.reactEmoji;
      if (finishEmoji && session.replyToMessageId !== undefined) {
        try {
          await this.client.callWithRetry(session.chatId, () =>
            this.client.api.setMessageReaction(session.chatId, session.replyToMessageId!, [
              { type: "emoji", emoji: finishEmoji as ReactionTypeEmoji["emoji"] }
            ])
          );
        } catch (err) {
          this.logger.debug("Final thinking reaction skipped (non-fatal)", {
            chatId: session.chatId,
            err: err instanceof Error ? err.message : String(err)
          });
        }
      }

      this.state.thinkingSessions.delete(sessionId);

      return {
        sessionId,
        chatId: session.chatId,
        messageIds,
        mode: session.mode
      };
    });
  }

  async abort(sessionId: string, reason = "Cancelled."): Promise<void> {
    const session = this.state.thinkingSessions.get(sessionId);
    if (!session) return;
    session.finished = true;
    session.aborted = true;
    this.stopHeartbeat(sessionId);
    this.clearFlushTimer(sessionId);

    await this.enqueue(sessionId, async () => {
      if (session.mode === "edit" && session.messageId) {
        try {
          await this.client.safeEditHtml(
            session.chatId,
            session.messageId,
            `🛑 <i>${escapeHtml(reason)}</i>`
          );
        } catch (err) {
          this.logger.debug("abort edit failed (non-fatal)", {
            sessionId,
            err: err instanceof Error ? err.message : String(err)
          });
        }
      }

      if (session.replyToMessageId !== undefined) {
        try {
          await this.client.callWithRetry(session.chatId, () =>
            this.client.api.setMessageReaction(session.chatId, session.replyToMessageId!, [
              { type: "emoji", emoji: "❌" as ReactionTypeEmoji["emoji"] }
            ])
          );
        } catch {
          // non-fatal
        }
      }

      this.state.thinkingSessions.delete(sessionId);
    });
  }
}
