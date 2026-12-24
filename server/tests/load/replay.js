import assert from 'node:assert/strict';
import { WebSocket } from 'ws';

const origin = process.env.BASE_URL ?? 'http://localhost:3000';
const count = 50;
const timeoutMs = 15000;
const sockets = new Set();
const stamp = () => performance.now();

async function json(path, init) {
  const response = await fetch(new URL(path, origin), init);
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response.json();
}

function subscribe(since) {
  const url = new URL('/ws', origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('matchId', 'demo');
  if (since !== undefined) url.searchParams.set('since', since);
  const ws = new WebSocket(url);
  sockets.add(ws);
  const deliveries = [];
  let snapshot;
  const receive = new Map();
  ws.on('error', () => {});
  ws.on('message', raw => {
    const event = JSON.parse(raw);
    if (event.type === 'snapshot') snapshot = event;
    if (event.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
    if (event.type === 'ball') {
      deliveries.push(event.seq);
      receive.set(event.seq, stamp());
    }
  });
  return { ws, deliveries, receive, get snapshot() { return snapshot; } };
}

async function waitFor(predicate, description) {
  const deadline = stamp() + timeoutMs;
  while (!predicate()) {
    if (stamp() > deadline) throw new Error(`Timed out waiting for ${description}`);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

const credentials = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
assert(credentials.email && credentials.password, 'Set ADMIN_EMAIL and ADMIN_PASSWORD');
let token;
let wasRunning;
function action(action, override) {
  return json('/api/matches/demo/simulate', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, override }),
  });
}

try {
  ({ token } = await json('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials),
  }));
  ({ simulatorRunning: wasRunning } = await json('/api/matches/demo/state'));
  await action('stop');
  const peers = Array.from({ length: count }, () => subscribe());
  await waitFor(() => peers.every(peer => peer.snapshot), '50 snapshots');
  const latencies = [];
  let last;
  for (let i = 0; i < 4; i++) {
    const start = stamp();
    const { ball } = await action('ball', { runs: i });
    last = ball.seq;
    await waitFor(() => peers.every(peer => peer.receive.has(last)), `live delivery ${last}`);
    latencies.push(...peers.map(peer => peer.receive.get(last) - start));
  }
  for (const peer of peers) peer.ws.terminate();
  await action('ball', { runs: 1 });
  await action('ball', { runs: 4 });
  const reconnects = Array.from({ length: count }, () => subscribe(last));
  const during = await action('ball', { runs: 0 });
  await waitFor(() => reconnects.every(peer => peer.receive.has(during.ball.seq)), 'replay across concurrent commit');
  const { balls } = await json(`/api/matches/demo/balls?since=${last}`);
  const expected = balls.map(ball => ball.seq);
  for (const peer of reconnects) assert.deepEqual(peer.deliveries, expected);
  latencies.sort((left, right) => left - right);
  const p95 = latencies[Math.ceil(latencies.length * .95) - 1];
  console.log(`${count} clients, ${latencies.length} live deliveries, ${expected.length} replayed per client. End-to-end p95 ${p95.toFixed(1)} ms.`);
} finally {
  for (const ws of sockets) ws.terminate();
  if (wasRunning && token) await action('start');
}
