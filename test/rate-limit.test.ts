import { describe, expect, it } from "vitest";
import { ChatRateLimiter } from "../src/client/rate-limit.js";

describe("ChatRateLimiter", () => {
  it("enforces minimum per-chat interval between serialized calls", async () => {
    const limiter = new ChatRateLimiter({ minIntervalMs: 40 });
    const timestamps: number[] = [];

    await Promise.all([
      limiter.schedule("chat-1", async () => {
        timestamps.push(Date.now());
      }),
      limiter.schedule("chat-1", async () => {
        timestamps.push(Date.now());
      }),
      limiter.schedule("chat-1", async () => {
        timestamps.push(Date.now());
      })
    ]);

    expect(timestamps).toHaveLength(3);
    expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(30);
    expect(timestamps[2] - timestamps[1]).toBeGreaterThanOrEqual(30);
  });

  it("retries automatically when Telegram returns 429 retry_after", async () => {
    const limiter = new ChatRateLimiter({ minIntervalMs: 0, maxRetries: 2 });
    let attempts = 0;

    const result = await limiter.schedule("chat-429", async () => {
      attempts++;
      if (attempts === 1) {
        const err = new Error("Too Many Requests") as Error & {
          error_code: number;
          parameters: { retry_after: number };
        };
        err.error_code = 429;
        err.parameters = { retry_after: 0.05 };
        throw err;
      }
      return "ok";
    });

    expect(attempts).toBe(2);
    expect(result).toBe("ok");
  });
});
