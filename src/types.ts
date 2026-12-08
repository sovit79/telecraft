import type { LogLevel } from "./logger.js";

export type ChatId = string | number;

export type TeleCraftProfile = "minimal" | "standard" | "full";

export interface TeleCraftConfig {
  token: string;
  defaultChatId?: ChatId;
  profile?: TeleCraftProfile;
  enabledTools?: string[];
  polling?: boolean;
  apiRoot?: string;
  streamIntervalMs?: number;
  miniAppPort?: number;
  miniAppPublicUrl?: string;
  /** Optional JSON file path to persist callback short-IDs and progress cards across restarts. */
  stateFile?: string;
  /** Optional global minimum interval (ms) across all chats to stay under Telegram's ~30 req/s cap. */
  globalMinIntervalMs?: number;
  /** Maximum duration (ms) a thinking session typing heartbeat runs before auto-stopping (default 10 min). */
  maxThinkingHeartbeatMs?: number;
  logLevel?: LogLevel;
  /** Optional custom fetch override (useful for offline tests or proxies). */
  fetchFn?: typeof fetch;
}

export interface ChatTarget {
  chatId?: ChatId;
  threadId?: number;
}

export type ThinkingStatus =
  | "thinking"
  | "searching"
  | "coding"
  | "tool"
  | "writing"
  | "custom";

export interface ThinkingStartOptions extends ChatTarget {
  replyToMessageId?: number;
  status?: ThinkingStatus;
  statusLabel?: string;
  initialThought?: string;
  mode?: "auto" | "draft" | "edit";
  /** React to replyToMessageId on start (e.g. "👀"). Set false/empty to skip. */
  react?: string | false;
  /** Send Telegram typing chat action on start. Default true. */
  typingAction?: boolean;
  /** Allow stop button on native sendMessageDraft (Bot API 9.3+). */
  canStop?: boolean;
}

export interface ThinkingUpdateOptions {
  text?: string;
  appendText?: string;
  status?: ThinkingStatus;
  statusLabel?: string;
  thoughtStep?: string;
  progress?: number;
  /** Force immediate send bypassing throttle interval. */
  force?: boolean;
}

export interface ThinkingFinishOptions {
  finalText: string;
  showThinking?: "expandable" | "hidden" | "inline";
  thinkingTitle?: string;
  buttons?: InlineButtonSpec[][];
  /** Reaction to replace the start reaction on replyToMessageId (default "✅", false to skip). */
  reactEmoji?: string | false;
  parseMode?: "markdown" | "html" | "plain";
  disableWebPagePreview?: boolean;
  protectContent?: boolean;
  disableNotification?: boolean;
}

export interface ThinkingSessionState {
  sessionId: string;
  chatId: ChatId;
  threadId?: number;
  replyToMessageId?: number;
  draftId: number;
  mode: "draft" | "edit";
  status: ThinkingStatus;
  statusLabel?: string;
  thoughtSteps: string[];
  text: string;
  progress?: number;
  messageId?: number;
  startedAt: number;
  lastSentAt: number;
  lastRendered: string;
  finished: boolean;
  aborted?: boolean;
  canStop?: boolean;
  startReacted?: boolean;
}

export type ProgressStepStatus = "pending" | "running" | "done" | "failed" | "skipped";

export interface ProgressStep {
  label: string;
  status: ProgressStepStatus;
  detail?: string;
}

export interface ProgressCardOptions extends ChatTarget {
  cardId?: string;
  messageId?: number;
  replyToMessageId?: number;
  title: string;
  subtitle?: string;
  percent?: number;
  steps: ProgressStep[];
  footer?: string;
  buttons?: InlineButtonSpec[][];
}

export interface ProgressCardState {
  cardId: string;
  chatId: ChatId;
  threadId?: number;
  messageId: number;
  title: string;
  updatedAt: number;
}

export type InlineButtonSpec =
  | {
      type?: "callback";
      text: string;
      callbackData: string;
    }
  | {
      type: "url";
      text: string;
      url: string;
    }
  | {
      type: "web_app";
      text: string;
      url: string;
    }
  | {
      type: "copy_text";
      text: string;
      copyText: string;
    };

export interface CardField {
  label: string;
  value: string;
  inline?: boolean;
}

export interface CardOptions extends ChatTarget {
  replyToMessageId?: number;
  badge?: string;
  title: string;
  subtitle?: string;
  body?: string;
  fields?: CardField[];
  details?: string;
  detailsTitle?: string;
  footer?: string;
  buttons?: InlineButtonSpec[][];
  parseMode?: "markdown" | "html" | "plain";
  disableWebPagePreview?: boolean;
  protectContent?: boolean;
  disableNotification?: boolean;
}

export interface ApprovalAction {
  id: string;
  label: string;
}

export interface ApprovalOptions extends ChatTarget {
  replyToMessageId?: number;
  title: string;
  body?: string;
  fields?: CardField[];
  details?: string;
  approveLabel?: string;
  rejectLabel?: string;
  extraActions?: ApprovalAction[];
  /** Optional whitelist of Telegram user IDs permitted to respond in group chats. */
  allowedUserIds?: number[];
  wait?: boolean;
  timeoutMs?: number;
  resolveUpdateMode?: "edit" | "keep";
  protectContent?: boolean;
  disableNotification?: boolean;
}

export interface ApprovalResult {
  messageId: number;
  chatId: ChatId;
  decision: string;
  approved: boolean;
  timedOut: boolean;
  user?: EventUser;
  rawCallbackData?: string;
}

