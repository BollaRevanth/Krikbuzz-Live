import { transaction } from '../config/db.js';
import { release, renew } from '../config/redis.js';
import { applyDelivery, createScorecard, describeBall, isHighImpactDelivery, randomDelivery } from '../domain/cricketEngine.js';
import { getMatch, leaderboard, snapshot } from './matchService.js';
import { scoreOver } from './predictionService.js';

const lock = 'krikbuzz:sim:leader:demo';
export const deliveryIntervalMs = 5500;
const leaseRenewalMs = 3000;
const leaseMs = 8000;

function inningsHighlights(state, team, over) {
  return [
    `${team.name} finished on ${state.runs}/${state.wickets} from ${state.overs} overs.`,
    `The closing over added ${over.runs} runs. The innings included ${state.extras} extras.`,
  ];
}

export function createSimulator({ pool, redis, events, queue, instanceId, logger, enabled }) {
  let leader = false;
  let mode = 'inactive';
  let timer;
  let currentTick;
  let closing = false;
  let lastLeaseAttempt = 0;

  async function cycle(db, match) {
    match.current_cycle++;
    match.scorecard = createScorecard(match.current_cycle, match.total_overs, match.teams);
    await db.query(
      "UPDATE matches SET current_cycle = $2, scorecard = $3, next_delivery_at = clock_timestamp() + $4::int * interval '1 millisecond' WHERE id = $1",
      [match.id, match.current_cycle, match.scorecard, deliveryIntervalMs],
    );
    const ids = [match.id, match.current_cycle - 2];
    await db.query('DELETE FROM balls WHERE match_id = $1 AND cycle_id < $2', ids);
    await db.query('DELETE FROM predictions WHERE match_id = $1 AND cycle_id < $2', ids);
    await db.query('DELETE FROM chat WHERE match_id = $1 AND cycle_id < $2', ids);
    await db.query('DELETE FROM innings_summaries WHERE match_id = $1 AND cycle_id < $2', ids);
    await db.query("DELETE FROM match_events WHERE match_id = $1 AND created_at < now() - interval '5 minutes'", [match.id]);
    return snapshot(db, match);
  }

  async function change(matchId, action, override, automatic = false) {
    const result = await transaction(pool, async db => {
      const match = automatic
        ? (await db.query(`
          SELECT * FROM matches WHERE id = $1 AND simulator_running
            AND next_delivery_at <= clock_timestamp() FOR UPDATE`, [matchId])).rows[0]
        : await getMatch(db, matchId, true);
      if (!match) return null;
      const outgoing = [];
      if (action === 'start' || action === 'stop') {
        match.simulator_running = action === 'start';
        await db.query(
          "UPDATE matches SET simulator_running = $2, next_delivery_at = clock_timestamp() + $3::int * interval '1 millisecond' WHERE id = $1",
          [matchId, match.simulator_running, deliveryIntervalMs],
        );
        outgoing.push(await snapshot(db, match));
        await events.record(db, matchId, outgoing);
        return { scorecard: match.scorecard, running: match.simulator_running };
      }

      if (action === 'reset' || match.scorecard.status === 'complete') {
        outgoing.push(await cycle(db, match));
        if (action === 'reset' || automatic) {
          await events.record(db, matchId, outgoing);
          return { scorecard: match.scorecard, running: match.simulator_running };
        }
      }

      const { scorecard, ball, overEnded, inningsEnded } = applyDelivery(match.scorecard, match.teams, override ?? randomDelivery());
      ball.matchId = matchId;
      ball.cycleId = match.current_cycle;
      ball.commentary = describeBall(ball);
      const { rows: [row] } = await db.query(`
        INSERT INTO balls (match_id,cycle_id,innings,over_number,runs,extra_runs,extra_type,legal,is_wicket,
          wicket_type,batter,bowler,dismissed_batter,commentary,scorecard)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING seq, created_at`,
      [matchId, ball.cycleId, ball.innings, ball.over, ball.runs, ball.extraRuns, ball.extraType, ball.legal,
        ball.isWicket, ball.wicketType, ball.batter, ball.bowler, ball.dismissedBatter, ball.commentary, scorecard]);
      ball.seq = Number(row.seq);
      ball.createdAt = row.created_at;
      await db.query(
        'UPDATE matches SET scorecard = $2, next_delivery_at = clock_timestamp() + $3::int * interval \'1 millisecond\' WHERE id = $1',
        [matchId, scorecard, scorecard.status === 'complete' ? 9000 : deliveryIntervalMs],
      );
      outgoing.push({ type: 'ball', ...ball });
      const jobs = [];
      if (isHighImpactDelivery(ball)) jobs.push({ kind: 'ball', ball });
      if (overEnded) {
        const over = await scoreOver(db, match, ball.innings, ball.over);
        outgoing.push({ type: 'leaderboard_update', matchId, cycleId: ball.cycleId, leaderboard: await leaderboard(db, match) });
        if (inningsEnded) {
          const state = scorecard.innings[ball.innings - 1];
          const team = match.teams[ball.innings - 1];
          const highlights = inningsHighlights(state, team, over);
          await db.query('INSERT INTO innings_summaries VALUES ($1,$2,$3,$4)', [matchId, ball.cycleId, ball.innings, JSON.stringify(highlights)]);
          outgoing.push({ type: 'innings_summary', matchId, cycleId: ball.cycleId, innings: ball.innings, highlights });
          jobs.push({ kind: 'summary', matchId, cycleId: ball.cycleId, innings: ball.innings, highlights,
            facts: { team: team.name, innings: ball.innings, runs: state.runs, wickets: state.wickets, overs: state.overs, extras: state.extras, highlights } });
        }
      }
      await events.record(db, matchId, outgoing);
      return { ball, scorecard, jobs };
    });
    if (!result) return null;
    events.publish(matchId);
    const { jobs, ...response } = result;
    for (const job of jobs ?? []) void queue.add(job);
    return response;
  }

  async function tick() {
    if (redis?.status !== 'ready') {
      mode = 'postgres';
      leader = false;
      lastLeaseAttempt = 0;
    } else if (Date.now() - lastLeaseAttempt >= leaseRenewalMs) {
      lastLeaseAttempt = Date.now();
      try {
        const extended = leader && mode === 'redis' && await renew(redis, lock, instanceId, leaseMs);
        leader = Boolean(extended || await redis.set(lock, instanceId, 'NX', 'PX', leaseMs) === 'OK');
        mode = 'redis';
      } catch {
        mode = 'postgres';
        leader = false;
      }
    }
    if (!closing && (leader || mode === 'postgres')) await change('demo', 'ball', undefined, true);
  }

  return {
    change,
    start() {
      if (!enabled) return;
      const run = () => {
        if (currentTick || closing) return;
        currentTick = tick().catch(error => {
          logger.error({ err: error }, 'Simulator tick failed');
        }).finally(() => { currentTick = null; });
      };
      timer = setInterval(run, 250).unref();
      run();
    },
    status: () => ({ leader, leaderLock: mode }),
    async close() {
      closing = true;
      clearInterval(timer);
      await currentTick;
      if (leader && redis?.status === 'ready') await release(redis, lock, instanceId).catch(() => {});
    },
  };
}

