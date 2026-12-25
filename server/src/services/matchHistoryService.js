const retainedMatches = 20;

export async function rollMatchHistory(db, match) {
  if (match.scorecard.status === 'complete') {
    await db.query(`
      INSERT INTO completed_matches (match_id, cycle_id, completed_at, scorecard)
      SELECT match_id, cycle_id, created_at, $3 FROM balls
      WHERE match_id = $1 AND cycle_id = $2 ORDER BY seq DESC LIMIT 1
      ON CONFLICT (match_id, cycle_id) DO NOTHING`, [match.id, match.current_cycle, match.scorecard]);
  }

  // Serialize global pruning while the simulator holds the current match row lock.
  await db.query('SELECT pg_advisory_xact_lock(85999033)');
  await db.query(`
    WITH expired_completed AS MATERIALIZED (
      SELECT match_id, cycle_id FROM completed_matches
      ORDER BY completed_at DESC, match_id, cycle_id DESC OFFSET $3
    ), expired_cycles AS (
      SELECT match_id, cycle_id FROM expired_completed
      UNION ALL
      SELECT $1::text, $2::integer WHERE $2 > 0 AND NOT EXISTS (
        SELECT 1 FROM completed_matches WHERE match_id = $1 AND cycle_id = $2
      )
    ), discarded_predictions AS (
      DELETE FROM predictions WHERE (match_id, cycle_id) IN (SELECT * FROM expired_cycles)
      RETURNING user_id, points
    ), saved_totals AS (
      INSERT INTO all_time_prediction_totals (user_id, points, exact_hits, adjacent_hits, total_predictions)
      SELECT user_id, SUM(points), COUNT(*) FILTER (WHERE points = 10), COUNT(*) FILTER (WHERE points = 3), COUNT(*)
      FROM discarded_predictions WHERE points IS NOT NULL GROUP BY user_id
      ON CONFLICT (user_id) DO UPDATE SET
        points = all_time_prediction_totals.points + EXCLUDED.points,
        exact_hits = all_time_prediction_totals.exact_hits + EXCLUDED.exact_hits,
        adjacent_hits = all_time_prediction_totals.adjacent_hits + EXCLUDED.adjacent_hits,
        total_predictions = all_time_prediction_totals.total_predictions + EXCLUDED.total_predictions
    ), discarded_balls AS (
      DELETE FROM balls WHERE (match_id, cycle_id) IN (SELECT * FROM expired_cycles)
    ), discarded_chat AS (
      DELETE FROM chat WHERE (match_id, cycle_id) IN (SELECT * FROM expired_cycles)
    ), discarded_summaries AS (
      DELETE FROM innings_summaries WHERE (match_id, cycle_id) IN (SELECT * FROM expired_cycles)
    )
    DELETE FROM completed_matches WHERE (match_id, cycle_id) IN (SELECT * FROM expired_completed)`,
  [match.id, match.current_cycle - 2, retainedMatches]);
}
