import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import type { ChatId, TopicIconColor, TopicOptions } from "../types.js";

/** Official Telegram forum topic RGB icon colors. */
export const TOPIC_ICON_COLORS = {
  blue: 0x6fb9f0,
  yellow: 0xffd67e,
  violet: 0xcb86db,
  green: 0x8eee98,
  rose: 0xff93b2,
  red: 0xfb6f5f
} as const;

type OfficialIconColor = (typeof TOPIC_ICON_COLORS)[keyof typeof TOPIC_ICON_COLORS];

function resolveTopicColor(color?: TopicIconColor): OfficialIconColor | undefined {
  if (color === undefined) return undefined;
  if (typeof color === "number") return color as OfficialIconColor;
  return TOPIC_ICON_COLORS[color];
}

export class TopicsUX {
  constructor(
    private readonly client: TeleCraftBot,
    private readonly getDefaultChatId: () => ChatId | undefined
  ) {}

  async create(opts: TopicOptions): Promise<{
    chatId: ChatId;
    threadId: number;
    name: string;
    iconColor: number;
  }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const iconColor = resolveTopicColor(opts.iconColor);

    const topic = await this.client.callWithRetry(chatId, () =>
      this.client.api.createForumTopic(chatId, opts.name, {
        ...(iconColor !== undefined ? { icon_color: iconColor } : {}),
        ...(opts.iconCustomEmojiId ? { icon_custom_emoji_id: opts.iconCustomEmojiId } : {})
      })
    );

    return {
      chatId,
      threadId: topic.message_thread_id,
      name: topic.name,
      iconColor: topic.icon_color
    };
  }

  async edit(opts: {
    chatId?: ChatId;
    threadId: number;
    name?: string;
    iconCustomEmojiId?: string;
  }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    await this.client.callWithRetry(chatId, () =>
      this.client.api.editForumTopic(chatId, opts.threadId, {
        ...(opts.name !== undefined ? { name: opts.name } : {}),
        ...(opts.iconCustomEmojiId !== undefined
          ? { icon_custom_emoji_id: opts.iconCustomEmojiId }
          : {})
      })
    );
    return true;
  }

  async close(opts: { chatId?: ChatId; threadId: number }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    await this.client.callWithRetry(chatId, () =>
      this.client.api.closeForumTopic(chatId, opts.threadId)
    );
    return true;
  }

  async reopen(opts: { chatId?: ChatId; threadId: number }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    await this.client.callWithRetry(chatId, () =>
      this.client.api.reopenForumTopic(chatId, opts.threadId)
    );
    return true;
  }

  async delete(opts: { chatId?: ChatId; threadId: number }): Promise<boolean> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    await this.client.callWithRetry(chatId, () =>
      this.client.api.deleteForumTopic(chatId, opts.threadId)
    );
    return true;
  }
}
