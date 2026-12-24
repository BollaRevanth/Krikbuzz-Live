import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { createPool } from '../../src/config/db.js';
import { createLimiter } from '../../src/middleware/rateLimiter.js';

describe('production connection handling', () => {
  it('preserves explicit certificate verification for a session-pooler URL', async () => {
    const logger = { warn() {} };
    const connection = 'postgresql://audit:example@pooler.supabase.example:5432/postgres';
    const legacy = createPool({ DATABASE_URL: connection + '?sslmode=require' }, logger);
    const verified = createPool({ DATABASE_URL: connection + '?sslmode=verify-full' }, logger);
    try {
      expect(new pg.Client(legacy.options).ssl).toEqual({ rejectUnauthorized: false });
      expect(new pg.Client(verified.options).ssl).toBeTruthy();
      expect(new pg.Client(verified.options).ssl.rejectUnauthorized).not.toBe(false);
    } finally {
      await Promise.all([legacy.end(), verified.end()]);
    }
  });

  it('enforces the local ceiling when concurrent Redis requests fail together', async () => {
    let fail;
    const connection = new Promise((_resolve, reject) => { fail = reject; });
    const limiter = createLimiter({ status: 'ready', eval: () => connection })('test', 5, 10000, () => 'same-user');
    const requests = Array.from({ length: 12 }, () => limiter({}, { set() {} }, () => {}));
    const results = Promise.allSettled(requests);
    fail(new Error('Redis unavailable'));
    const settled = await results;
    expect(settled.filter(item => item.status === 'fulfilled')).toHaveLength(5);
    expect(settled.filter(item => item.status === 'rejected').map(item => item.reason.status)).toEqual(Array(7).fill(429));
  });
});
