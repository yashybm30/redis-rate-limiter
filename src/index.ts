import { createHash, randomUUID } from "node:crypto";
import Redis from "ioredis";
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  ServiceUnavailableException,
} from "@nestjs/common";
export type Options = {
  algorithm: "token-bucket" | "sliding-window";
  limit: number;
  windowMs: number;
  cost?: number;
};
export type Decision = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
};
const bucket = `local t=redis.call('TIME');local now=t[1]*1000+math.floor(t[2]/1000);local limit=tonumber(ARGV[1]);local window=tonumber(ARGV[2]);local cost=tonumber(ARGV[3]);local old=redis.call('HMGET',KEYS[1],'tokens','at');local tokens=tonumber(old[1]) or limit;local at=tonumber(old[2]) or now;tokens=math.min(limit,tokens+math.max(0,now-at)*limit/window);local allowed=0;local wait=0;if tokens>=cost then tokens=tokens-cost;allowed=1 else wait=math.ceil((cost-tokens)*window/limit) end;redis.call('HSET',KEYS[1],'tokens',tokens,'at',now);redis.call('PEXPIRE',KEYS[1],math.ceil(window*2));return {allowed,math.floor(tokens),wait}`;
const sliding = `local t=redis.call('TIME');local now=t[1]*1000+math.floor(t[2]/1000);local limit=tonumber(ARGV[1]);local window=tonumber(ARGV[2]);local cost=tonumber(ARGV[3]);redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-window);local count=redis.call('ZCARD',KEYS[1]);if count+cost<=limit then for i=1,cost do redis.call('ZADD',KEYS[1],now,ARGV[4]..'-'..i) end;redis.call('PEXPIRE',KEYS[1],window);return {1,limit-count-cost,0} end;local oldest=redis.call('ZRANGE',KEYS[1],0,cost-1,'WITHSCORES');local score=tonumber(oldest[#oldest]) or now;return {0,math.max(0,limit-count),math.max(1,score+window-now)}`;
export function validate(options: Options) {
  if (
    !["token-bucket", "sliding-window"].includes(options.algorithm) ||
    !Number.isInteger(options.limit) ||
    options.limit < 1 ||
    options.limit > 100000 ||
    !Number.isInteger(options.windowMs) ||
    options.windowMs < 50 ||
    options.windowMs > 86400000 ||
    !Number.isInteger(options.cost ?? 1) ||
    (options.cost ?? 1) < 1 ||
    (options.cost ?? 1) > options.limit
  )
    throw new RangeError("Invalid rate limit options");
}
export class RateLimiter {
  constructor(
    private readonly redis: Redis,
    private readonly prefix = "rate-limit",
  ) {}
  async consume(subject: string, options: Options): Promise<Decision> {
    validate(options);
    if (!subject || subject.length > 512)
      throw new RangeError("Invalid subject");
    const digest = createHash("sha256").update(subject).digest("hex");
    const key = `${this.prefix}:${options.algorithm}:${options.limit}:${options.windowMs}:${digest}`;
    const result = (await this.redis.eval(
      options.algorithm === "token-bucket" ? bucket : sliding,
      1,
      key,
      options.limit,
      options.windowMs,
      options.cost ?? 1,
      randomUUID(),
    )) as number[];
    return {
      allowed: result[0] === 1,
      remaining: result[1]!,
      retryAfterMs: result[2]!,
    };
  }
}
export function nestGuard(
  limiter: RateLimiter,
  options: Options,
): new () => CanActivate {
  validate(options);
  return class implements CanActivate {
    async canActivate(context: ExecutionContext) {
      const http = context.switchToHttp();
      const req = http.getRequest<{ ip: string }>();
      let decision: Decision;
      try {
        decision = await limiter.consume(req.ip, options);
      } catch {
        throw new ServiceUnavailableException("Rate limiter unavailable");
      }
      http
        .getResponse<{ setHeader: (k: string, v: string) => void }>()
        .setHeader("X-RateLimit-Remaining", String(decision.remaining));
      if (!decision.allowed) {
        http
          .getResponse<{ setHeader: (k: string, v: string) => void }>()
          .setHeader(
            "Retry-After",
            String(Math.ceil(decision.retryAfterMs / 1000)),
          );
        throw new HttpException("Rate limit exceeded", 429);
      }
      return true;
    }
  };
}
