// Token-bucket rate limiting, stored in Redis so it works across many API instances.
//
// How a token bucket works:
//   - Each tenant has a bucket holding up to `capacity` tokens.
//   - Every request takes 1 token. No token left = 429 Too Many Requests.
//   - Tokens refill at `requestsPerSecond`, so short bursts are fine
//     but the long-run average is capped.
//
// The logic runs as a Lua script inside Redis, so "read, update, save"
// happens in one step and two requests can't race each other.
import type { NextFunction, Request, Response } from "express";
import { redis } from "../clients/redis.js";
import { rateLimitKey } from "../utils/redis-keys.js";

const TOKEN_BUCKET_SCRIPT = `
local key           = KEYS[1]
local capacity      = tonumber(ARGV[1])
local refill_per_ms = tonumber(ARGV[2]) / 1000
local now_ms        = tonumber(ARGV[3])

local bucket     = redis.call('HMGET', key, 'tokens', 'updated_at')
local tokens     = tonumber(bucket[1]) or capacity
local updated_at = tonumber(bucket[2]) or now_ms

-- Add the tokens earned since the last request (never above capacity).
tokens = math.min(capacity, tokens + (now_ms - updated_at) * refill_per_ms)

local allowed = 0
if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
end

redis.call('HSET', key, 'tokens', tokens, 'updated_at', now_ms)
redis.call('PEXPIRE', key, 60000)
return allowed
`;

export async function rateLimit(request: Request, response: Response, next: NextFunction) {
  const tenant = request.tenant;
  const capacity = tenant.requestsPerSecond * 2; // allow short bursts of 2x

  const allowed = await redis.eval(
    TOKEN_BUCKET_SCRIPT,
    1,
    rateLimitKey(tenant.id),
    capacity,
    tenant.requestsPerSecond,
    Date.now(),
  );

  if (allowed !== 1) {
    response.set("Retry-After", "1");
    return response.status(429).json({ error: "Rate limit exceeded, slow down" });
  }
  next();
}
