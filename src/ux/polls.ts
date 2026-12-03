import type { Api } from "grammy";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import { markdownToTelegramHtml } from "../format/markdown.js";
import type { ChatId, PollOptions } from "../types.js";

export interface PollOptionResult {
  text: string;
  voterCount: number;
  percent: number;
}

export class PollsUX {
  constructor(
    private readonly client: TeleCraftBot,
    private readonly getDefaultChatId: () => ChatId | undefined
  ) {}

  async send(opts: PollOptions): Promise<{
    chatId: ChatId;
    messageId: number;
    pollId: string;
  }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    if (!opts.options || opts.options.length < 2 || opts.options.length > 10) {
      throw new Error("Telegram polls require between 2 and 10 options.");
    }

    const pollOptions: Parameters<Api["sendPoll"]>[2] = opts.options.map((text) => ({ text }));
    const isQuiz = opts.type === "quiz";
    if (isQuiz && (opts.correctOptionId === undefined || opts.correctOptionId < 0 || opts.correctOptionId >= opts.options.length)) {
      throw new Error("Quiz polls require a valid 0-based correctOptionId.");
    }

    const explanationHtml = opts.explanation ? markdownToTelegramHtml(opts.explanation) : undefined;

    const sent = await this.client.callWithRetry(chatId, () =>
      this.client.api.sendPoll(chatId, opts.question, pollOptions, {
        ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
        ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {}),
        ...(opts.isAnonymous !== undefined ? { is_anonymous: opts.isAnonymous } : {}),
        ...(opts.type ? { type: opts.type } : {}),
        ...(opts.allowsMultipleAnswers !== undefined && !isQuiz
          ? { allows_multiple_answers: opts.allowsMultipleAnswers }
          : {}),
        ...(isQuiz ? { correct_option_id: opts.correctOptionId } : {}),
        ...(explanationHtml ? { explanation: explanationHtml, explanation_parse_mode: "HTML" } : {}),
        ...(opts.openPeriod !== undefined ? { open_period: opts.openPeriod } : {})
      })
    );

    return {
      chatId,
      messageId: sent.message_id,
      pollId: sent.poll.id
    };
  }

  async stop(opts: { chatId?: ChatId; messageId: number }): Promise<{
    pollId: string;
    question: string;
    totalVoterCount: number;
    options: PollOptionResult[];
  }> {
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const poll = await this.client.callWithRetry(chatId, () =>
      this.client.api.stopPoll(chatId, opts.messageId)
    );

    const total = poll.total_voter_count || 0;
    const options: PollOptionResult[] = poll.options.map((opt) => ({
      text: opt.text,
      voterCount: opt.voter_count,
      percent: total > 0 ? Math.round((opt.voter_count / total) * 100) : 0
    }));

    return {
      pollId: poll.id,
      question: poll.question,
      totalVoterCount: total,
      options
    };
  }
}
