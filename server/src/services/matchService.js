import { transaction } from '../config/db.js';
import { HttpError } from '../middleware/errorHandler.js';

export async function getMatch(db, id, lock = false) {
  const query = lock ? 'SELECT * FROM matches WHERE id = $1 FOR UPDATE' : 'SELECT * FROM matches WHERE id = $1';
  const { rows: [match] } = await db.query(query, [id]);
  if (!match) throw new HttpError(404, 'Match not found');
  return match;
}

const deliveryNumber = row => {
  const legalBalls = row.scorecard.innings[row.innings - 1].legalBalls;
  return `${row.over_number - 1}.${((legalBalls - Number(row.legal)) % 6) + 1}`;
};

export function formatBall(row) {
  return {
    matchId: row.match_id, cycleId: row.cycle_id, seq: Number(row.seq), innings: row.innings,
    over: row.over_number, overs: row.scorecard.innings[row.innings - 1].overs, delivery: deliveryNumber(row),
    runs: row.runs, extraRuns: row.extra_runs, extraType: row.extra_type, legal: row.legal,
    isWicket: row.is_wicket, wicketType: row.wicket_type, batter: row.batter, bowler: row.bowler,
    dismissedBatter: row.dismissed_batter, commentary: row.commentary, scorecard: row.scorecard, createdAt: row.created_at,
  };
}

export async function listBalls(db, matchId, since) {
  const { rows } = await db.query('SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC', [matchId, since]);
  return rows.map(formatBall);
}

export async function leaderboard(db, match) {
  const { rows } = await db.query(`
    WITH totals AS (
      SELECT u.id AS "userId", u.name, COALESCE(SUM(p.points), 0)::int AS points,
        COUNT(*) FILTER (WHERE p.points = 10)::int AS "exactHits",
        COUNT(*) FILTER (WHERE p.points = 3)::int AS "adjacentHits",
        COUNT(*)::int AS "totalPredictions"
      FROM predictions p JOIN users u ON u.id = p.user_id
      WHERE p.match_id = $1 AND p.cycle_id = $2
      GROUP BY u.id
    )
    SELECT (ROW_NUMBER() OVER (ORDER BY points DESC, "exactHits" DESC, "adjacentHits" DESC, "userId"))::int AS rank, *
    FROM totals ORDER BY rank`, [match.id, match.current_cycle]);
  return rows;
}

export async function summaries(db, match) {
  const { rows } = await db.query(
    'SELECT innings, highlights FROM innings_summaries WHERE match_id = $1 AND cycle_id = $2 ORDER BY innings',
    [match.id, match.current_cycle],
  );
  return rows;
}

export async function recentBalls(db, match) {
  const { rows } = await db.query(
    'SELECT * FROM balls WHERE match_id = $1 AND cycle_id = $2 ORDER BY seq DESC LIMIT 24',
    [match.id, match.current_cycle],
  );
  return rows.reverse().map(formatBall);
}

export async function snapshot(db, match) {
  const args = [match.id, match.current_cycle];
  const balls = await recentBalls(db, match);
  const { rows: chat } = await db.query(`
    SELECT c.id, c.user_id AS "userId", u.name, c.text, c.created_at AS "createdAt"
    FROM chat c JOIN users u ON c.user_id = u.id
    WHERE c.match_id = $1 AND c.cycle_id = $2 ORDER BY c.created_at DESC, c.id LIMIT 40`, args);
  const { rows: [watermark] } = await db.query(`
    SELECT COALESCE((SELECT MAX(id) FROM match_events WHERE match_id = $1), 0) AS event,
      COALESCE((SELECT MAX(seq) FROM balls WHERE match_id = $1), 0) AS ball`, [match.id]);
  return {
    type: 'snapshot', matchId: match.id, cycleId: match.current_cycle, scorecard: match.scorecard,
    recentBalls: balls, recentChat: chat.reverse(), leaderboard: await leaderboard(db, match),
    inningsSummaries: await summaries(db, match), eventWatermark: Number(watermark.event), latestSeq: Number(watermark.ball),
    simulatorRunning: match.simulator_running,
  };
}

export function readSnapshot(pool, matchId) {
  return transaction(pool, async db => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    return snapshot(db, await getMatch(db, matchId));
  });
}

export async function listMatches(pool) {
  return transaction(pool, async db => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows } = await db.query('SELECT * FROM matches ORDER BY id');
    return Promise.all(rows.map(async match => {
      const recent = await recentBalls(db, match);
      return {
        id: match.id, cycleId: match.current_cycle, status: match.scorecard.status, teams: match.teams,
        currentInnings: match.scorecard.currentInnings, scorecard: match.scorecard, simulatorRunning: match.simulator_running,
        recentHighlights: recent.filter(ball => ball.isWicket || (!ball.extraType && ball.runs >= 4)).slice(-5),
      };
    }));
  });
}
