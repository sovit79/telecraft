import fs from "node:fs";
import type { Api } from "grammy";
import { InputFile } from "grammy";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import type { RuntimeState } from "../runtime/state.js";
import type { AlbumItem, ChatId, MediaOptions } from "../types.js";
import { buildInlineKeyboard, renderRichText } from "./messages.js";

function resolveInputSource(source: string, filename?: string): string | InputFile {
  const s = String(source ?? "").trim();
  if (/^https?:\/\//i.test(s) || /^attach:\/\//i.test(s)) {
    return s;
  }
  if (fs.existsSync(s)) {
    return new InputFile(s, filename);
  }
  // Assume Telegram file_id
  return s;
}

export class MediaUX {
  constructor(
    private readonly client: TeleCraftBot,
    private readonly state: RuntimeState,
    private readonly getDefaultChatId: () => ChatId | undefined
  ) {}

  async send(opts: MediaOptions): Promise<{ chatId: ChatId; messageId: number }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const mediaSource = resolveInputSource(opts.source, opts.filename);
    const captionHtml = opts.caption
      ? renderRichText(opts.caption, opts.parseMode ?? "markdown")
      : undefined;
    const markup = buildInlineKeyboard(opts.buttons, this.state);

    const common = {
      ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
      ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {}),
      ...(markup ? { reply_markup: markup } : {})
    };

    const withCaption = {
      ...common,
      ...(captionHtml ? { caption: captionHtml.slice(0, 1020), parse_mode: "HTML" as const } : {})
    };

    const msg = await this.client.callWithRetry(chatId, async () => {
      switch (opts.type) {
        case "photo":
          return this.client.api.sendPhoto(chatId, mediaSource, {
            ...withCaption,
            ...(opts.hasSpoiler ? { has_spoiler: true } : {})
          });
        case "document":
          return this.client.api.sendDocument(chatId, mediaSource, withCaption);
        case "audio":
          return this.client.api.sendAudio(chatId, mediaSource, withCaption);
        case "voice":
          return this.client.api.sendVoice(chatId, mediaSource, withCaption);
        case "video":
          return this.client.api.sendVideo(chatId, mediaSource, {
            ...withCaption,
            ...(opts.hasSpoiler ? { has_spoiler: true } : {})
          });
        case "sticker":
          return this.client.api.sendSticker(chatId, mediaSource, common);
      }
    });

    return {
      chatId,
      messageId: msg.message_id
    };
  }

  async sendAlbum(opts: {
    chatId?: ChatId;
    threadId?: number;
    replyToMessageId?: number;
    items: AlbumItem[];
    parseMode?: "markdown" | "html" | "plain";
  }): Promise<{ chatId: ChatId; messageIds: number[] }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    if (!opts.items || opts.items.length < 2 || opts.items.length > 10) {
      throw new Error("Telegram media albums require between 2 and 10 items.");
    }

    const media = opts.items.map((item) => {
      const mediaRef = resolveInputSource(item.source);
      const captionHtml = item.caption
        ? renderRichText(item.caption, opts.parseMode ?? "markdown").slice(0, 1020)
        : undefined;
      const base = {
        media: mediaRef,
        ...(captionHtml ? { caption: captionHtml, parse_mode: "HTML" as const } : {})
      };

      switch (item.type) {
        case "photo":
          return {
            type: "photo" as const,
            ...base,
            ...(item.hasSpoiler ? { has_spoiler: true } : {})
          };
        case "video":
          return {
            type: "video" as const,
            ...base,
            ...(item.hasSpoiler ? { has_spoiler: true } : {})
          };
        case "document":
          return {
            type: "document" as const,
            ...base
          };
        case "audio":
          return {
            type: "audio" as const,
            ...base
          };
      }
    }) as Parameters<Api["sendMediaGroup"]>[1];

    const sent = await this.client.callWithRetry(chatId, () =>
      this.client.api.sendMediaGroup(chatId, media, {
        ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
        ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {})
      })
    );

    return {
      chatId,
      messageIds: sent.map((m) => m.message_id)
    };
  }
}
