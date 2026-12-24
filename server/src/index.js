import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { readEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { createPool } from './config/db.js';
import { connectRedis } from './config/redis.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { createEvents } from './services/eventService.js';
import { createAi } from './services/aiService.js';
import { createQueue } from './services/queueService.js';
import { createJobProcessor, createSimulator } from './services/simulatorService.js';
import { createApp } from './app.js';
import { createWsHub } from './ws/wsHub.js';

export async function boot(config = readEnv()) {
  const logger = createLogger(config);
  const pool = createPool(config, logger);
  try {
    await migrate(pool);
    await seed(pool, config);
  } catch (error) {
    await pool.end();
    throw error;
  }
  const redis = connectRedis(config.REDIS_URL, logger);
  const instanceId = randomUUID();
  const events = createEvents(pool, redis, config, logger);
  await events.listen();
  const ai = createAi(config, logger);
  const queue = createQueue(redis, logger, createJobProcessor(pool, events, ai));
  const simulator = createSimulator({ pool, redis, events, queue, instanceId, logger, enabled: config.SIMULATOR_ENABLED });
  let hub;
  const dependencies = { pool, config, redis, events, queue, ai, simulator, logger, instanceId, getHub: () => hub };
  const app = createApp(dependencies);
  const server = createServer(app);
  hub = createWsHub(server, dependencies);

  let closing;
  function close() {
    closing ??= (async () => {
      await Promise.all([
        new Promise(resolve => server.close(resolve)),
        hub.close(),
        simulator.close(),
      ]);
      await queue.close();
      await events.close();
      redis?.disconnect();
      await pool.end();
    })();
    return closing;
  }

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.PORT, '0.0.0.0', () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    await close();
    throw error;
  }
  simulator.start();
  logger.info({ port: server.address().port, instanceId }, 'Krikbuzz Live is listening');
  return { app, server, pool, close };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const service = await boot();
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.once(signal, () => {
        const deadline = setTimeout(() => process.exit(1), 25000).unref();
        void service.close().then(() => clearTimeout(deadline), () => process.exit(1));
      });
    }
  } catch (error) {
    console.error(error.name === 'ZodError' ? error.issues.map(issue => issue.path.join('.')).join(', ') + ' configuration is invalid' : error.message);
    process.exitCode = 1;
  }
}
