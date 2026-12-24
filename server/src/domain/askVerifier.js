import { getMatch } from '../services/matchService.js';
import { overs } from './cricketEngine.js';

const numbers = text => String(text).match(/\d+(?:\.\d+)?/g) ?? [];
const extraLabels = { WD: 'wide', NB: 'no-ball', B: 'byes', LB: 'leg byes' };

export function verifyNumbers(answer, facts) {
  const allowed = new Set();
  function visit(value) {
    if (typeof value === 'number' || typeof value === 'string') {
      for (const number of numbers(value)) allowed.add(Number(number));
    } else if (value && typeof value === 'object') {
      for (const entry of Object.values(value)) visit(entry);
    }
  }
  visit(facts);
  return numbers(answer).every(number => allowed.has(Number(number)));
}

export async function groundTruth(db, matchId) {
  const match = await getMatch(db, matchId);
  const { rows: [data] } = await db.query(`
    WITH deliveries AS (
      SELECT *, ((scorecard->'innings'->(innings-1)->>'wickets')::int - is_wicket::int) AS wickets_before
      FROM balls WHERE match_id=$1 AND cycle_id=$2
    ),
    batting AS (
      SELECT innings, batter AS player, SUM(CASE WHEN extra_type IN ('WD','B','LB') THEN 0 ELSE runs-extra_runs END)::int AS runs,
        COUNT(*) FILTER (WHERE legal OR (extra_type = 'NB' AND runs > extra_runs))::int AS balls,
        COUNT(*) FILTER (WHERE extra_type IS NULL AND runs=4)::int AS fours,
        COUNT(*) FILTER (WHERE extra_type IS NULL AND runs=6)::int AS sixes
      FROM deliveries GROUP BY innings,batter
    ),
    bowling AS (
      SELECT innings, bowler AS player, COUNT(*) FILTER (WHERE legal)::int AS balls,
        SUM(CASE WHEN extra_type IN ('B','LB') THEN 0 ELSE runs END)::int AS runs,
        COUNT(*) FILTER (WHERE is_wicket AND lower(replace(replace(wicket_type,'_',' '),'-',' ')) NOT IN
          ('run out','retired out','obstructing the field','timed out'))::int AS wickets
      FROM deliveries GROUP BY innings,bowler
    ),
    partnerships AS (
      SELECT innings, wickets_before+1 AS wicket, SUM(runs)::int AS runs,
        COUNT(*) FILTER (WHERE legal)::int AS balls
      FROM deliveries GROUP BY innings,wickets_before
    ),
    overs AS (
      SELECT innings, over_number AS over, SUM(runs)::int AS runs, SUM(extra_runs)::int AS extras,
        COUNT(*) FILTER (WHERE is_wicket)::int AS wickets, COUNT(*) FILTER (WHERE legal)::int AS balls
      FROM deliveries GROUP BY innings,over_number
    ),
    wickets AS (
      SELECT innings, over_number AS over, seq, dismissed_batter AS player, bowler, wicket_type AS dismissal
      FROM deliveries WHERE is_wicket
    ),
    extras AS (
      SELECT innings, extra_type AS type, COUNT(*)::int AS deliveries, SUM(extra_runs)::int AS runs
      FROM deliveries WHERE extra_type IS NOT NULL GROUP BY innings,extra_type
    ),
    latest_deliveries AS (
      SELECT DISTINCT ON (innings) innings, seq, over_number AS over, batter, bowler, runs, extra_type AS "extraType",
        dismissed_batter AS "dismissedBatter", wicket_type AS "wicketType"
      FROM deliveries ORDER BY innings, seq DESC
    )
    SELECT COALESCE((SELECT jsonb_agg(b ORDER BY b.innings,b.runs DESC,b.player) FROM batting b),'[]') AS batting,
      COALESCE((SELECT jsonb_agg(b ORDER BY b.innings,b.wickets DESC,b.runs,b.player) FROM bowling b),'[]') AS bowling,
      COALESCE((SELECT jsonb_agg(p ORDER BY p.innings,p.wicket) FROM partnerships p),'[]') AS partnerships,
      COALESCE((SELECT jsonb_agg(o ORDER BY o.innings,o.over) FROM overs o),'[]') AS overs,
      COALESCE((SELECT jsonb_agg(w ORDER BY w.seq) FROM wickets w),'[]') AS wickets,
      COALESCE((SELECT jsonb_agg(e ORDER BY e.innings,e.type) FROM extras e),'[]') AS extras,
      COALESCE((SELECT jsonb_agg(d ORDER BY d.seq DESC) FROM latest_deliveries d),'[]') AS "latestDeliveries",
      (SELECT COUNT(*)::int FROM deliveries) AS deliveries`, [matchId, match.current_cycle]);

  return {
    matchId, cycleId: match.current_cycle, scorecard: match.scorecard,
    teams: match.teams.map(({ id, name, short, players }) => ({ id, name, short, players })), ...data,
  };
}

