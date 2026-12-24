import { randomUUID } from 'node:crypto';
import { HttpError } from './errorHandler.js';

const slidingWindow = `
local time = redis.call('TIME')
local now = tonumber(time[1])*1000 + math.floor(tonumber(time[2])/1000)
local limit = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now-window)
if redis.call('ZCARD', KEYS[1]) >= limit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return math.max(1, math.ceil((tonumber(oldest[2])+window-now)/1000))
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return 0
`;

export function createLimiter(redis) {
  const entries = new Map();
  let nextSweep = 0;
  let redisRetryAt = 0;

  return (scope, limit, window, identifier) => async (req, res, next) => {
    let now = Date.now();
    if (now >= nextSweep) {
      for (const [key, value] of entries) if (value.expires <= now) entries.delete(key);
      nextSweep = now + 10000;
    }
    const key = `krikbuzz:rate:${scope}:${identifier(req)}`;
    const recent = () => entries.get(key)?.times.filter(time => time > now - window) ?? [];
    let local = recent();
    let retry = 0;
    if (local.length < limit && redis?.status === 'ready' && now >= redisRetryAt) {
      try {
        retry = await redis.eval(slidingWindow, 1, key, limit, window, randomUUID());
      } catch {
        redisRetryAt = Date.now() + 5000;
      }
      now = Date.now();
      local = recent();
    }
    if (!retry && local.length >= limit) retry = Math.ceil((local[0] + window - now) / 1000);
    if (retry) {
      res.set('Retry-After', String(retry));
      throw new HttpError(429, 'Too many requests. Try again shortly.');
    }
    entries.set(key, { expires: now + window, times: [...local, now] });
    next();
  };
}
