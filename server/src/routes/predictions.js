import { z } from 'zod';
import { buckets } from '../domain/predictionRules.js';
import { validate } from '../middleware/validate.js';
import { createPrediction } from '../services/predictionService.js';
import { allTimeLeaderboard, getMatch, leaderboard } from '../services/matchService.js';

const prediction = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.int().positive(),
  bucket: z.enum(buckets),
});

export function predictionRoutes(app, { pool, events, authenticate }) {
  app.get('/api/leaderboard', async (_req, res) => {
    res.json({ leaderboard: await allTimeLeaderboard(pool) });
  });

  app.post('/api/matches/:id/predictions', authenticate, async (req, res) => {
    const created = await createPrediction(pool, events, req.params.id, req.user.id, validate(prediction, req.body));
    res.status(201).json(created);
  });

  app.get('/api/matches/:id/leaderboard', async (req, res) => {
    const match = await getMatch(pool, req.params.id);
    res.json({ matchId: match.id, cycleId: match.current_cycle, leaderboard: await leaderboard(pool, match) });
  });
}
