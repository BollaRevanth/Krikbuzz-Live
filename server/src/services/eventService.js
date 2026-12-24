import { EventEmitter } from 'node:events';
import { connectRedis } from '../config/redis.js';

const channel = 'krikbuzz_match_events';

export function createEvents(pool, redis, config, logger) {
  const signals = new EventEmitter();
  let listener;
  let connecting = false;
  let closed = false;
  const subscriber = connectRedis(config.REDIS_URL, logger);
  subscriber?.on('ready', () => {
    subscriber.subscribe(channel).catch(() => {});
  });
  subscriber?.on('message', (_, id) => signals.emit('match', id));

  async function listen() {
    if (closed || listener || connecting) return;
    connecting = true;
    try {
      const db = await pool.connect();
      if (closed) return db.release();
      listener = db;
      db.on('error', error => {
        if (listener !== db) return;
        listener = null;
        db.release(true);
        logger.warn({ err: error }, 'Match notification listener disconnected');
      });
      db.on('notification', notification => signals.emit('match', notification.payload));
      await db.query('LISTEN krikbuzz_match_events');
    } catch (error) {
      listener?.release(true);
      listener = null;
      if (!closed) logger.warn({ err: error }, 'Could not listen for match events');
    } finally {
      connecting = false;
    }
  }

  const reconnect = setInterval(listen, 3000).unref();
  return {
    listen,
    signals,
    async record(db, matchId, events) {
      const { rows: [{ created_at: emittedAt }] } = await db.query(
        'INSERT INTO match_events (match_id, payload) VALUES ($1, $2) RETURNING created_at',
        [matchId, JSON.stringify(events)],
      );
      await db.query('SELECT pg_notify($1, $2)', [channel, matchId]);
      return emittedAt;
    },
    publish(matchId) {
      signals.emit('match', matchId);
      if (redis?.status === 'ready') void redis.publish(channel, matchId).catch(() => {});
    },
    close() {
      closed = true;
      clearInterval(reconnect);
      subscriber?.disconnect();
      const db = listener;
      listener = null;
      db?.release(true);
    },
  };
}
