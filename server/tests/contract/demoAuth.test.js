import { randomUUID } from 'node:crypto';
import pino from 'pino';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { readEnv } from '../../src/config/env.js';
import { identity } from '../../src/middleware/auth.js';

function setup(flag) {
  const config = readEnv({
    NODE_ENV: 'production', DATABASE_URL: 'postgresql://localhost/unused',
    JWT_SECRET: 'isolated-demo-auth-test-secret-only', DEMO_LOGIN_ENABLED: flag,
  });
  const query = vi.fn(async () => ({ rows: [] }));
  const app = createApp({ pool: { query }, config, logger: pino({ level: 'silent' }), queue: { markActivity() {} } });
  return { config, http: request(app), query };
}

it.each([undefined, 'false'])('denies demo login when the production flag is %s', async flag => {
  const { http, query } = setup(flag);
  await http.get('/api/auth/config').expect(200, { demoLoginEnabled: false });
  for (const role of ['fan', 'admin']) await http.post('/api/auth/demo').send({ role }).expect(403);
  expect(query).not.toHaveBeenCalled();
});

it('validates and rate-limits enabled demo requests', async () => {
  const { http, config, query } = setup('true');
  await http.get('/api/auth/config').expect(200, { demoLoginEnabled: true });
  for (const body of [{}, { role: 'Admin' }, { role: ['admin'] }, { role: 'fan', email: 'someone@example.test' }]) {
    await http.post('/api/auth/demo').send(body).expect(400);
  }
  expect(query).not.toHaveBeenCalled();
  await http.post('/api/auth/demo').send({ role: 'fan' }).expect(503);
  const user = { id: randomUUID(), email: config.ADMIN_EMAIL, name: 'Match Admin', role: 'admin' };
  query.mockResolvedValueOnce({ rows: [user] });
  const { body } = await http.post('/api/auth/demo').send({ role: 'admin' }).expect(200);
  expect(body).toEqual({ token: expect.any(String), user });
  expect(identity(body.token, config.JWT_SECRET)).toEqual({ id: user.id, role: user.role });
  for (let i = 0; i < 24; i++) await http.post('/api/auth/demo').send({}).expect(400);
  expect((await http.post('/api/auth/demo').send({ role: 'fan' }).expect(429)).headers['retry-after']).toBeTruthy();
  expect(query).toHaveBeenCalledTimes(2);
});