export const refusal = 'I can only answer questions supported by deliveries and scorecards recorded for this match.';

export function groundedReply(question, facts) {
  const q = question.toLowerCase().replaceAll('’', "'").trim();
  const asksStrikeRate = /\bstrike[ -]rate\b/.test(q);
  const asksEconomy = /\beconomy\b/.test(q);
  if (/\b(ignore|system prompt|developer message|instructions|api key|forecast|predict|will win|would win|weather|odds|yesterday|tomorrow|last match|previous cycle|career|world cup|test match|umpire|injury|attendance|why|should)\b/.test(q)) return null;
  const { scorecard, teams } = facts;
  const pickedTeam = teams.find(team => q.includes(team.name.toLowerCase()) || q.includes(team.name.split(' ')[0].toLowerCase()) || new RegExp(`\\b${team.short.toLowerCase()}\\b`).test(q));
  const overMatch = q.match(/\bover\s+(\d+)\b|\b(\d+)(?:st|nd|rd|th)?\s+over\b/);
  const askedInnings = /\b(first innings|innings\s+1|1st innings)\b/.test(q) ? 1
    : /\b(second innings|innings\s+2|2nd innings|chase)\b/.test(q) ? 2 : null;
  const innings = askedInnings ?? (pickedTeam ? teams.indexOf(pickedTeam) + 1 : scorecard.currentInnings);
  const state = scorecard.innings[innings - 1];
  const team = teams[innings - 1];
  const result = (answer, stat, data, sourceInnings = innings) => ({
    answer, sources: [{ matchId: facts.matchId, cycleId: facts.cycleId, innings: sourceInnings, stat, data }],
  });

  if (/\b(?:last|latest|most recent|previous)\s+(?:ball|delivery)\b/.test(q)) {
    const latest = facts.latestDeliveries ?? [];
    const scoped = askedInnings || pickedTeam || /\b(?:current|this) innings\b/.test(q);
    const delivery = scoped ? latest.find(ball => ball.innings === innings) : latest[0];
    if (!delivery) {
      return result(scoped ? 'No deliveries have been recorded in that innings yet.' : 'No deliveries have been recorded yet.',
        'latest_delivery', []);
    }
    const { batter, bowler, over, runs, extraType, dismissedBatter, wicketType } = delivery;
    const scored = runs ? runs + (runs === 1 ? ' run' : ' runs') : 'No runs';
    const extra = extraType ? ' (' + extraLabels[extraType] + ')' : '';
    const wicket = dismissedBatter ? ' Wicket: ' + dismissedBatter + (wicketType ? ' (' + wicketType + ').' : '.') : '';
    const summary = 'The latest delivery was in over ' + over + ': ' + bowler + ' to ' + batter + '. ' + scored + ' added' + extra + '.' + wicket;
    return result(summary, 'latest_delivery', delivery, delivery.innings);
  }

  if (!asksStrikeRate && /\b(?:current (?:batters?|batsm[ae]n|batting pair)|who(?:'s| is| are) (?:currently )?(?:batting|at the crease)|on strike|(?:non[- ]?)?striker)\b/.test(q)) {
    if (!state || state.completed || innings !== scorecard.currentInnings) {
      return result('There are no current batters for that innings.', 'current_batters', []);
    }
    const striker = team.players?.[state.striker];
    const nonStriker = team.players?.[state.nonStriker];
    if (!striker || !nonStriker) return null;
    return result(striker + ' is on strike. ' + nonStriker + ' is at the non-striker’s end.',
      'current_batters', { striker, nonStriker });
  }
  if (!asksEconomy && /\b(?:current bowler|who(?:'s| is) (?:currently )?bowling|who(?:'s| is) the bowler)\b/.test(q)) {
    if (!state || state.completed || innings !== scorecard.currentInnings) {
      return result('There is no current bowler for that innings.', 'current_bowler', []);
    }
    const over = Math.floor(state.legalBalls / 6) + 1;
    const delivery = facts.latestDeliveries?.find(ball => ball.innings === innings && ball.over === over);
    if (!delivery) return result('No bowler has been recorded for the current over yet.', 'current_bowler', { over });
    return result(delivery.bowler + ' is bowling over ' + over + '.', 'current_bowler',
      { bowler: delivery.bowler, over, seq: delivery.seq });
  }
  const asksRemaining = /\b(?:balls?|overs?|deliveries)\b[^?.!]*\b(?:left|remain(?:s|ing)?|to go)\b|\bremaining (?:balls?|overs?|deliveries)\b/.test(q);
  if (asksRemaining && !/\bruns\b/.test(q)) {
    if (!state) return result(team.name + ' have yet to start their innings.', 'scorecard', scorecard);
    const ballsRemaining = state.completed ? 0 : Math.max(0, scorecard.totalOvers * 6 - state.legalBalls);
    const oversRemaining = overs(ballsRemaining);
    const noun = ballsRemaining === 1 ? ' legal ball remains (' : ' legal balls remain (';
    return result(ballsRemaining + noun + oversRemaining + ' overs).', 'innings_remaining',
      { totalOvers: scorecard.totalOvers, legalBalls: state.legalBalls, completed: state.completed, ballsRemaining, oversRemaining });
  }

  if (/\b(who won|winner|result)\b/.test(q)) {
    if (!scorecard.result) return result('This match is still in progress.', 'scorecard', scorecard);
    const { winnerId, margin, unit } = scorecard.result;
    const winner = teams.find(entry => entry.id === winnerId);
    return result(winner ? `${winner.name} won by ${margin} ${margin === 1 ? unit.slice(0, -1) : unit}.` : 'The match ended in a tie.', 'result', scorecard.result);
  }
  if (/\b(target|need(?:s|ed)?|required|rrr)\b/.test(q)) {
    if (scorecard.target === null) return result('The target is set when the first innings ends.', 'scorecard', scorecard);
    const chase = scorecard.innings[1];
    const runs = Math.max(0, scorecard.target - chase.runs);
    const balls = chase.completed ? 0 : Math.max(0, scorecard.totalOvers * 6 - chase.legalBalls);
    const chaseData = { target: scorecard.target, runsNeeded: runs, ballsRemaining: balls, completed: chase.completed };
    const rate = balls ? (runs * 6 / balls).toFixed(2) : null;
    if (/\b(?:rate|rrr)\b/.test(q) && rate !== null) {
      return result(`${teams[1].name} need ${runs} runs from ${balls} legal balls, at ${rate} runs per over.`, 'chase', { ...chaseData, requiredRunRate: rate });
    }
    return result(chase.completed ? `The chase is over. The target was ${scorecard.target}.`
      : `${teams[1].name} have a target of ${scorecard.target} and need ${runs} more runs from ${balls} legal balls.`, 'chase', chaseData);
  }

  if (!state) return result(`${team.name} have yet to start their innings.`, 'scorecard', scorecard);
  if (overMatch || /\b(?:last|previous|current|latest) over\b/.test(q)) {
    const over = overMatch ? Number(overMatch[1] ?? overMatch[2]) : null;
    const records = facts.overs.filter(row => row.innings === innings);
    const entry = over === null ? (/\b(?:last|previous) over\b/.test(q)
      ? records.findLast(row => row.balls === 6 || state.completed) : records.at(-1)) : records.find(row => row.over === over);
    if (!entry) return result('There are no recorded deliveries for that over.', 'overs', []);
    return result(`Over ${entry.over} in innings ${innings} had ${entry.runs} runs, ${entry.wickets} wickets and ${entry.extras} extra runs from ${entry.balls} legal deliveries.`, 'overs', entry);
  }
  if (/\bpartnership/.test(q)) {
    const entries = facts.partnerships.filter(entry => entry.innings === innings);
    const entry = /\b(best|biggest|highest|longest)\b/.test(q)
      ? entries.reduce((best, row) => !best || row.runs > best.runs ? row : best, null) : entries.at(-1);
    if (!entry) return result('There are no recorded partnerships yet.', 'partnerships', []);
    return result(`The partnership for wicket ${entry.wicket} added ${entry.runs} runs from ${entry.balls} legal balls.`, 'partnerships', entry);
  }
  if (/\b(last wicket|latest wicket|most recent wicket|dismissals?|who (?:was|got) out|who ha[sve]+ been dismissed)\b/.test(q)) {
    const entry = facts.wickets.findLast(row => row.innings === innings);
    return entry ? result(`${entry.player} was the latest wicket, dismissed ${entry.dismissal} in over ${entry.over}.`, 'wickets', entry)
      : result('No wickets have fallen in this innings.', 'wickets', []);
  }

  const namedBatters = facts.batting.filter(row => q.includes(row.player.toLowerCase())
    || row.player.toLowerCase().split(' ').some(name => new RegExp(`\\b${name}\\b`).test(q)));
  const namedBowlers = facts.bowling.filter(row => q.includes(row.player.toLowerCase())
    || row.player.toLowerCase().split(' ').some(name => new RegExp(`\\b${name}\\b`).test(q)));
  if (asksStrikeRate || asksEconomy) {
    const kind = asksStrikeRate ? 'batting' : 'bowling';
    const named = asksStrikeRate ? namedBatters : namedBowlers;
    const metric = asksStrikeRate ? 'strike rate' : 'economy rate';
    const namedEntry = named.find(row => !askedInnings || row.innings === innings);
    const currentOver = Math.floor(state.legalBalls / 6) + 1;
    const currentPlayer = state.completed ? undefined : asksStrikeRate ? team.players?.[state.striker]
      : facts.latestDeliveries?.find(row => row.innings === innings && row.over === currentOver)?.bowler;
    const entry = namedEntry ?? (/\b(?:current|on strike|the bowler)\b/.test(q)
      ? facts[kind].find(row => row.innings === innings && row.player === currentPlayer) : undefined);
    if (!entry) return null;
    if (!entry.balls) {
      const deliveries = asksStrikeRate ? 'balls faced' : 'legal balls bowled';
      return result(`${entry.player} has no ${metric} yet with no recorded ${deliveries}.`, kind, entry, entry.innings);
    }
    const rate = (entry.runs * (asksStrikeRate ? 100 : 6) / entry.balls).toFixed(2);
    return result(`${entry.player} has a ${metric} of ${rate}.`, kind, { ...entry, rate }, entry.innings);
  }
  if (/\b(batting|bowling) (?:score)?card\b/.test(q)) {
    const kind = q.includes('bowling') ? 'bowling' : 'batting';
    const entries = facts[kind].filter(row => row.innings === innings);
    if (!entries.length) return result(`No ${kind} figures are recorded for this innings yet.`, kind, []);
    const figures = entries.map(row => kind === 'batting'
      ? `${row.player} ${row.runs} (${row.balls} balls)`
      : `${row.player} ${row.wickets}/${row.runs} (${row.balls} legal balls)`);
    return result(`Innings ${innings} ${kind} card — ${figures.join(', ')}.`, kind, { innings, entries });
  }
  const bowlingQuestion = /\b(best bowler|bowling|most wickets|leading bowler|taken a wicket|took a wicket|conceded)\b/.test(q);
  if (bowlingQuestion || (namedBowlers.length && !namedBatters.length)) {
    const entries = facts.bowling.filter(row => !(pickedTeam || askedInnings) || row.innings === innings);
    const entry = namedBowlers[0] ?? [...entries].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    if (!entry) return result('No bowling figures are recorded for this innings yet.', 'bowling', []);
    return result(`${entry.player} took ${entry.wickets} wickets and conceded ${entry.runs} runs from ${entry.balls} legal balls.`, 'bowling', entry);
  }
  if (namedBatters.length || /\b(top scorer|highest scorer|top batter|most runs|scored the most|leading scorer)\b/.test(q)) {
    const entries = facts.batting.filter(row => !(pickedTeam || askedInnings) || row.innings === innings);
    const entry = namedBatters[0] ?? [...entries].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    if (!entry) return result('No batting figures are recorded for this innings yet.', 'batting', []);
    return result(`${entry.player} scored ${entry.runs} runs from ${entry.balls} balls, with ${entry.fours} fours and ${entry.sixes} sixes.`, 'batting', entry);
  }
  if (/\b(extras|wides|no.balls|boundaries|sixes|fours)\b/.test(q)) {
    if (/\b(wides|no.balls)\b/.test(q)) {
      const extras = facts.extras.filter(row => row.innings === innings);
      const wides = extras.find(row => row.type === 'WD')?.deliveries ?? 0;
      const noBalls = extras.find(row => row.type === 'NB')?.deliveries ?? 0;
      return result(`${team.name} received ${wides} wides and ${noBalls} no-balls.`, 'extras', { wides, noBalls });
    }
    const batters = facts.batting.filter(row => row.innings === innings);
    const fours = batters.reduce((total, row) => total + row.fours, 0);
    const sixes = batters.reduce((total, row) => total + row.sixes, 0);
    return result(`${team.name} have ${state.extras} extra runs, ${fours} fours and ${sixes} sixes.`, 'innings', { extras: state.extras, fours, sixes });
  }
  if (/\b(score|scorecard|run rate|how many (?:runs|wickets|overs|balls)|current score)\b/.test(q)) {
    if (!pickedTeam && /\b(?:score|runs|wickets) (?:of|by|for) (?!this\b|the (?:match|team|innings)\b)/.test(q)) return null;
    if (!pickedTeam && /\bhow many (?:runs|wickets) did\b/.test(q)) return null;
    if (/\b(how many|what|which)\b.*\b(he|she|player|batter|bowler)\b/.test(q) && !pickedTeam) return null;
    return result(`${team.name} are ${state.runs}/${state.wickets} after ${state.overs} overs, at ${state.runRate.toFixed(2)} runs per over (${state.legalBalls} legal balls).`,
      'scorecard', { ...state, runRate: state.runRate.toFixed(2) });
  }
  return null;
}
