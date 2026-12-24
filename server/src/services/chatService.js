import { randomUUID } from 'node:crypto';
import { transaction } from '../config/db.js';
import { isAbusive } from '../domain/moderationRules.js';
import { HttpError } from '../middleware/errorHandler.js';
import { getMatch } from './matchService.js';

export async function postChat(pool, events, ai, matchId, userId, text) {
  if (isAbusive(text) || await ai.toxic(text)) throw new HttpError(422, 'This message did not pass moderation');
  const message = await transaction(pool, async db => {
    const match = await getMatch(db, matchId, true);
    const { rows: [message] } = await db.query(`
      WITH saved AS (
        INSERT INTO chat (id, match_id, cycle_id, user_id, text) VALUES ($1,$2,$3,$4,$5) RETURNING *
      )
      SELECT s.id, s.user_id AS "userId", u.name, s.text, s.created_at AS "createdAt"
      FROM saved s JOIN users u ON u.id = s.user_id`, [randomUUID(), matchId, match.current_cycle, userId, text]);
    await events.record(db, matchId, [{ type: 'chat', matchId, cycleId: match.current_cycle, message }]);
    return message;
  });
  events.publish(matchId);
  return message;
}
