import { test, expect } from "vitest";
import Redis from "ioredis";
import { randomUUID } from "node:crypto";
import { RateLimiter } from "../dist/index";
import { setTimeout as delay } from "node:timers/promises";
for (const algorithm of ["token-bucket", "sliding-window"] as const)
  test(`${algorithm} is atomic across concurrent clients and recovers`, async () => {
    const a = new Redis(process.env.REDIS_URL!),
      b = new Redis(process.env.REDIS_URL!),
      prefix = randomUUID();
    try {
      const limiters = [new RateLimiter(a, prefix), new RateLimiter(b, prefix)],
        options = { algorithm, limit: 5, windowMs: 1000 };
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          limiters[i % 2]!.consume("user", options),
        ),
      );
      expect(results.filter((r) => r.allowed)).toHaveLength(5);
      expect(
        results.filter((r) => !r.allowed).every((r) => r.retryAfterMs > 0),
      ).toBe(true);
      expect((await limiters[0]!.consume("other", options)).allowed).toBe(true);
      await delay(1100);
      expect((await limiters[0]!.consume("user", options)).allowed).toBe(true);
    } finally {
      await a.quit();
      await b.quit();
    }
  });
