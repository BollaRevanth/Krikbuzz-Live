import { randomUUID } from 'node:crypto';
import { transaction } from '../config/db.js';
import { bucketFor, buckets, isPredictionLocked } from '../domain/predictionRules.js';
import { HttpError } from '../middleware/errorHandler.js';
import { getMatch, leaderboard } from './matchService.js';

export async function createPrediction(pool, events, matchId, userId, { innings, over, bucket }) {
  const prediction = await transaction(pool, async db => {
    const match = await getMatch(db, matchId, true);
    if (over > match.total_overs) throw new HttpError(400, 'Over is outside this match format');
    const { rowCount } = await db.query(
      'SELECT 1 FROM balls WHERE match_id = $1 AND cycle_id = $2 AND innings = $3 AND over_number = $4 LIMIT 1',
      [matchId, match.current_cycle, innings, over],
    );
    if (isPredictionLocked(match.scorecard, innings, over, Boolean(rowCount))) {
      throw new HttpError(409, 'Predictions for this over are locked');
    }
    const { rows: [created] } = await db.query(`
      INSERT INTO predictions (id, match_id, cycle_id, user_id, innings, over_number, bucket)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING
      RETURNING id, match_id AS "matchId", cycle_id AS "cycleId", user_id AS "userId", innings, over_number AS over, bucket, points`,
    [randomUUID(), matchId, match.current_cycle, userId, innings, over, bucket]);
    if (!created) throw new HttpError(409, 'You already predicted this over');
    await events.record(db, matchId, [{ type: 'leaderboard_update', matchId, cycleId: match.current_cycle, leaderboard: await leaderboard(db, match) }]);
    return created;
  });
  events.publish(matchId);
  return prediction;
}

export async function scoreOver(db, match, innings, over) {
  const { rows: [{ runs }] } = await db.query(`
    SELECT COALESCE(SUM(runs),0)::int AS runs FROM balls
    WHERE match_id = $1 AND cycle_id = $2 AND innings = $3 AND over_number = $4`,
  [match.id, match.current_cycle, innings, over]);
  const actual = bucketFor(runs);
  await db.query(`
    UPDATE predictions SET actual_bucket = $5, points = CASE ABS(array_position($6::text[],bucket)-array_position($6::text[],$5))
      WHEN 0 THEN 10 WHEN 1 THEN 3 ELSE 0 END
    WHERE match_id = $1 AND cycle_id = $2 AND innings = $3 AND over_number = $4 AND points IS NULL`,
  [match.id, match.current_cycle, innings, over, actual, buckets]);
  return { runs, actual };
}