export interface ChoiceOption {
  id: string;
  label: string;
}

export interface ChoiceOptions extends ChatTarget {
  replyToMessageId?: number;
  title: string;
  body?: string;
  options: ChoiceOption[];
  columns?: number;
  /** Optional whitelist of Telegram user IDs permitted to select an option. */
  allowedUserIds?: number[];
  wait?: boolean;
  timeoutMs?: number;
  resolveUpdateMode?: "edit" | "keep";
  protectContent?: boolean;
  disableNotification?: boolean;
}

export interface ChoiceResult {
  messageId: number;
  chatId: ChatId;
  selectedId?: string;
  selectedLabel?: string;
  timedOut: boolean;
  user?: EventUser;
}

export interface PollOptions extends ChatTarget {
  replyToMessageId?: number;
  question: string;
  options: string[];
  isAnonymous?: boolean;
  type?: "regular" | "quiz";
  allowsMultipleAnswers?: boolean;
  correctOptionId?: number;
  explanation?: string;
  openPeriod?: number;
}

export type TopicIconColor =
  | "blue"
  | "yellow"
  | "violet"
  | "green"
  | "rose"
  | "red"
  | number;

export interface TopicOptions {
  chatId?: ChatId;
  name: string;
  iconColor?: TopicIconColor;
  iconCustomEmojiId?: string;
}

export type MediaType = "photo" | "document" | "audio" | "voice" | "video" | "sticker";

export interface MediaOptions extends ChatTarget {
  replyToMessageId?: number;
  type: MediaType;
  /** Local file path, HTTP(S) URL, data:/base64: URI, Buffer, or Telegram file_id */
  source: string | Buffer;
  filename?: string;
  caption?: string;
  parseMode?: "markdown" | "html" | "plain";
  hasSpoiler?: boolean;
  buttons?: InlineButtonSpec[][];
  protectContent?: boolean;
  disableNotification?: boolean;
}

export interface AlbumItem {
  type: "photo" | "video" | "document" | "audio";
  source: string | Buffer;
  filename?: string;
  caption?: string;
  hasSpoiler?: boolean;
}

export interface EventUser {
  id: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  isBot?: boolean;
}

export type CapturedEventType =
  | "message"
  | "edited_message"
  | "callback_query"
  | "reaction"
  | "poll_answer"
  | "web_app_data"
  | "stop_generation";

export interface BaseCapturedEvent {
  eventId: string;
  type: CapturedEventType;
  chatId: ChatId;
  threadId?: number;
  messageId?: number;
  user?: EventUser;
  timestamp: number;
}

export interface MessageCapturedEvent extends BaseCapturedEvent {
  type: "message";
  text: string;
  replyToMessageId?: number;
}

export interface EditedMessageCapturedEvent extends BaseCapturedEvent {
  type: "edited_message";
  text: string;
  editDate?: number;
}

export interface CallbackQueryCapturedEvent extends BaseCapturedEvent {
  type: "callback_query";
  callbackQueryId: string;
  data: string;
}

export interface ReactionCapturedEvent extends BaseCapturedEvent {
  type: "reaction";
  oldReactions: string[];
  newReactions: string[];
}

export interface PollAnswerCapturedEvent extends BaseCapturedEvent {
  type: "poll_answer";
  pollId: string;
  optionIds: number[];
}

export interface WebAppDataCapturedEvent extends BaseCapturedEvent {
  type: "web_app_data";
  data: string;
  parsed?: unknown;
  buttonText?: string;
}

export interface StopGenerationCapturedEvent extends BaseCapturedEvent {
  type: "stop_generation";
  draftId?: number;
}

export type CapturedEvent =
  | MessageCapturedEvent
  | EditedMessageCapturedEvent
  | CallbackQueryCapturedEvent
  | ReactionCapturedEvent
  | PollAnswerCapturedEvent
  | WebAppDataCapturedEvent
  | StopGenerationCapturedEvent;

export interface EventFilter {
  types?: CapturedEventType[];
  chatId?: ChatId;
  threadId?: number;
  messageId?: number;
  callbackPrefix?: string;
  userId?: number;
  pollId?: string;
  sinceTimestamp?: number;
}

export interface MiniAppField {
  name: string;
  label: string;
  type: "text" | "textarea" | "number" | "select" | "checkbox" | "date";
  required?: boolean;
  placeholder?: string;
  defaultValue?: string | number | boolean;
  options?: Array<{ label: string; value: string }>;
}

export type MiniAppSpec =
  | {
      kind: "artifact";
      title: string;
      subtitle?: string;
      format: "markdown" | "code" | "json" | "html";
      content: string;
      language?: string;
    }
  | {
      kind: "form";
      title: string;
      subtitle?: string;
      submitLabel?: string;
      fields: MiniAppField[];
    }
  | {
      kind: "approval_diff";
      title: string;
      subtitle?: string;
      summary?: string;
      filePath?: string;
      diff: string;
      metadata?: Record<string, string>;
    }
  | {
      kind: "dashboard";
      title: string;
      subtitle?: string;
      metrics: Array<{
        label: string;
        value: string;
        delta?: string;
        tone?: "neutral" | "ok" | "warn" | "danger";
      }>;
      rows?: Array<{
        label: string;
        value: string;
        status?: string;
      }>;
      actions?: Array<{
        id: string;
        label: string;
        style?: "primary" | "secondary" | "ok" | "danger";
      }>;
    };
