import { randomUUID } from 'node:crypto';
import { release } from '../config/redis.js';

const ready = 'krikbuzz:ai:ready';
const jobs = 'krikbuzz:ai:jobs';
const activity = 'krikbuzz:ai:activity';
const enqueue = `
if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 1 then return 1 end
if redis.call('HLEN', KEYS[1]) >= 200 then return 0 end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
redis.call('ZADD', KEYS[2], 0, ARGV[1])
return 1
`;
const claim = `
local time = redis.call('TIME')
local now = tonumber(time[1])*1000 + math.floor(tonumber(time[2])/1000)
local found = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', now, 'LIMIT', 0, 1)
if #found == 0 then return nil end
redis.call('ZADD', KEYS[2], now+25000, found[1])
return {found[1], redis.call('HGET', KEYS[1], found[1])}
`;
const acknowledge = `
if redis.call('GET',KEYS[3]) ~= ARGV[2] then return 0 end
redis.call('HDEL', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
return 1
`;

export function createQueue(redis, logger, processJob) {
  const memory = [];
  const running = new Set();
  const slots = [0, 1];
  let lastActivity = 0;
  let lastActivityPublish = 0;
  let closed = false;
  let remoteDepth = 0;

  async function drain(slot) {
    let job = memory.shift();
    const key = `krikbuzz:ai:worker:${slot}`;
    let owner;
    let jobId;
    try {
      if (!job && redis?.status === 'ready') {
        remoteDepth = await redis.hlen(jobs);
        if (!remoteDepth) return;
        const attempt = randomUUID();
        if (await redis.set(key, attempt, 'PX', 20000, 'NX') !== 'OK') return;
        owner = attempt;
        const saved = await redis.eval(claim, 2, jobs, ready);
        if (saved) {
          [jobId] = saved;
          job = JSON.parse(saved[1]);
        }
      }
      if (!job) return;
      const active = Date.now() - lastActivity < 180000
        || (redis?.status === 'ready' && await redis.exists(activity).catch(() => 0));
      await processJob(job, { active: Boolean(active) });
      if (jobId) await redis.eval(acknowledge, 3, jobs, ready, key, jobId, owner);
    } catch (error) {
      logger.warn({ err: error }, 'Background job failed');
      if (job && !jobId && (job.retries ?? 0) < 1 && memory.length < 200) {
        memory.push({ ...job, retries: (job.retries ?? 0) + 1 });
      }
    } finally {
      if (owner) await release(redis, key, owner).catch(() => {});
    }
  }

  function pump() {
    if (closed) return;
    for (const slot of slots) {
      if (running.has(slot)) continue;
      running.add(slot);
      void drain(slot).finally(() => running.delete(slot));
    }
  }

  const timer = setInterval(pump, 4000).unref();
  return {
    markActivity() {
      const now = Date.now();
      if (now - lastActivityPublish > 10000 && redis?.status === 'ready') {
        lastActivityPublish = now;
        void redis.set(activity, '1', 'PX', 180000).catch(() => {});
      }
      lastActivity = now;
    },
    async add(job) {
      if (closed) return;
      if (redis?.status === 'ready') {
        const id = job.kind === 'ball' ? `ball:${job.ball.seq}` : `innings:${job.matchId}:${job.cycleId}:${job.innings}`;
        const saved = await redis.eval(enqueue, 2, jobs, ready, id, JSON.stringify(job)).catch(() => null);
        if (saved !== null) {
          pump();
          return;
        }
      }
      if (memory.length < 200) memory.push(job);
      pump();
    },
    depth: () => memory.length + remoteDepth,
    async close() {
      closed = true;
      clearInterval(timer);
      while (running.size) await new Promise(resolve => setTimeout(resolve, 25));
    },
  };
}
