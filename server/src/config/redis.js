import Redis from 'ioredis';

const RELEASE = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0";
const RENEW = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('PEXPIRE',KEYS[1],ARGV[2]) end return 0";

export function connectRedis(url, logger) {
  if (!url) return null;
  const redis = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    connectTimeout: 5000,
    commandTimeout: 3000,
    ...(url.startsWith('rediss://') ? { tls: { rejectUnauthorized: false } } : {}),
    retryStrategy: attempts => Math.min(attempts * 250, 3000),
  });
  redis.on('error', error => logger.debug({ message: error.message }, 'Redis unavailable'));
  return redis;
}

export function release(redis, key, owner) {
  return redis.eval(RELEASE, 1, key, owner);
}

export function renew(redis, key, owner, ttl) {
  return redis.eval(RENEW, 1, key, owner, ttl);
}
