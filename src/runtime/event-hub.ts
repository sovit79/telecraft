import crypto from "node:crypto";
import type { ReactionType, Update, User } from "@grammyjs/types";
import type { TeleCraftBot } from "../client/bot.js";
import type { Logger } from "../logger.js";
import type {
  CapturedEvent,
  EventFilter,
  EventUser
} from "../types.js";
import type { RuntimeState } from "./state.js";

function mapUser(u?: User): EventUser | undefined {
  if (!u) return undefined;
  return {
    id: u.id,
    username: u.username,
    firstName: u.first_name,
    lastName: u.last_name,
    isBot: u.is_bot
  };
}

function reactionToStrings(list: ReactionType[] | undefined): string[] {
  if (!Array.isArray(list)) return [];
  return list.map((item) => {
    if (item.type === "emoji") return item.emoji;
    if (item.type === "custom_emoji") return `custom:${item.custom_emoji_id}`;
    return item.type;
  });
}

function matchesFilter(event: CapturedEvent, filter: EventFilter): boolean {
  if (filter.types && filter.types.length > 0 && !filter.types.includes(event.type)) {
    return false;
  }
  if (filter.chatId !== undefined && String(event.chatId) !== String(filter.chatId)) {
    return false;
  }
  if (filter.threadId !== undefined && event.threadId !== filter.threadId) {
    return false;
  }
  if (filter.messageId !== undefined && event.messageId !== filter.messageId) {
    return false;
  }
  if (filter.userId !== undefined && event.user?.id !== filter.userId) {
    return false;
  }
  if (filter.sinceTimestamp !== undefined && event.timestamp < filter.sinceTimestamp) {
    return false;
  }
  if (filter.callbackPrefix !== undefined) {
    if (event.type !== "callback_query" || !event.data.startsWith(filter.callbackPrefix)) {
      return false;
    }
  }
  if (filter.pollId !== undefined) {
    if (event.type !== "poll_answer" || event.pollId !== filter.pollId) {
      return false;
    }
  }
  return true;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type InjectableCapturedEvent = DistributiveOmit<CapturedEvent, "eventId" | "timestamp"> & {
  eventId?: string;
  timestamp?: number;
};

interface Waiter {
  filter: EventFilter;
  resolve: (result: { event?: CapturedEvent; timedOut: boolean }) => void;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * Captures Telegram Bot API updates (messages, callback queries, reactions, poll answers, web_app_data)
 * into a bounded ring buffer and supports promise-based waiters.
 */
export class EventHub {
  private readonly client: TeleCraftBot;
  private readonly state: RuntimeState;
  private readonly logger: Logger;
  private readonly maxEvents: number;
  private readonly events: CapturedEvent[] = [];
  private readonly waiters = new Set<Waiter>();
  private readonly listeners = new Set<(event: CapturedEvent) => void>();
  private hooksInstalled = false;
  private pollingActive = false;

  constructor(client: TeleCraftBot, state: RuntimeState, logger: Logger, maxEvents = 200) {
    this.client = client;
    this.state = state;
    this.logger = logger;
    this.maxEvents = maxEvents;
    this.installHooks();
  }

  private installHooks(): void {
    if (this.hooksInstalled) return;
    this.hooksInstalled = true;
    const { bot } = this.client;

    bot.on("callback_query:data", async (ctx, next) => {
      const cq = ctx.callbackQuery;
      const resolvedData = this.state.resolveCallback(cq.data);
      const event: CapturedEvent = {
        eventId: crypto.randomUUID(),
        type: "callback_query",
        chatId: cq.message?.chat.id ?? cq.from.id,
        threadId: cq.message?.message_thread_id,
        messageId: cq.message?.message_id,
        callbackQueryId: cq.id,
        data: resolvedData,
        user: mapUser(cq.from),
        timestamp: Date.now()
      };

      const matchedWaiter = this.hasMatchingWaiter(event);
      this.pushEvent(event);

      // If no waiter will answer with a custom toast, clear Telegram's loading spinner automatically
      if (!matchedWaiter) {
        try {
          await ctx.answerCallbackQuery();
        } catch (err) {
          this.logger.debug("answerCallbackQuery failed (non-fatal)", {
            err: err instanceof Error ? err.message : String(err)
          });
        }
      }

      await next();
    });

    bot.on("message_reaction", async (ctx, next) => {
      const mr = ctx.messageReaction;
      if (mr) {
        this.pushEvent({
          eventId: crypto.randomUUID(),
          type: "reaction",
          chatId: mr.chat.id,
          messageId: mr.message_id,
          user: mapUser(mr.user),
          oldReactions: reactionToStrings(mr.old_reaction),
          newReactions: reactionToStrings(mr.new_reaction),
          timestamp: Date.now()
        });
      }
      await next();
    });

    bot.on("poll_answer", async (ctx, next) => {
      const pa = ctx.pollAnswer;
      if (pa) {
        this.pushEvent({
          eventId: crypto.randomUUID(),
          type: "poll_answer",
          chatId: pa.voter_chat?.id ?? pa.user?.id ?? 0,
          pollId: pa.poll_id,
          optionIds: pa.option_ids,
          user: mapUser(pa.user),
          timestamp: Date.now()
        });
      }
      await next();
    });

    bot.on("message", async (ctx, next) => {
      const msg = ctx.message;
      if (msg.web_app_data) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(msg.web_app_data.data);
        } catch {
          parsed = undefined;
        }
        this.pushEvent({
          eventId: crypto.randomUUID(),
          type: "web_app_data",
          chatId: msg.chat.id,
          threadId: msg.message_thread_id,
          messageId: msg.message_id,
          data: msg.web_app_data.data,
          parsed,
          buttonText: msg.web_app_data.button_text,
          user: mapUser(msg.from),
          timestamp: Date.now()
        });
      } else {
        const text = msg.text ?? msg.caption ?? "";
        this.pushEvent({
          eventId: crypto.randomUUID(),
          type: "message",
          chatId: msg.chat.id,
          threadId: msg.message_thread_id,
          messageId: msg.message_id,
          replyToMessageId: msg.reply_to_message?.message_id,
          text,
          user: mapUser(msg.from),
          timestamp: Date.now()
        });
      }
      await next();
    });

    bot.on("edited_message", async (ctx, next) => {
      const msg = ctx.editedMessage;
      if (msg) {
        const text = msg.text ?? msg.caption ?? "";
        this.pushEvent({
          eventId: crypto.randomUUID(),
          type: "edited_message",
          chatId: msg.chat.id,
          threadId: msg.message_thread_id,
          messageId: msg.message_id,
          text,
          editDate: msg.edit_date,
          user: mapUser(msg.from),
          timestamp: Date.now()
        });
      }
      await next();
    });

    bot.use(async (ctx, next) => {
      const rawUpdate = ctx.update as unknown as Record<string, unknown>;
      const stopped = rawUpdate.stopped_message_generation as
        | { chat?: { id?: number | string }; message_thread_id?: number; draft_id?: number; from?: User }
        | undefined;
      if (stopped?.chat?.id !== undefined) {
        this.pushEvent({
          eventId: crypto.randomUUID(),
          type: "stop_generation",
          chatId: stopped.chat.id,
          threadId: stopped.message_thread_id,
          draftId: stopped.draft_id,
          user: mapUser(stopped.from),
          timestamp: Date.now()
        });
      }
      await next();
    });
  }

  private hasMatchingWaiter(event: CapturedEvent): boolean {
    for (const waiter of this.waiters) {
      if (matchesFilter(event, waiter.filter)) {
        return true;
      }
    }
    return false;
  }

  private pushEvent(event: CapturedEvent): void {
    this.events.push(event);
    if (this.events.length > this.maxEvents) {
      this.events.splice(0, this.events.length - this.maxEvents);
    }

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        this.logger.warn("Event listener threw", {
          err: err instanceof Error ? err.message : String(err)
        });
      }
    }

    for (const waiter of [...this.waiters]) {
      if (matchesFilter(event, waiter.filter)) {
        if (waiter.timer) clearTimeout(waiter.timer);
        this.waiters.delete(waiter);
        waiter.resolve({ event, timedOut: false });
      }
    }
  }

  /**
   * Inject a synthetic or webhook-delivered event directly into the hub (useful for tests or webhooks).
   */
  injectEvent(event: InjectableCapturedEvent): CapturedEvent {
    const normalized = {
      ...event,
      eventId: event.eventId ?? crypto.randomUUID(),
      timestamp: event.timestamp ?? Date.now()
    } as CapturedEvent;

    if (normalized.type === "callback_query") {
      normalized.data = this.state.resolveCallback(normalized.data);
    }

    this.pushEvent(normalized);
    return normalized;
  }

  subscribe(listener: (event: CapturedEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getRecentEvents(filter: EventFilter = {}, limit = 50): CapturedEvent[] {
    const matched = this.events.filter((ev) => matchesFilter(ev, filter));
    if (limit <= 0) return [];
    return matched.slice(-limit);
  }

  /**
   * Wait for the next event matching `filter` (or immediately return a recent matching event if `sinceTimestamp` matches).
   */
  waitForEvent(
    filter: EventFilter = {},
    timeoutMs = 60_000
  ): Promise<{ event?: CapturedEvent; timedOut: boolean }> {
    if (filter.sinceTimestamp !== undefined) {
      const existing = this.events.find((ev) => matchesFilter(ev, filter));
      if (existing) {
        return Promise.resolve({ event: existing, timedOut: false });
      }
    }

    return new Promise((resolve) => {
      const waiter: Waiter = {
        filter,
        resolve
      };
      if (timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          this.waiters.delete(waiter);
          resolve({ timedOut: true });
        }, timeoutMs);
        if (typeof waiter.timer.unref === "function") {
          waiter.timer.unref();
        }
      }
      this.waiters.add(waiter);
    });
  }

  /**
   * Feed a raw Telegram Webhook Update directly into grammY middleware & EventHub.
   * Ideal for serverless / reverse-proxy webhook deployments without long polling.
   */
  async handleUpdate(rawUpdate: Update): Promise<void> {
    if (!this.client.bot.isInited()) {
      await this.client.bot.init();
    }
    await this.client.bot.handleUpdate(rawUpdate);
  }

  /**
   * Cancel all pending event waiters cleanly (used during shutdown).
   */
  clearWaiters(): void {
    for (const waiter of [...this.waiters]) {
      if (waiter.timer) clearTimeout(waiter.timer);
      this.waiters.delete(waiter);
      waiter.resolve({ timedOut: true });
    }
  }

  /**
   * Start grammY long polling with explicit reaction & poll updates enabled.
   */
  async startPolling(): Promise<void> {
    if (this.pollingActive) return;
    this.pollingActive = true;

    this.client.bot.catch((err) => {
      this.logger.error("grammY polling error", err.error ?? err);
    });

    // bot.start() resolves only when stopped, so kick off in background and verify init first
    await this.client.bot.init();
    void this.client.bot
      .start({
        allowed_updates: [
          "message",
          "edited_message",
          "callback_query",
          "message_reaction",
          "message_reaction_count",
          "poll",
          "poll_answer"
        ]
      })
      .catch((err) => {
        this.pollingActive = false;
        this.logger.error("grammY polling stopped unexpectedly", err);
      });
  }

  async stopPolling(): Promise<void> {
    this.clearWaiters();
    if (!this.pollingActive) return;
    this.pollingActive = false;
    await this.client.bot.stop();
  }

  isPolling(): boolean {
    return this.pollingActive;
  }
}
