import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import type { Logger } from "../logger.js";
import type { RuntimeState } from "../runtime/state.js";
import type { ChatId, MiniAppSpec } from "../types.js";
import { buildInlineKeyboard, renderRichText } from "../ux/messages.js";
import { renderMiniAppHtml } from "./templates.js";

interface StoredApp {
  appId: string;
  spec: MiniAppSpec;
  html: string;
  createdAt: number;
}

/**
 * Lightweight zero-dependency HTTP server hosting generated Telegram Mini App pages (/app/:id).
 */
export class MiniAppServer {
  private server: http.Server | null = null;
  private boundPort: number | null = null;
  private readonly apps = new Map<string, StoredApp>();

  constructor(
    private readonly client: TeleCraftBot,
    private readonly state: RuntimeState,
    private readonly logger: Logger,
    private readonly getDefaultChatId: () => ChatId | undefined,
    private readonly port = 4820,
    private readonly publicBaseUrl?: string
  ) {}

  async start(): Promise<{ port: number; baseUrl: string }> {
    if (this.server && this.boundPort !== null) {
      return {
        port: this.boundPort,
        baseUrl: this.getBaseUrl()
      };
    }

    this.server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      if (reqUrl.pathname === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, apps: this.apps.size }));
        return;
      }

      const match = reqUrl.pathname.match(/^\/app\/([a-zA-Z0-9_-]+)$/);
      if (match) {
        const app = this.apps.get(match[1]);
        if (!app) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Mini App session not found or expired.");
          return;
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(app.html);
        return;
      }

      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(this.port, "127.0.0.1", () => {
        this.server!.removeListener("error", reject);
        resolve();
      });
    });

    const addr = this.server.address() as AddressInfo | null;
    this.boundPort = addr?.port ?? this.port;
    this.logger.info(`MiniAppServer listening on http://127.0.0.1:${this.boundPort}`);
    return {
      port: this.boundPort,
      baseUrl: this.getBaseUrl()
    };
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    this.boundPort = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  getBaseUrl(): string {
    if (this.publicBaseUrl) {
      return this.publicBaseUrl.replace(/\/+$/, "");
    }
    const p = this.boundPort ?? this.port;
    return `http://127.0.0.1:${p}`;
  }

  createApp(spec: MiniAppSpec): {
    appId: string;
    localUrl: string;
    publicUrl: string;
    isHttps: boolean;
  } {
    const appId = crypto.randomUUID().slice(0, 10);
    const html = renderMiniAppHtml(spec, appId);

    // Keep bounded memory (max 200 generated Mini Apps)
    if (this.apps.size >= 200) {
      const oldest = this.apps.keys().next().value;
      if (oldest) this.apps.delete(oldest);
    }
    this.apps.set(appId, {
      appId,
      spec,
      html,
      createdAt: Date.now()
    });

    const port = this.boundPort ?? this.port;
    const localUrl = `http://127.0.0.1:${port}/app/${appId}`;
    const publicUrl = `${this.getBaseUrl()}/app/${appId}`;
    return {
      appId,
      localUrl,
      publicUrl,
      isHttps: publicUrl.startsWith("https://")
    };
  }

  async launch(opts: {
    chatId?: ChatId;
    threadId?: number;
    replyToMessageId?: number;
    messageText?: string;
    buttonText?: string;
    spec: MiniAppSpec;
    attachToMenu?: boolean;
  }): Promise<{
    appId: string;
    localUrl: string;
    publicUrl: string;
    isHttps: boolean;
    messageId: number;
    chatId: ChatId;
    warning?: string;
  }> {
    await this.start();
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const created = this.createApp(opts.spec);

    const textHtml = renderRichText(
      opts.messageText ?? `📱 **${opts.spec.title}**\nTap below to open the interactive Mini App.`,
      "markdown"
    );
    const buttonText = opts.buttonText ?? "🚀 Open Mini App";

    let warning: string | undefined;
    let markup = buildInlineKeyboard(
      [[{ type: "web_app", text: buttonText, url: created.publicUrl }]],
      this.state
    );

    if (!created.isHttps) {
      warning =
        "TELECRAFT_MINIAPP_PUBLIC_URL is not HTTPS. Telegram requires an HTTPS URL for web_app buttons; falling back to URL button if Telegram rejects HTTP.";
    }

    let sent;
    try {
      sent = await this.client.safeSendHtml(chatId, textHtml, {
        ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
        ...(opts.replyToMessageId !== undefined ? { reply_to_message_id: opts.replyToMessageId } : {}),
        ...(markup ? { reply_markup: markup } : {})
      });
    } catch (err) {
      // If Telegram rejects non-HTTPS web_app URL, resend without broken button + include local URL note
      if (!created.isHttps) {
        this.logger.warn("Telegram rejected non-HTTPS web_app button; sending fallback message with local URL", {
          err: err instanceof Error ? err.message : String(err)
        });
        markup = undefined;
        sent = await this.client.safeSendHtml(
          chatId,
          `${textHtml}\n\n🔗 <code>${created.localUrl}</code>\n<i>(Configure TELECRAFT_MINIAPP_PUBLIC_URL with an HTTPS tunnel to enable the native Mini App button.)</i>`,
          {
            ...(opts.threadId !== undefined ? { message_thread_id: opts.threadId } : {}),
            ...(opts.replyToMessageId !== undefined
              ? { reply_to_message_id: opts.replyToMessageId }
              : {})
          }
        );
      } else {
        throw err;
      }
    }

    if (opts.attachToMenu && created.isHttps) {
      try {
        await this.client.callWithRetry(chatId, () =>
          this.client.api.setChatMenuButton({
            chat_id: typeof chatId === "number" ? chatId : Number(chatId),
            menu_button: {
              type: "web_app",
              text: buttonText.slice(0, 32),
              web_app: { url: created.publicUrl }
            }
          })
        );
      } catch (err) {
        this.logger.debug("setChatMenuButton skipped (non-fatal)", {
          err: err instanceof Error ? err.message : String(err)
        });
      }
    }

    return {
      ...created,
      chatId,
      messageId: sent.message_id,
      ...(warning ? { warning } : {})
    };
  }
}
