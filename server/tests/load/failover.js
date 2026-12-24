import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { deliveryIntervalMs } from '../../src/services/simulatorService.js';

const origin = process.env.BASE_URL ?? 'http://localhost:8080';
const select = path => new URL(path, origin);
const compose = (...args) => execFileSync('docker', ['compose', ...args], { stdio: 'inherit', timeout: 45000 });
const redis = (...args) => execFileSync('docker', ['compose', 'exec', '-T', 'redis', 'redis-cli', '--raw', ...args], { encoding: 'utf8' }).trim();
const key = 'krikbuzz:sim:leader:demo';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const auth = await fetch(select('/api/auth/login'), {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
});
assert(auth.ok, 'Log in with the Compose admin credentials');
const { token } = await auth.json();
const headers = { Authorization: `Bearer ${token}` };

async function state() {
  return (await fetch(select('/api/matches/demo/state'), { signal: AbortSignal.timeout(4000) })).json();
}

async function balls(since) {
  const response = await fetch(select(`/api/matches/demo/balls?since=${since}`), { signal: AbortSignal.timeout(2500) });
  assert(response.ok, `Ball history returned ${response.status}`);
  return (await response.json()).balls;
}

async function action(action) {
  const response = await fetch(select('/api/matches/demo/simulate'), {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
  });
  assert(response.ok);
}

const leader = redis('GET', key);
assert(leader, 'Expected an active Redis simulator lease');
const replicas = new Map();
for (const name of ['api-1', 'api-2']) {
  const script = `fetch('http://127.0.0.1:3000/api/metrics',{headers:JSON.parse(process.argv[1])}).then(r=>r.json()).then(r=>console.log(r.instanceId))`;
  const instanceId = execFileSync('docker', ['compose', 'exec', '-T', name, 'node', '-e', script, JSON.stringify(headers)], { encoding: 'utf8' }).trim();
  replicas.set(instanceId, name);
}
assert.equal(replicas.size, 2);
const service = replicas.get(leader);
assert(service, 'The Redis lease must belong to one of the Compose replicas; stop any separate local API first');
const before = await state();
let stopped = false;
try {
  await action('reset');
  await action('start');
  const initial = (await state()).latestSeq;
  await wait(deliveryIntervalMs * 2.6);
  const steady = await balls(initial);
  assert.equal(steady.length, 2, 'Expected two deliveries at the single-simulator cadence');
  assert(Date.parse(steady[1].createdAt) - Date.parse(steady[0].createdAt) >= deliveryIntervalMs);
  const since = steady.at(-1).seq;
  const start = performance.now();
  compose('kill', '-s', 'SIGKILL', service);
  stopped = true;
  let newLeader;
  const deadline = start + 14500;
  while (performance.now() < deadline) {
    const owner = redis('GET', key);
    if (owner && owner !== leader && (await balls(since).catch(() => [])).length) {
      newLeader = owner;
      break;
    }
    await wait(300);
  }
  assert(newLeader && replicas.has(newLeader), 'The second replica did not acquire the lease and bowl');
  console.log(`One simulator cadence across both replicas. Leader failover and next ball in ${((performance.now() - start) / 1000).toFixed(2)} s.`);
} finally {
  if (stopped) compose('up', '-d', service);
  if (!before.simulatorRunning) await action('stop');
}
