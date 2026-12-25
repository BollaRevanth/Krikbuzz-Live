export function ballKind(ball) {
  if (ball.isWicket) return 'wicket';
  if (ball.extraType) return 'extra';
  if (ball.runs === 4) return 'four';
  if (ball.runs === 6) return 'six';
  return 'neutral';
}

export function impactKind(ball) {
  const kind = ballKind(ball);
  return ['four', 'six', 'wicket'].includes(kind) ? kind : null;
}

const bowlerDismissals = new Set(['bowled', 'caught', 'caught and bowled', 'lbw', 'stumped', 'hit wicket']);
const conceded = ball => !['B', 'LB'].includes(ball.extraType);

export function creaseFigures(balls, innings) {
  const batters = new Map();
  const bowlers = new Map();
  for (const ball of balls) {
    if (ball.innings !== innings) continue;
    const batter = batters.get(ball.batter) ?? { runs: 0, balls: 0 };
    batter.runs += ball.runs - ball.extraRuns;
    batter.balls += Number(ball.extraType !== 'WD');
    batters.set(ball.batter, batter);

    const bowler = bowlers.get(ball.bowler) ?? { runs: 0, balls: 0, wickets: 0 };
    if (conceded(ball)) bowler.runs += ball.runs;
    if (ball.legal) bowler.balls++;
    const dismissal = ball.wicketType?.trim().toLowerCase().replaceAll('_', ' ');
    if (ball.isWicket && bowlerDismissals.has(dismissal)) bowler.wickets++;
    bowlers.set(ball.bowler, bowler);
  }
  return { batters, bowlers };
}
