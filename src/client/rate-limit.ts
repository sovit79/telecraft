import type { Logger } from "../logger.js";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface RateLimitOptions {
  minIntervalMs?: number;
  /** Optional global minimum interval across all chats (ms) to respect Telegram's ~30 req/s cap. */
  globalMinIntervalMs?: number;
  maxRetries?: number;
  /** Base delay (ms) for exponential backoff on transient 5xx/network errors. */
  transientRetryBaseMs?: number;
  /** Maximum tracked chat timestamps before stale keys are pruned (default 1000). */
  maxTrackedChats?: number;
  logger?: Logger;
}

function extractRetryAfterSec(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const anyErr = err as Record<string, unknown>;
  const errorCode =
    anyErr.error_code ?? anyErr.statusCode ?? (anyErr.payload as Record<string, unknown> | undefined)?.error_code;
  if (errorCode !== 429) return null;

  const params =
    (anyErr.parameters as Record<string, unknown> | undefined) ??
    ((anyErr.payload as Record<string, unknown> | undefined)?.parameters as Record<string, unknown> | undefined);
  const retryAfter = params?.retry_after ?? anyErr.retryAfter;
  if (typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter > 0) {
    return retryAfter;
  }
  return 1;
}

function isTransientNetworkOrServerError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as Record<string, unknown>;
  const code = Number(
    anyErr.error_code ?? anyErr.statusCode ?? (anyErr.payload as Record<string, unknown> | undefined)?.error_code
  );
  if (Number.isFinite(code) && code >= 500 && code < 600) {
    return true;
  }
  const sysCode = String(anyErr.code ?? (anyErr.cause as Record<string, unknown> | undefined)?.code ?? "");
  if (/^(ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET)$/i.test(sysCode)) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /fetch failed|network error|socket hang up|bad gateway|service unavailable|gateway timeout/i.test(msg);
}

/**
 * Per-chat serialized queue with optional global cross-chat pacing,
 * automatic HTTP 429 retry_after handling, transient 5xx/network backoff, and bounded memory.
 */
export class ChatRateLimiter {
  private readonly minIntervalMs: number;
  private readonly globalMinIntervalMs: number;
  private readonly maxRetries: number;
  private readonly transientRetryBaseMs: number;
  private readonly maxTrackedChats: number;
  private readonly logger?: Logger;
  private readonly tails = new Map<string, Promise<void>>();
  private readonly lastRunAt = new Map<string, number>();
  private globalTail: Promise<void> = Promise.resolve();
  private lastGlobalRunAt = 0;

  constructor(options: RateLimitOptions = {}) {
    this.minIntervalMs = options.minIntervalMs ?? 55;
    this.globalMinIntervalMs = options.globalMinIntervalMs ?? 0;
    this.maxRetries = options.maxRetries ?? 2;
    this.transientRetryBaseMs = options.transientRetryBaseMs ?? 300;
    this.maxTrackedChats = options.maxTrackedChats ?? 1000;
    this.logger = options.logger;
  }

  private async awaitGlobalSlot(): Promise<void> {
    if (this.globalMinIntervalMs <= 0) return;

    const prev = this.globalTail;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.globalTail = prev.then(() => gate, () => gate);

    await prev;
    try {
      const elapsed = Date.now() - this.lastGlobalRunAt;
      if (elapsed < this.globalMinIntervalMs) {
        await sleep(this.globalMinIntervalMs - elapsed);
      }
      this.lastGlobalRunAt = Date.now();
    } finally {
      release();
    }
  }

  private pruneLastRunAt(): void {
    if (this.lastRunAt.size <= this.maxTrackedChats) return;
    const cutoff = Date.now() - 10 * 60_000;
    for (const [k, ts] of this.lastRunAt) {
      if (ts < cutoff && !this.tails.has(k)) {
        this.lastRunAt.delete(k);
      }
      if (this.lastRunAt.size <= Math.floor(this.maxTrackedChats * 0.8)) {
        break;
      }
    }
    // If still over cap, evict oldest idle keys
    while (this.lastRunAt.size > this.maxTrackedChats) {
      const firstKey = this.lastRunAt.keys().next().value;
      if (!firstKey || this.tails.has(firstKey)) break;
      this.lastRunAt.delete(firstKey);
    }
  }

  getTrackedChatCount(): number {
    return this.lastRunAt.size;
  }

  async schedule<T>(chatKey: string, fn: () => Promise<T>, minIntervalOverride?: number): Promise<T> {
    const key = String(chatKey || "global");
    const spacing = minIntervalOverride ?? this.minIntervalMs;

    const prev = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const nextTail = prev.then(() => gate, () => gate);
    this.tails.set(key, nextTail);

    await prev;
    try {
      const last = this.lastRunAt.get(key) ?? 0;
      const elapsed = Date.now() - last;
      if (spacing > 0 && elapsed < spacing) {
        await sleep(spacing - elapsed);
      }

      let attempt = 0;
      while (true) {
        try {
          await this.awaitGlobalSlot();
          this.lastRunAt.set(key, Date.now());
          this.pruneLastRunAt();
          return await fn();
        } catch (err) {
          const retrySec = extractRetryAfterSec(err);
          if (retrySec !== null && attempt < this.maxRetries) {
            attempt++;
            const waitMs = Math.min(retrySec * 1000 + 150, 20000);
            this.logger?.warn(`Telegram 429 rate-limit on chat ${key}; retrying in ${waitMs}ms`, {
              attempt,
              retrySec
            });
            await sleep(waitMs);
            continue;
          }
          if (isTransientNetworkOrServerError(err) && attempt < this.maxRetries) {
            attempt++;
            const waitMs = Math.min(this.transientRetryBaseMs * 2 ** (attempt - 1), 10000);
            this.logger?.warn(`Transient Telegram API error on chat ${key}; retrying in ${waitMs}ms`, {
              attempt,
              err: err instanceof Error ? err.message : String(err)
            });
            await sleep(waitMs);
            continue;
          }
          throw err;
        }
      }
    } finally {
      release();
      if (this.tails.get(key) === nextTail) {
        this.tails.delete(key);
      }
    }
  }
}
