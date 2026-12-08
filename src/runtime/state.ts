import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ProgressCardState, ThinkingSessionState } from "../types.js";

const CALLBACK_PREFIX = "tc:";
const MAX_CALLBACK_BYTES = 64;

interface PersistedStateV1 {
  version: 1;
  callbacks: Array<[string, string]>;
  progressCards: Array<[string, ProgressCardState]>;
}

export interface RuntimeStateOptions {
  maxCallbacks?: number;
  maxProgressCards?: number;
  /** Optional path to persist callback short-IDs and progress cards across restarts. */
  stateFile?: string;
}

/**
 * Runtime state for active thinking sessions, progress cards,
 * and >64-byte callback_data short-ID mappings, with optional JSON persistence.
 */
export class RuntimeState {
  readonly thinkingSessions = new Map<string, ThinkingSessionState>();
  readonly progressCards = new Map<string, ProgressCardState>();
  private readonly callbackRegistry = new Map<string, string>();
  private readonly callbackReverse = new Map<string, string>();
  private readonly maxCallbacks: number;
  private readonly maxProgressCards: number;
  private readonly stateFile?: string;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(optionsOrMaxCallbacks: number | RuntimeStateOptions = 2000) {
    if (typeof optionsOrMaxCallbacks === "number") {
      this.maxCallbacks = optionsOrMaxCallbacks;
      this.maxProgressCards = 500;
    } else {
      this.maxCallbacks = optionsOrMaxCallbacks.maxCallbacks ?? 2000;
      this.maxProgressCards = optionsOrMaxCallbacks.maxProgressCards ?? 500;
      this.stateFile = optionsOrMaxCallbacks.stateFile;
    }
    if (this.stateFile) {
      this.loadFromDisk();
    }
  }

  private loadFromDisk(): void {
    if (!this.stateFile) return;
    try {
      if (!fs.existsSync(this.stateFile)) return;
      const raw = fs.readFileSync(this.stateFile, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedStateV1>;
      if (Array.isArray(parsed.callbacks)) {
        for (const entry of parsed.callbacks) {
          if (Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "string") {
            this.callbackRegistry.set(entry[0], entry[1]);
            this.callbackReverse.set(entry[1], entry[0]);
          }
        }
      }
      if (Array.isArray(parsed.progressCards)) {
        for (const entry of parsed.progressCards) {
          if (Array.isArray(entry) && typeof entry[0] === "string" && entry[1] && typeof entry[1] === "object") {
            this.progressCards.set(entry[0], entry[1]);
          }
        }
      }
    } catch {
      // ignore corrupt or unreadable state file
    }
  }

  private scheduleSave(): void {
    if (!this.stateFile) return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushToDisk();
    }, 100);
    if (typeof this.saveTimer.unref === "function") {
      this.saveTimer.unref();
    }
  }

  /**
   * Synchronously flush callbacks & progressCards to disk (atomic write via temp file).
   */
  flushToDisk(): void {
    if (!this.stateFile) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      const dir = path.dirname(this.stateFile);
      fs.mkdirSync(dir, { recursive: true });
      const snapshot: PersistedStateV1 = {
        version: 1,
        callbacks: [...this.callbackRegistry.entries()],
        progressCards: [...this.progressCards.entries()]
      };
      const tmpPath = `${this.stateFile}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), "utf8");
      fs.renameSync(tmpPath, this.stateFile);
    } catch {
      // non-fatal persistence error
    }
  }

  /**
   * Store or update a progress card entry with bounded LRU eviction and optional disk persistence.
   */
  setProgressCard(cardId: string, state: ProgressCardState): void {
    if (this.progressCards.has(cardId)) {
      this.progressCards.delete(cardId);
    } else if (this.progressCards.size >= this.maxProgressCards) {
      const oldest = this.progressCards.keys().next().value;
      if (oldest !== undefined) {
        this.progressCards.delete(oldest);
      }
    }
    this.progressCards.set(cardId, state);
    this.scheduleSave();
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
    this.scheduleSave();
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

  dispose(): void {
    this.flushToDisk();
  }
}
