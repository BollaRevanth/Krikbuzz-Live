import { z } from 'zod';
import { transaction } from '../config/db.js';
import { groundedReply, groundTruth, refusal } from '../domain/askVerifier.js';
import { validate } from '../middleware/validate.js';

const ask = z.object({ question: z.string().max(300).trim().min(2) });

export function askRoutes(app, { pool, ai, authenticate, limit }) {
  app.post('/api/matches/:id/ask', authenticate, limit('ask', 10, 60000, req => req.user.id), async (req, res) => {
    const { question } = validate(ask, req.body);
    const facts = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      return groundTruth(db, req.params.id);
    });
    const verified = groundedReply(question, facts);
    const reply = verified ? await ai.answer(question, facts, verified) : null;
    res.json({ answer: reply?.answer ?? refusal, grounded: true, sources: reply?.sources ?? [] });
  });
}
