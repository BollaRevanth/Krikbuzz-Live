import { z } from 'zod';
import { isDeliveryValid } from '../domain/cricketEngine.js';
import { requireAdmin } from '../middleware/auth.js';
import { sequence, storedText, validate } from '../middleware/validate.js';
import { getMatch, listBalls, listMatches, readSnapshot } from '../services/matchService.js';

const simulation = z.object({
  action: z.enum(['ball', 'start', 'stop', 'reset']).default('ball'),
  override: z.object({
    runs: z.int().min(0).max(32767).optional(),
    extraType: z.enum(['WD', 'NB', 'B', 'LB']).nullable().optional(),
    isWicket: z.boolean().optional(),
    wicketType: storedText.trim().min(1).max(40).nullable().optional(),
  }).strict().refine(isDeliveryValid, 'Delivery and wicket combination is invalid').optional(),
});

export function matchRoutes(app, { pool, simulator, authenticate }) {
  app.get('/api/matches', async (_req, res) => res.json({ matches: await listMatches(pool) }));

  app.get('/api/matches/:id/balls', async (req, res) => {
    const since = req.query.since === undefined ? 0 : validate(sequence, req.query.since);
    const cycleId = req.query.cycleId === undefined ? null : validate(sequence.pipe(z.int().min(1).max(2147483647)), req.query.cycleId);
    await getMatch(pool, req.params.id);
    res.json({ balls: await listBalls(pool, req.params.id, since, cycleId) });
  });

  app.get('/api/matches/:id/state', async (req, res) => res.json(await readSnapshot(pool, req.params.id)));

  app.post('/api/matches/:id/simulate', authenticate, requireAdmin, async (req, res) => {
    const { action, override } = validate(simulation, req.body ?? {});
    const result = await simulator.change(req.params.id, action, override);
    res.status(action === 'ball' ? 201 : 200).json(result);
  });
}
