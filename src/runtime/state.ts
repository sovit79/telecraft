import crypto from "node:crypto";
import type { ProgressCardState, ThinkingSessionState } from "../types.js";

const CALLBACK_PREFIX = "tc:";
const MAX_CALLBACK_BYTES = 64;

/**
 * In-memory runtime state for active thinking sessions, progress cards,
 * and >64-byte callback_data short-ID mappings.
 */
export class RuntimeState {
  readonly thinkingSessions = new Map<string, ThinkingSessionState>();
  readonly progressCards = new Map<string, ProgressCardState>();
  private readonly callbackRegistry = new Map<string, string>();
  private readonly callbackReverse = new Map<string, string>();
  private readonly maxCallbacks: number;

  constructor(maxCallbacks = 2000) {
    this.maxCallbacks = maxCallbacks;
  }

  /**
   * Register callback payload. If <= 64 UTF-8 bytes, returns payload unchanged.
   * Otherwise stores it and returns a compact "tc:<hash>" token under 64 bytes.
   */
  registerCallback(payload: string): string {
    const raw = String(payload ?? "");
    if (Buffer.byteLength(raw, "utf8") <= MAX_CALLBACK_BYTES) {
      return raw;
    }

    const existing = this.callbackReverse.get(raw);
    if (existing) {
      return existing;
    }

    const digest = crypto.createHash("sha256").update(raw).digest("base64url").slice(0, 16);
    const shortId = `${CALLBACK_PREFIX}${digest}`;

    if (this.callbackRegistry.size >= this.maxCallbacks) {
      const oldestKey = this.callbackRegistry.keys().next().value;
      if (oldestKey !== undefined) {
        const oldestVal = this.callbackRegistry.get(oldestKey);
        this.callbackRegistry.delete(oldestKey);
        if (oldestVal !== undefined) {
          this.callbackReverse.delete(oldestVal);
        }
      }
    }

    this.callbackRegistry.set(shortId, raw);
    this.callbackReverse.set(raw, shortId);
    return shortId;
  }

  /**
   * Resolve a callback_data string back to the original payload if shortened.
   */
  resolveCallback(raw: string): string {
    if (raw.startsWith(CALLBACK_PREFIX)) {
      return this.callbackRegistry.get(raw) ?? raw;
    }
    return raw;
  }
}
