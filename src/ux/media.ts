import fs from "node:fs";
import type { Api } from "grammy";
import { InputFile } from "grammy";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import { truncateTelegramHtml } from "../format/chunker.js";
import { stripHtml } from "../format/markdown.js";
import type { RuntimeState } from "../runtime/state.js";
import type { AlbumItem, ChatId, MediaOptions } from "../types.js";
import { buildInlineKeyboard, renderRichText } from "./messages.js";

function looksLikeLocalFilePath(s: string): boolean {
  return (
    s.startsWith("./") ||
    s.startsWith("../") ||
    s.startsWith("/") ||
    s.startsWith(".\\") ||
    s.startsWith("..\\") ||
    /^[a-zA-Z]:[\\/]/.test(s) ||
    s.includes("/") ||
    s.includes("\\")
  );
}

function defaultFilenameForMime(mime?: string): string {
  if (!mime) return "attachment.bin";
  const extMap: Record<string, string> = {
    "image/png": "image.png",
    "image/jpeg": "image.jpg",
    "image/webp": "image.webp",
    "image/gif": "image.gif",
    "application/pdf": "document.pdf",
    "application/json": "data.json",
    "text/plain": "notes.txt",
    "text/csv": "data.csv",
    "audio/mpeg": "audio.mp3",
    "audio/ogg": "voice.ogg",
    "video/mp4": "video.mp4"
  };
  return extMap[mime.toLowerCase()] ?? "attachment.bin";
}

function isEntityParseError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /can't parse entities|parse_mode|tag\s+"?[a-z0-9-]+"?\s+is\s+not\s+closed|unexpected end tag/i.test(
    msg
  );
}

export function resolveInputSource(source: string | Buffer, filename?: string): string | InputFile {
  if (Buffer.isBuffer(source)) {
    return new InputFile(source, filename ?? "attachment.bin");
  }
  const s = String(source ?? "").trim();
  if (!s) {
    throw new Error("Media source is required (file path, URL, data:/base64:, Buffer, or Telegram file_id).");
  }

  // Support data:<mime>;base64,<payload>
  const dataUri = s.match(/^data:([^;,]+)?;base64,([\s\S]+)$/i);
  if (dataUri) {
    const buf = Buffer.from(dataUri[2], "base64");
    return new InputFile(buf, filename ?? defaultFilenameForMime(dataUri[1]));
  }

  // Support base64:<payload>
  if (/^base64:/i.test(s)) {
    const buf = Buffer.from(s.slice("base64:".length).trim(), "base64");
    return new InputFile(buf, filename ?? "attachment.bin");
  }

  if (/^https?:\/\//i.test(s) || /^attach:\/\//i.test(s)) {
    return s;
  }

  if (fs.existsSync(s)) {
    return new InputFile(s, filename);
  }

  if (looksLikeLocalFilePath(s)) {
    throw new Error(`Media file not found: ${s}`);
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
      ? truncateTelegramHtml(renderRichText(opts.caption, opts.parseMode ?? "markdown"), 1020)
      : undefined;
    const markup = buildInlineKeyboard(opts.buttons, this.state);

    const common = {
      ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
      ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {}),
      ...(opts.protectContent ? { protect_content: true } : {}),
      ...(opts.disableNotification ? { disable_notification: true } : {}),
      ...(markup ? { reply_markup: markup } : {})
    };

    const dispatch = async (caption?: string, useHtml = true) => {
      const withCaption = {
        ...common,
        ...(caption ? { caption, ...(useHtml ? { parse_mode: "HTML" as const } : {}) } : {})
      };

      return this.client.callWithRetry(chatId, async () => {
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
    };

    let msg;
    try {
      msg = await dispatch(captionHtml, true);
    } catch (err) {
      if (captionHtml && isEntityParseError(err)) {
        const plainCaption = stripHtml(captionHtml).slice(0, 1020);
        msg = await dispatch(plainCaption, false);
      } else {
        throw err;
      }
    }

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
    protectContent?: boolean;
    disableNotification?: boolean;
  }): Promise<{ chatId: ChatId; messageIds: number[] }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    if (!opts.items || opts.items.length < 2 || opts.items.length > 10) {
      throw new Error("Telegram media albums require between 2 and 10 items.");
    }

    const media = opts.items.map((item) => {
      const mediaRef = resolveInputSource(item.source, item.filename);
      const captionHtml = item.caption
        ? truncateTelegramHtml(renderRichText(item.caption, opts.parseMode ?? "markdown"), 1020)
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
        ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {}),
        ...(opts.protectContent ? { protect_content: true } : {}),
        ...(opts.disableNotification ? { disable_notification: true } : {})
      })
    );

    return {
      chatId,
      messageIds: sent.map((m) => m.message_id)
    };
  }
}
