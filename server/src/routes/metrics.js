import { requireAdmin } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';

export function metricsRoutes(app, { pool, redis, authenticate, instanceId, simulator, ai, queue, getHub }) {
  app.get('/api/metrics', authenticate, requireAdmin, async (_req, res) => {
    const [db, cache] = await Promise.all([
      pool.query('SELECT 1').then(() => 'ok', () => 'unavailable'),
      redis?.status === 'ready' ? redis.ping().then(() => 'ok', () => 'unavailable') : redis ? 'unavailable' : 'disabled',
    ]);
    if (!simulator) throw new HttpError(503, 'Simulator metrics unavailable');
    const hub = getHub();
    res.json({
      instanceId, ...simulator.status(), db, redis: cache, wsClients: hub?.size() ?? 0,
      wsFanoutP95Ms: hub?.p95() ?? 0, aiQueueDepth: queue.depth(), ...ai.metrics,
    });
  });
}
