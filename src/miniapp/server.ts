import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { TeleCraftBot } from "../client/bot.js";
import { requireChatId } from "../config.js";
import type { Logger } from "../logger.js";
import type { EventHub } from "../runtime/event-hub.js";
import type { RuntimeState } from "../runtime/state.js";
import type { ChatId, EventUser, MiniAppSpec } from "../types.js";
import { buildInlineKeyboard, renderRichText } from "../ux/messages.js";
import { renderMiniAppHtml } from "./templates.js";

const MAX_SUBMIT_BODY_BYTES = 64 * 1024;
const DEFAULT_APP_TTL_MS = 24 * 60 * 60 * 1000;

export interface VerifiedInitData {
  valid: boolean;
  user?: EventUser;
  authDate?: number;
  reason?: string;
}

/**
 * Verify Telegram Mini App `window.Telegram.WebApp.initData` using Telegram's official
 * HMAC-SHA256 ("WebAppData") algorithm.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSec = 86_400
): VerifiedInitData {
  if (!initData || !botToken) {
    return { valid: false, reason: "Missing initData or bot token" };
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
    return { valid: false, reason: "Missing or malformed hash" };
  }

  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expectedHex = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const providedBuf = Buffer.from(hash.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { valid: false, reason: "Invalid HMAC signature" };
  }

  const authDateRaw = params.get("auth_date");
  const authDate = authDateRaw ? Number(authDateRaw) : undefined;
  if (authDate && Number.isFinite(authDate) && maxAgeSec > 0) {
    const ageSec = Math.floor(Date.now() / 1000) - authDate;
    if (ageSec > maxAgeSec) {
      return { valid: false, reason: "initData expired", authDate };
    }
  }

  let user: EventUser | undefined;
  const userRaw = params.get("user");
  if (userRaw) {
    try {
      const parsed = JSON.parse(userRaw) as {
        id?: number;
        username?: string;
        first_name?: string;
        last_name?: string;
        is_bot?: boolean;
      };
      if (typeof parsed.id === "number") {
        user = {
          id: parsed.id,
          username: parsed.username,
          firstName: parsed.first_name,
          lastName: parsed.last_name,
          isBot: parsed.is_bot
        };
      }
    } catch {
      // ignore malformed optional user json
    }
  }

  return { valid: true, user, authDate };
}

interface StoredApp {
  appId: string;
  submitToken: string;
  spec: MiniAppSpec;
  html: string;
  chatId?: ChatId;
  threadId?: number;
  messageId?: number;
  createdAt: number;
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'unsafe-inline' https://telegram.org; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data: https:; frame-ancestors https://web.telegram.org https://*.telegram.org;"
};

function readJsonBody(req: http.IncomingMessage, maxBytes = MAX_SUBMIT_BODY_BYTES): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * Lightweight zero-dependency HTTP server hosting generated Telegram Mini App pages (/app/:id)
 * and authenticated submission callbacks (/api/submit/:id) that bridge inline web_app buttons
 * directly into EventHub.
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
    private readonly publicBaseUrl?: string,
    private readonly events?: EventHub,
    private readonly appTtlMs = DEFAULT_APP_TTL_MS
  ) {}

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id, app] of this.apps) {
      if (now - app.createdAt > this.appTtlMs) {
        this.apps.delete(id);
      }
    }
  }

  async start(): Promise<{ port: number; baseUrl: string }> {
    if (this.server && this.boundPort !== null) {
      return {
        port: this.boundPort,
        baseUrl: this.getBaseUrl()
      };
    }

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res).catch((err) => {
        this.logger.warn("MiniAppServer request error", {
          err: err instanceof Error ? err.message : String(err)
        });
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Internal server error" }));
        }
      });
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

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    this.pruneExpired();
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");

    if (reqUrl.pathname === "/health" && req.method === "GET") {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      });
      res.end(JSON.stringify({ ok: true, apps: this.apps.size }));
      return;
    }

    const appMatch = reqUrl.pathname.match(/^\/app\/([a-zA-Z0-9_-]+)$/);
    if (appMatch && req.method === "GET") {
      const app = this.apps.get(appMatch[1]);
      if (!app) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        res.end("Mini App session not found or expired.");
        return;
      }
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        ...SECURITY_HEADERS
      });
      res.end(app.html);
      return;
    }

    const submitMatch = reqUrl.pathname.match(/^\/api\/submit\/([a-zA-Z0-9_-]+)$/);
    if (submitMatch && req.method === "POST") {
      const app = this.apps.get(submitMatch[1]);
      if (!app) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Mini App session not found or expired." }));
        return;
      }

      let body: Record<string, unknown>;
      try {
        body = (await readJsonBody(req)) as Record<string, unknown>;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Bad request";
        const status = msg === "Payload too large" ? 413 : 400;
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: msg }));
        return;
      }

      const providedToken = typeof body.token === "string" ? body.token : "";
      const tokenBuf = Buffer.from(providedToken, "utf8");
      const expectedBuf = Buffer.from(app.submitToken, "utf8");
      if (tokenBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(tokenBuf, expectedBuf)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Invalid submit token" }));
        return;
      }

      let verifiedUser: EventUser | undefined;
      const initData = typeof body.initData === "string" ? body.initData : "";
      if (initData) {
        const check = verifyTelegramInitData(initData, this.client.config.token);
        if (!check.valid) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: `Invalid Telegram initData: ${check.reason}` }));
          return;
        }
        verifiedUser = check.user;
      }

      const payload = body.payload ?? {};
      const dataStr = JSON.stringify(payload);
      if (this.events) {
        this.events.injectEvent({
          type: "web_app_data",
          chatId: app.chatId ?? verifiedUser?.id ?? this.getDefaultChatId() ?? 0,
          threadId: app.threadId,
          messageId: app.messageId,
          data: dataStr,
          parsed: payload,
          buttonText: app.spec.title,
          user: verifiedUser
        });
      }

      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ ok: true, appId: app.appId }));
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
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

  createApp(
    spec: MiniAppSpec,
    context: { chatId?: ChatId; threadId?: number; messageId?: number } = {}
  ): {
    appId: string;
    submitToken: string;
    localUrl: string;
    publicUrl: string;
    submitUrl: string;
    isHttps: boolean;
  } {
    this.pruneExpired();
    const appId = crypto.randomUUID().slice(0, 10);
    const submitToken = crypto.randomBytes(16).toString("base64url");
    const html = renderMiniAppHtml(spec, appId, submitToken);

    // Keep bounded memory (max 200 generated Mini Apps)
    if (this.apps.size >= 200) {
      const oldest = this.apps.keys().next().value;
      if (oldest) this.apps.delete(oldest);
    }
    this.apps.set(appId, {
      appId,
      submitToken,
      spec,
      html,
      chatId: context.chatId,
      threadId: context.threadId,
      messageId: context.messageId,
      createdAt: Date.now()
    });

    const port = this.boundPort ?? this.port;
    const localUrl = `http://127.0.0.1:${port}/app/${appId}`;
    const publicUrl = `${this.getBaseUrl()}/app/${appId}`;
    const submitUrl = `http://127.0.0.1:${port}/api/submit/${appId}`;
    return {
      appId,
      submitToken,
      localUrl,
      publicUrl,
      submitUrl,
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
    /** Wait for the user to submit the Mini App form/diff/dashboard back via /api/submit or web_app_data. */
    wait?: boolean;
    timeoutMs?: number;
  }): Promise<{
    appId: string;
    localUrl: string;
    publicUrl: string;
    submitUrl: string;
    isHttps: boolean;
    messageId: number;
    chatId: ChatId;
    warning?: string;
    submission?: unknown;
    submittedBy?: EventUser;
    timedOut?: boolean;
  }> {
    await this.start();
    const chatId = requireChatId(opts.chatId, this.getDefaultChatId());
    const created = this.createApp(opts.spec, { chatId, threadId: opts.threadId });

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

    const stored = this.apps.get(created.appId);
    if (stored) {
      stored.messageId = sent.message_id;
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

    let submission: unknown;
    let submittedBy: EventUser | undefined;
    let timedOut: boolean | undefined;

    if (opts.wait && this.events) {
      const deadline = Date.now() + (opts.timeoutMs ?? 120_000);
      while (true) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          timedOut = true;
          break;
        }
        const ev = await this.events.waitForEvent(
          {
            types: ["web_app_data"],
            chatId
          },
          remaining
        );
        if (ev.timedOut || !ev.event || ev.event.type !== "web_app_data") {
          timedOut = true;
          break;
        }
        const parsed = ev.event.parsed as { appId?: string } | undefined;
        if (parsed && parsed.appId && parsed.appId !== created.appId) {
          continue;
        }
        submission = ev.event.parsed ?? ev.event.data;
        submittedBy = ev.event.user;
        timedOut = false;
        break;
      }
    }

    return {
      appId: created.appId,
      localUrl: created.localUrl,
      publicUrl: created.publicUrl,
      submitUrl: created.submitUrl,
      isHttps: created.isHttps,
      chatId,
      messageId: sent.message_id,
      ...(warning ? { warning } : {}),
      ...(opts.wait ? { submission, submittedBy, timedOut: Boolean(timedOut) } : {})
    };
  }
}
