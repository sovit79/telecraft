import type {
  BotCommand,
  BotCommandScope,
  InlineKeyboardMarkup,
  LanguageCode,
  ReactionTypeEmoji
} from "@grammyjs/types";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import { chunkTelegramHtml } from "../format/chunker.js";
import { escapeHtml, markdownToTelegramHtml } from "../format/markdown.js";
import type { RuntimeState } from "../runtime/state.js";
import type { ChatId, InlineButtonSpec } from "../types.js";
import { InlineKeyboard } from "grammy";

/**
 * Build a grammY InlineKeyboard from TeleCraft InlineButtonSpec rows,
 * automatically shortening >64-byte callback payloads via RuntimeState.
 */
export function buildInlineKeyboard(
  rows: InlineButtonSpec[][] | undefined,
  state: RuntimeState
): InlineKeyboard | undefined {
  if (!rows || rows.length === 0) return undefined;
  const kb = new InlineKeyboard();

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;
    for (const btn of row) {
      if (btn.type === "url") {
        kb.url(btn.text, btn.url);
      } else if (btn.type === "web_app") {
        kb.webApp(btn.text, btn.url);
      } else if (btn.type === "copy_text") {
        kb.copyText(btn.text, btn.copyText);
      } else {
        const compact = state.registerCallback(btn.callbackData);
        kb.text(btn.text, compact);
      }
    }
    if (r < rows.length - 1) {
      kb.row();
    }
  }
  return kb;
}

export function renderRichText(
  text: string,
  parseMode: "markdown" | "html" | "plain" = "markdown"
): string {
  if (parseMode === "html") return String(text ?? "");
  if (parseMode === "plain") return escapeHtml(String(text ?? ""));
  return markdownToTelegramHtml(String(text ?? ""));
}

export class MessagesUX {
  constructor(
    private readonly client: TeleCraftBot,
    private readonly state: RuntimeState,
    private readonly getDefaultChatId: () => ChatId | undefined
  ) {}

  async send(opts: {
    chatId?: ChatId;
    threadId?: number;
    replyToMessageId?: number;
    text: string;
    parseMode?: "markdown" | "html" | "plain";
    buttons?: InlineButtonSpec[][];
    disableWebPagePreview?: boolean;
    protectContent?: boolean;
    disableNotification?: boolean;
  }): Promise<{ chatId: ChatId; messageIds: number[]; firstMessageId: number }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const html = renderRichText(opts.text, opts.parseMode ?? "markdown");
    const chunks = chunkTelegramHtml(html, 4000);
    const markup: InlineKeyboardMarkup | undefined = buildInlineKeyboard(opts.buttons, this.state);

    const messageIds: number[] = [];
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
      messageIds.push(sent.message_id);
    }

    return {
      chatId,
      messageIds,
      firstMessageId: messageIds[0]
    };
  }

  async edit(opts: {
    chatId?: ChatId;
    messageId: number;
    text: string;
    parseMode?: "markdown" | "html" | "plain";
    buttons?: InlineButtonSpec[][];
    disableWebPagePreview?: boolean;
  }): Promise<{ chatId: ChatId; messageId: number }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const html = renderRichText(opts.text, opts.parseMode ?? "markdown");
    const chunks = chunkTelegramHtml(html, 4000);
    const markup = buildInlineKeyboard(opts.buttons, this.state);

    await this.client.safeEditHtml(chatId, opts.messageId, chunks[0] ?? " ", {
      ...(markup ? { reply_markup: markup } : {}),
      ...(opts.disableWebPagePreview ? { link_preview_options: { is_disabled: true } } : {})
    });

    return { chatId, messageId: opts.messageId };
  }

  async delete(opts: { chatId?: ChatId; messageId: number }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    await this.client.callWithRetry(chatId, () =>
      this.client.api.deleteMessage(chatId, opts.messageId)
    );
    return true;
  }

  async sendChatAction(opts: {
    chatId?: ChatId;
    threadId?: number;
    action?:
      | "typing"
      | "upload_photo"
      | "record_video"
      | "upload_video"
      | "record_voice"
      | "upload_voice"
      | "upload_document"
      | "choose_sticker"
      | "find_location"
      | "record_video_note"
      | "upload_video_note";
  }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    await this.client.callWithRetry(chatId, () =>
      this.client.api.sendChatAction(chatId, opts.action ?? "typing", {
        ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {})
      })
    );
    return true;
  }

  async react(opts: {
    chatId?: ChatId;
    messageId: number;
    emojis?: string[];
    isBig?: boolean;
  }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const reaction: ReactionTypeEmoji[] = (opts.emojis ?? []).map((emoji) => ({
      type: "emoji",
      emoji: emoji as ReactionTypeEmoji["emoji"]
    }));
    await this.client.callWithRetry(chatId, () =>
      this.client.api.setMessageReaction(chatId, opts.messageId, reaction, {
        ...(opts.isBig ? { is_big: true } : {})
      })
    );
    return true;
  }

  async pin(opts: {
    chatId?: ChatId;
    messageId: number;
    disableNotification?: boolean;
  }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    await this.client.callWithRetry(chatId, () =>
      this.client.api.pinChatMessage(chatId, opts.messageId, {
        ...(opts.disableNotification ? { disable_notification: true } : {})
      })
    );
    return true;
  }

  async unpin(opts: { chatId?: ChatId; messageId?: number }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    await this.client.callWithRetry(chatId, () =>
      this.client.api.unpinChatMessage(chatId, opts.messageId)
    );
    return true;
  }

  async setCommands(opts: {
    commands: Array<{ command: string; description: string }>;
    scope?: "default" | "all_private_chats" | "all_group_chats" | "all_chat_administrators";
    chatId?: ChatId;
    languageCode?: string;
  }): Promise<boolean> {
    const commands: BotCommand[] = opts.commands.map((c) => ({
      command: c.command.replace(/^\//, "").toLowerCase(),
      description: c.description
    }));
    let scope: BotCommandScope | undefined;
    if (opts.chatId !== undefined) {
      scope = { type: "chat", chat_id: opts.chatId };
    } else if (opts.scope) {
      scope = { type: opts.scope };
    }

    await this.client.callWithRetry("commands", () =>
      this.client.api.setMyCommands(commands, {
        ...(scope ? { scope } : {}),
        ...(opts.languageCode ? { language_code: opts.languageCode as LanguageCode } : {})
      })
    );
    return true;
  }

  async getChatInfo(chatId?: ChatId): Promise<{
    bot: unknown;
    chat?: unknown;
  }> {
    const bot = await this.client.callWithRetry("me", () => this.client.api.getMe());
    const targetChat = chatId ?? this.getDefaultChatId();
    if (targetChat === undefined) {
      return { bot };
    }
    const chat = await this.client.callWithRetry(targetChat, () =>
      this.client.api.getChat(targetChat)
    );
    return { bot, chat };
  }
}