export function createJobProcessor(pool, events, ai) {
  return async (job, { active }) => {
    const ball = job.ball;
    if (job.kind === 'ball' && !isHighImpactDelivery(ball)) return;
    if (!active || !ai.enabled) {
      ai.metrics.llmFallbacks++;
      return;
    }
    const commentary = job.kind === 'ball' ? await ai.commentary(ball) : await ai.summary(job.facts);
    if (!commentary) return;
    const matchId = job.matchId ?? ball.matchId;
    const cycleId = job.cycleId ?? ball.cycleId;
    const saved = await transaction(pool, async db => {
      const match = await getMatch(db, matchId, true);
      if (cycleId !== match.current_cycle) return false;
      if (job.kind === 'ball') {
        const { rowCount } = await db.query('UPDATE balls SET commentary = $2 WHERE seq = $1 AND commentary = $3',
          [ball.seq, commentary, ball.commentary]);
        if (!rowCount) return false;
        await events.record(db, matchId, [{ type: 'commentary', matchId, cycleId, seq: ball.seq, commentary }]);
      } else {
        const highlights = [...job.highlights, commentary];
        const { rowCount } = await db.query(
          'UPDATE innings_summaries SET highlights = $4 WHERE match_id = $1 AND cycle_id = $2 AND innings = $3 AND highlights = $5',
          [matchId, cycleId, job.innings, JSON.stringify(highlights), JSON.stringify(job.highlights)],
        );
        if (!rowCount) return false;
        await events.record(db, matchId, [{ type: 'innings_summary', matchId, cycleId, innings: job.innings, highlights }]);
      }
      return true;
    });
    if (saved) events.publish(matchId);
  };
}
