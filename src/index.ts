import { TeleCraftBot } from "./client/bot.js";
import { resolveConfig } from "./config.js";
import { createLogger, type Logger } from "./logger.js";
import { MiniAppServer } from "./miniapp/server.js";
import { EventHub } from "./runtime/event-hub.js";
import { RuntimeState } from "./runtime/state.js";
import type { ChatId, TeleCraftConfig } from "./types.js";
import { InteractiveUI } from "./ux/interactive.js";
import { MediaUX } from "./ux/media.js";
import { MessagesUX } from "./ux/messages.js";
import { PollsUX } from "./ux/polls.js";
import { ProgressManager } from "./ux/progress.js";
import { ThinkingManager } from "./ux/thinking.js";
import { TopicsUX } from "./ux/topics.js";

export * from "./types.js";
export { createLogger, type Logger } from "./logger.js";
export { resolveConfig, loadEnv, loadFileConfig, parseDotEnv, requireChatId } from "./config.js";
export {
  PROFILE_SPECS,
  MINIMAL_TOOLS,
  STANDARD_TOOLS,
  FULL_TOOLS,
  resolveProfile,
  getEnabledToolSet,
  getEnabledPromptSet,
  formatProfilesTable
} from "./profiles.js";
export { ChatRateLimiter } from "./client/rate-limit.js";
export { TeleCraftBot } from "./client/bot.js";
export {
  escapeHtml,
  stripHtml,
  displayWidth,
  buildExpandableQuote,
  markdownToTelegramHtml
} from "./format/markdown.js";
export { chunkTelegramHtml, truncateTelegramHtml } from "./format/chunker.js";
export { RuntimeState, type RuntimeStateOptions } from "./runtime/state.js";
export { EventHub } from "./runtime/event-hub.js";
export { MessagesUX, buildInlineKeyboard, renderRichText } from "./ux/messages.js";
export { ThinkingManager, ThinkingSessionHandle, STATUS_PRESETS } from "./ux/thinking.js";
export {
  ProgressManager,
  renderProgressBar,
  renderProgressCardHtml,
  computeAutoPercent
} from "./ux/progress.js";
export { InteractiveUI, renderCardHtml } from "./ux/interactive.js";
export { PollsUX } from "./ux/polls.js";
export { TopicsUX, TOPIC_ICON_COLORS } from "./ux/topics.js";
export { MediaUX, resolveInputSource } from "./ux/media.js";
export { MiniAppServer, verifyTelegramInitData, type VerifiedInitData } from "./miniapp/server.js";
export { renderMiniAppHtml, safeJsonForScript } from "./miniapp/templates.js";
export {
  PROFILES_OVERVIEW_MD,
  UX_DECISION_MATRIX_MD,
  UX_EXAMPLES_MD,
  FORMATTING_GUIDE_MD,
  buildPlaybookForProfile,
  buildFullPlaybook
} from "./playbook/content.js";

/**
 * Main TeleCraft SDK facade giving AI agents full Telegram native UX capabilities.
 */
export class TeleCraft {
  readonly config: TeleCraftConfig;
  readonly logger: Logger;
  readonly client: TeleCraftBot;
  readonly state: RuntimeState;
  readonly events: EventHub;
  readonly messages: MessagesUX;
  readonly thinking: ThinkingManager;
  readonly progress: ProgressManager;
  readonly ui: InteractiveUI;
  readonly polls: PollsUX;
  readonly topics: TopicsUX;
  readonly media: MediaUX;
  readonly miniApp: MiniAppServer;

  private defaultChatId?: ChatId;

  constructor(overrides: Partial<TeleCraftConfig> = {}, cwd?: string) {
    this.config = resolveConfig(overrides, cwd);
    this.defaultChatId = this.config.defaultChatId;
    this.logger = createLogger(this.config.logLevel ?? "info", "telecraft");
    this.client = new TeleCraftBot(this.config, this.logger);
    this.state = new RuntimeState({ stateFile: this.config.stateFile });
    this.events = new EventHub(this.client, this.state, this.logger);

    const getDefaultChat = (): ChatId | undefined => this.defaultChatId;

    this.messages = new MessagesUX(this.client, this.state, getDefaultChat);
    this.thinking = new ThinkingManager(
      this.client,
      this.state,
      this.logger,
      getDefaultChat,
      this.config.streamIntervalMs,
      this.events,
      this.config.maxThinkingHeartbeatMs
    );
    this.progress = new ProgressManager(this.client, this.state, getDefaultChat);
    this.ui = new InteractiveUI(this.client, this.state, this.events, getDefaultChat);
    this.polls = new PollsUX(this.client, getDefaultChat);
    this.topics = new TopicsUX(this.client, getDefaultChat);
    this.media = new MediaUX(this.client, this.state, getDefaultChat);
    this.miniApp = new MiniAppServer(
      this.client,
      this.state,
      this.logger,
      getDefaultChat,
      this.config.miniAppPort,
      this.config.miniAppPublicUrl,
      this.events
    );
  }

  getDefaultChatId(): ChatId | undefined {
    return this.defaultChatId;
  }

  setDefaultChatId(chatId: ChatId): void {
    this.defaultChatId = chatId;
  }

  /**
   * Start bidirectional polling (for callback buttons, reactions, poll answers, and WebApp submissions).
   */
  async start(opts: { polling?: boolean; miniApp?: boolean } = {}): Promise<void> {
    const usePolling = opts.polling ?? this.config.polling ?? true;
    if (usePolling) {
      await this.events.startPolling();
    }
    if (opts.miniApp) {
      await this.miniApp.start();
    }
  }

  async stop(): Promise<void> {
    this.thinking.dispose();
    this.state.dispose();
    await this.events.stopPolling();
    await this.miniApp.stop();
  }
}
