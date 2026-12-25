/** @typedef {{runs: number, extraType: 'WD'|'NB'|'B'|'LB'|null, isWicket: boolean, wicketType: string|null}} Delivery */
/** @typedef {{innings: number, teamId: string, runs: number, wickets: number, extras: number, legalBalls: number, overs: string, runRate: number, striker: number, nonStriker: number, nextBatter: number, completed: boolean}} Innings */

export const demoTeams = [
  { id: 'mum', name: 'Mumbai Meteors', short: 'MUM', color: '#78a9ff', players: ['Arjun Mehta', 'Rohan Shah', 'Dev Patel', 'Karan Rao', 'Ishan Joshi', 'Aryan Desai', 'Neel Soni', 'Yash Kulkarni', 'Aditya Verma', 'Kabir Singh', 'Dhruv Nair'] },
  { id: 'del', name: 'Delhi Dynamos', short: 'DEL', color: '#ff766e', players: ['Vikram Sethi', 'Aman Khanna', 'Rishi Malhotra', 'Sahil Gupta', 'Nikhil Arora', 'Veer Bhatia', 'Samir Kapoor', 'Jay Thakur', 'Ravi Sinha', 'Manav Jain', 'Akash Gill'] },
];

export function overs(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

/** @returns {Innings} */
function newInnings(innings, teamId) {
  return {
    innings, teamId, runs: 0, wickets: 0, extras: 0, legalBalls: 0, overs: '0.0',
    runRate: 0, striker: 0, nonStriker: 1, nextBatter: 2, completed: false,
  };
}

export function createScorecard(cycleId, totalOvers, teams = demoTeams) {
  return {
    cycleId, totalOvers, status: 'live', currentInnings: 1, target: null, result: null,
    innings: [newInnings(1, teams[0].id)],
  };
}

export function randomDelivery() {
  const pick = Math.random();
  if (pick < .035) return { runs: 1, extraType: 'WD' };
  if (pick < .05) return { runs: 1, extraType: 'NB' };
  if (pick < .12) return { runs: 0, isWicket: true, wicketType: ['bowled', 'caught', 'lbw'][Math.floor(Math.random() * 3)] };
  if (pick < .32) return { runs: 0 };
  if (pick < .67) return { runs: 1 };
  if (pick < .81) return { runs: 2 };
  if (pick < .85) return { runs: 3 };
  if (pick < .95) return { runs: 4 };
  return { runs: 6 };
}

export function isDeliveryValid(delivery) {
  const { runs = 0, extraType, isWicket, wicketType } = delivery;
  const wicket = wicketType?.trim().toLowerCase().replaceAll('_', ' ');
  const runOut = wicket === 'run out' || wicket === 'run-out';
  if (!isWicket) return !wicketType;
  if (extraType === 'NB') return runOut;
  if (extraType === 'WD') return runOut || wicket === 'stumped' || wicket === 'hit wicket';
  return runs === 0 || runOut;
}

export function applyDelivery(previous, teams, { runs = 0, extraType = null, isWicket = false, wicketType = null }) {
  const scorecard = structuredClone(previous);
  const innings = scorecard.currentInnings;
  const state = scorecard.innings[innings - 1];
  if (state.completed) throw new Error('Cannot bowl in a completed innings');

  const batting = teams[innings - 1];
  const bowling = teams[2 - innings];
  const over = Math.floor(state.legalBalls / 6) + 1;
  const batter = batting.players[state.striker];
  const bowler = bowling.players[10 - ((over - 1) % 5)];
  const legal = extraType !== 'WD' && extraType !== 'NB';
  const totalRuns = legal ? runs : Math.max(1, runs);
  const extraRuns = extraType === 'NB' ? 1 : extraType ? totalRuns : 0;
  if (isWicket) {
    state.wickets += 1;
    state.striker = state.nextBatter++;
  }
  const completedRuns = legal ? totalRuns : totalRuns - 1;
  if (completedRuns % 2) [state.striker, state.nonStriker] = [state.nonStriker, state.striker];

  state.runs += totalRuns;
  state.extras += extraRuns;
  state.legalBalls += Number(legal);
  state.overs = overs(state.legalBalls);
  state.runRate = state.legalBalls ? Number((state.runs * 6 / state.legalBalls).toFixed(2)) : 0;
  const overCompleted = legal && state.legalBalls % 6 === 0;
  if (overCompleted) [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
  const chased = innings === 2 && state.runs >= scorecard.target;
  state.completed = chased || state.wickets >= 10 || state.legalBalls >= scorecard.totalOvers * 6;
  if (state.completed && innings === 1) {
    scorecard.target = state.runs + 1;
    scorecard.currentInnings = 2;
    scorecard.innings.push(newInnings(2, teams[1].id));
  } else if (state.completed) {
    scorecard.status = 'complete';
    const margin = scorecard.target - 1 - state.runs;
    scorecard.result = chased
      ? { winnerId: batting.id, margin: 10 - state.wickets, unit: 'wickets' }
      : { winnerId: margin ? bowling.id : null, margin, unit: 'runs' };
  }

  const ball = {
    innings, over, overs: state.overs, delivery: `${over - 1}.${((state.legalBalls - Number(legal)) % 6) + 1}`,
    runs: totalRuns, extraRuns, extraType, legal, isWicket, wicketType: isWicket ? wicketType || 'caught' : null,
    batter, bowler, dismissedBatter: isWicket ? batter : null, scorecard,
  };
  return { scorecard, ball, overEnded: overCompleted || state.completed, inningsEnded: state.completed };
}

export function isHighImpactDelivery(ball) {
  const batRuns = ball.runs - ball.extraRuns;
  return ball.isWicket || batRuns === 4 || batRuns === 6 || (ball.legal && ball.delivery.endsWith('.6'));
}

export function describeBall(ball) {
  const matchup = `${ball.bowler} to ${ball.batter}.`;
  if (ball.isWicket) return `${matchup} Wicket! ${ball.dismissedBatter} is ${ball.wicketType}.`;
  if (ball.extraType === 'WD') return `${matchup} Wide; ${ball.runs} to the total. The delivery must be bowled again.`;
  if (ball.extraType === 'NB') return `${matchup} No-ball. ${ball.runs} added without using a legal delivery.`;
  if (ball.extraType) return `${matchup} ${ball.runs} ${ball.extraType === 'B' ? 'byes' : 'leg byes'}.`;
  if (ball.runs === 6) return `${matchup} SIX! Cleared the boundary on the full.`;
  if (ball.runs === 4) return `${matchup} FOUR! The ball races away to the boundary.`;
  const state = ball.scorecard.innings[ball.innings - 1];
  const score = `${state.runs}/${state.wickets} after ${state.overs} overs`;
  if (!ball.runs) return `${matchup} Dot ball. The score stays at ${score}.`;
  if (ball.runs === 1) return `${matchup} A single takes the score to ${score}.`;
  return `${matchup} ${ball.runs} runs take the score to ${score}.`;
}
