import { Bot, GrammyError, type Api } from "grammy";
import type { InlineKeyboardMarkup, Message, ParseMode } from "@grammyjs/types";
import type { Logger } from "../logger.js";
import { stripHtml } from "../format/markdown.js";
import type { ChatId, TeleCraftConfig } from "../types.js";
import { ChatRateLimiter } from "./rate-limit.js";

export interface SendMessageDraftParams {
  chatId: ChatId;
  draftId: number;
  text: string;
  threadId?: number;
  parseMode?: ParseMode;
  canStop?: boolean;
  keepOnStop?: boolean;
}

export interface SafeSendExtra {
  message_thread_id?: number;
  reply_to_message_id?: number;
  reply_markup?: InlineKeyboardMarkup;
  link_preview_options?: { is_disabled?: boolean };
  protect_content?: boolean;
  disable_notification?: boolean;
}

function isEntityParseError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /can't parse entities|parse_mode|tag\s+"?[a-z0-9-]+"?\s+is\s+not\s+closed|unexpected end tag/i.test(
    msg
  );
}

function isNotModifiedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /message is not modified/i.test(msg);
}

/**
 * Rate-limited grammY Bot wrapper with Bot API 9.3+ sendMessageDraft support and safe HTML fallbacks.
 */
export class TeleCraftBot {
  readonly bot: Bot;
  readonly api: Api;
  readonly limiter: ChatRateLimiter;
  readonly logger: Logger;
  readonly config: TeleCraftConfig;

  constructor(config: TeleCraftConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
    this.limiter = new ChatRateLimiter({
      minIntervalMs: 55,
      globalMinIntervalMs: config.globalMinIntervalMs ?? 34,
      maxRetries: 2,
      logger
    });

    const token = config.token || "000000:DUMMY_TOKEN_FOR_OFFLINE_TESTS";
    this.bot = new Bot(token, {
      client: {
        apiRoot: config.apiRoot,
        fetch: config.fetchFn as never
      }
    });
    this.api = this.bot.api;
  }

  async callWithRetry<T>(
    chatKey: ChatId | string,
    fn: () => Promise<T>,
    minIntervalOverride?: number
  ): Promise<T> {
    return this.limiter.schedule(String(chatKey), fn, minIntervalOverride);
  }

  /**
   * Stream a partial message draft using Telegram Bot API 9.3+ sendMessageDraft,
   * retrying as stripped plain text if HTML entity parsing fails before letting callers fall back.
   */
  async sendMessageDraft(params: SendMessageDraftParams): Promise<true> {
    const numericChatId =
      typeof params.chatId === "number" ? params.chatId : Number(params.chatId);
    const chatIdArg = Number.isFinite(numericChatId)
      ? numericChatId
      : (params.chatId as unknown as number);

    try {
      return await this.callWithRetry(params.chatId, async () => {
        return this.api.sendMessageDraft(chatIdArg, params.draftId, params.text, {
          ...(params.threadId !== undefined ? { message_thread_id: params.threadId } : {}),
          ...(params.parseMode ? { parse_mode: params.parseMode } : {}),
          ...(params.canStop !== undefined ? { can_stop: params.canStop } : {}),
          ...(params.keepOnStop !== undefined ? { keep_on_stop: params.keepOnStop } : {})
        });
      });
    } catch (err) {
      if (params.parseMode === "HTML" && isEntityParseError(err)) {
        this.logger.warn("Telegram rejected HTML entities on sendMessageDraft; retrying as plain text", {
          chatId: params.chatId
        });
        const plain = stripHtml(params.text) || " ";
        return this.callWithRetry(params.chatId, async () => {
          return this.api.sendMessageDraft(chatIdArg, params.draftId, plain, {
            ...(params.threadId !== undefined ? { message_thread_id: params.threadId } : {}),
            ...(params.canStop !== undefined ? { can_stop: params.canStop } : {}),
            ...(params.keepOnStop !== undefined ? { keep_on_stop: params.keepOnStop } : {})
          });
        });
      }
      throw err;
    }
  }

  /**
   * Inspect active Telegram webhook configuration (useful in doctor checks).
   */
  async getWebhookInfo() {
    return this.callWithRetry("webhook", () => this.api.getWebhookInfo());
  }

  /**
   * Send an HTML-formatted message, automatically falling back to stripped plain text if entity parsing fails.
   */
  async safeSendHtml(
    chatId: ChatId,
    html: string,
    extra: SafeSendExtra = {}
  ): Promise<Message.TextMessage> {
    try {
      return await this.callWithRetry(chatId, () =>
        this.api.sendMessage(chatId, html, {
          ...extra,
          parse_mode: "HTML"
        })
      );
    } catch (err) {
      if (isEntityParseError(err)) {
        this.logger.warn("Telegram rejected HTML entities on sendMessage; retrying as plain text", {
          chatId,
          error: err instanceof Error ? err.message : String(err)
        });
        const plain = stripHtml(html) || " ";
        return this.callWithRetry(chatId, () => this.api.sendMessage(chatId, plain, extra));
      }
      throw err;
    }
  }

  /**
   * Edit an HTML-formatted message, ignoring "message is not modified" and falling back to plain text on entity errors.
   */
  async safeEditHtml(
    chatId: ChatId,
    messageId: number,
    html: string,
    extra: {
      reply_markup?: InlineKeyboardMarkup;
      link_preview_options?: { is_disabled?: boolean };
    } = {},
    minIntervalOverride?: number
  ): Promise<Awaited<ReturnType<Api["editMessageText"]>> | true> {
    try {
      return await this.callWithRetry(
        chatId,
        () =>
          this.api.editMessageText(chatId, messageId, html, {
            ...extra,
            parse_mode: "HTML"
          }),
        minIntervalOverride
      );
    } catch (err) {
      if (isNotModifiedError(err)) {
        return true;
      }
      if (isEntityParseError(err)) {
        this.logger.warn("Telegram rejected HTML entities on editMessageText; retrying as plain text", {
          chatId,
          messageId
        });
        const plain = stripHtml(html) || " ";
        try {
          return await this.callWithRetry(
            chatId,
            () => this.api.editMessageText(chatId, messageId, plain, extra),
            minIntervalOverride
          );
        } catch (plainErr) {
          if (isNotModifiedError(plainErr)) return true;
          throw plainErr;
        }
      }
      if (err instanceof GrammyError && err.error_code === 400 && isNotModifiedError(err)) {
        return true;
      }
      throw err;
    }
  }
}
