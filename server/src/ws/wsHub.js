import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { identity } from '../middleware/auth.js';
import { matchId, sequence } from '../middleware/validate.js';
import { listBalls, readSnapshot } from '../services/matchService.js';

const maxBacklog = 1000;
const heartbeatMs = 20000;
const subscription = z.object({ matchId, since: sequence.optional(), token: z.string().max(4096).optional() });
const heartbeatMessage = z.strictObject({ type: z.enum(['ping', 'pong']) });

export function createWsHub(server, { pool, config, events, queue, logger }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
  const channels = new Map();
  const samples = [];

  function channelFor(id) {
    if (!channels.has(id)) channels.set(id, { sockets: new Set(), cursor: null, busy: false, requested: false });
    return channels.get(id);
  }

  function send(socket, event) {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 2_000_000) return socket.close(1013, 'Slow connection. Reconnect to replay.');
    socket.send(JSON.stringify(event));
  }

  function sendEvent(socket, event, eventId) {
    if (event.type === 'ball') {
      if (event.seq <= socket.lastSentSeq) return;
      socket.lastSentSeq = event.seq;
    } else if (event.type === 'snapshot') {
      socket.lastSentSeq = Math.max(socket.lastSentSeq, event.latestSeq ?? 0);
    }
    send(socket, eventId === undefined ? event : { ...event, eventId });
  }

  function sendBatch(socket, { eventId, events: payload }) {
    if (eventId <= socket.eventCursor) return;
    socket.eventCursor = eventId;
    for (const event of payload) sendEvent(socket, event, eventId);
  }

  async function drain(id) {
    const channel = channels.get(id);
    if (!channel || channel.cursor === null) return;
    channel.requested = true;
    if (channel.busy) return;
    channel.busy = true;
    try {
      while (channel.requested && channel.sockets.size) {
        channel.requested = false;
        const { rows } = await pool.query(
          'SELECT id, payload, created_at FROM match_events WHERE match_id = $1 AND id > $2 ORDER BY id LIMIT 200', [id, channel.cursor],
        );
        for (const row of rows) {
          const eventId = Number(row.id);
          channel.cursor = eventId;
          for (const socket of channel.sockets) {
            if (socket.replaying) {
              if (socket.pendingBuffer.length >= maxBacklog) socket.close(1013, 'Replay backlog exceeded');
              else socket.pendingBuffer.push({ eventId, events: row.payload });
            } else {
              sendBatch(socket, { eventId, events: row.payload });
            }
          }
          if (row.payload.some(event => event.type === 'ball')) {
            samples.push(Math.max(0, Date.now() - row.created_at.getTime()));
            if (samples.length > 256) samples.shift();
          }
        }
        if (rows.length === 200) channel.requested = true;
      }
    } catch (error) {
      logger.warn({ err: error }, 'Could not fan out match events');
    } finally {
      channel.busy = false;
    }
  }

  function onUpgrade(req, socket, head) {
    const reject = status => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return reject('400 Bad Request');
    }
    const keys = ['matchId', 'since', 'token'];
    const parsed = subscription.safeParse(Object.fromEntries(url.searchParams));
    if (url.pathname !== '/ws' || !parsed.success || keys.some(key => url.searchParams.getAll(key).length > 1)) {
      return reject('400 Bad Request');
    }
    const { matchId: id, since, token } = parsed.data;
    const user = token === undefined ? null : identity(token, config.JWT_SECRET);
    if (token !== undefined && !user) return reject('401 Unauthorized');
    if (req.headers.origin) {
      const forwarded = req.headers['x-forwarded-proto']?.split(',').at(-1).trim();
      const protocol = req.socket.encrypted || forwarded === 'https' ? 'https' : 'http';
      try {
        const allowed = config.PUBLIC_ORIGIN ?? new URL(`${protocol}://${req.headers.host}`).origin;
        if (req.headers.origin !== allowed) return reject('403 Forbidden');
      } catch {
        return reject('403 Forbidden');
      }
    }
    wss.handleUpgrade(req, socket, head, ws => subscribe(ws, id, since, user));
  }

  function subscribe(socket, id, since, user) {
    const channel = channelFor(id);
    socket.lastSentSeq = since ?? 0;
    socket.eventCursor = 0;
    socket.replaying = true;
    socket.pendingBuffer = [];
    socket.alive = true;
    socket.user = user;
    channel.sockets.add(socket);
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { socket.alive = true; });
    socket.on('message', (buffer, binary) => {
      if (binary) return socket.close(1003, 'Expected a text message');
      let message;
      try {
        message = JSON.parse(buffer.toString());
      } catch {
        return socket.close(1003, 'Expected JSON messages');
      }
      const parsed = heartbeatMessage.safeParse(message);
      if (!parsed.success) return socket.close(1008, 'Expected ping or pong');
      if (parsed.data.type === 'pong') socket.alive = true;
      else send(socket, { type: 'pong' });
    });
    socket.on('close', () => {
      channel.sockets.delete(socket);
      if (!channel.sockets.size && channels.get(id) === channel) channels.delete(id);
    });
    queue.markActivity();
    void replay(socket, id, since, channel);
  }

  async function replay(socket, id, since, channel) {
    try {
      const state = await readSnapshot(pool, id);
      if (channel.cursor === null) channel.cursor = state.eventWatermark;
      socket.eventCursor = state.eventWatermark;
      void drain(id);
      if (since === undefined) sendEvent(socket, state);
      else for (const ball of await listBalls(pool, id, since)) sendEvent(socket, { type: 'ball', ...ball });

      // A faster subscription can set the shared cursor ahead of this snapshot.
      const { rows } = await pool.query(
        'SELECT id, payload FROM match_events WHERE match_id = $1 AND id > $2 ORDER BY id',
        [id, state.eventWatermark],
      );
      for (const row of rows) sendBatch(socket, { eventId: Number(row.id), events: row.payload });
      for (const batch of socket.pendingBuffer.sort((a, b) => a.eventId - b.eventId)) sendBatch(socket, batch);
      socket.pendingBuffer = [];
      socket.replaying = false;
    } catch (error) {
      if (error.status === 404) socket.close(1008, 'Match not found');
      else {
        logger.warn({ err: error }, 'WebSocket replay failed');
        socket.close(1011, 'Could not replay match');
      }
    }
  }

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.alive) socket.terminate();
      else {
        socket.alive = false;
        socket.ping();
        send(socket, { type: 'ping' });
      }
    }
    if (wss.clients.size) queue.markActivity();
  }, heartbeatMs).unref();
  const reconciliation = setInterval(() => {
    for (const id of channels.keys()) void drain(id);
  }, 500).unref();

  events.signals.on('match', drain);
  server.on('upgrade', onUpgrade);
  return {
    size: () => wss.clients.size,
    p95: () => [...samples].sort((a, b) => a - b)[Math.max(0, Math.ceil(samples.length * .95) - 1)] ?? 0,
    async close() {
      clearInterval(heartbeat);
      clearInterval(reconciliation);
      server.off('upgrade', onUpgrade);
      events.signals.off('match', drain);
      for (const socket of wss.clients) socket.close(1012, 'Service restarting');
      const deadline = setTimeout(() => {
        for (const socket of wss.clients) socket.terminate();
      }, 1000).unref();
      try {
        await new Promise(resolve => wss.close(resolve));
      } finally {
        clearTimeout(deadline);
      }
    },
  };
}
