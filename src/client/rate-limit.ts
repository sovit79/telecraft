import type { Logger } from "../logger.js";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface RateLimitOptions {
  minIntervalMs?: number;
  maxRetries?: number;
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

/**
 * Per-chat serialized queue enforcing minimum request spacing and automatic HTTP 429 retry.
 */
export class ChatRateLimiter {
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly logger?: Logger;
  private readonly tails = new Map<string, Promise<void>>();
  private readonly lastRunAt = new Map<string, number>();

  constructor(options: RateLimitOptions = {}) {
    this.minIntervalMs = options.minIntervalMs ?? 55;
    this.maxRetries = options.maxRetries ?? 2;
    this.logger = options.logger;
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
          this.lastRunAt.set(key, Date.now());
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
