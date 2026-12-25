import { ballKind } from '../services/deliveries.js';

const extras = { WD: 'Wide', NB: 'No-ball', B: 'Byes', LB: 'Leg byes' };

export function BallChip({ ball, impact = false }) {
  const label = ball.isWicket ? 'Wicket' : ball.extraType ? extras[ball.extraType] : ball.runs ? `${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'}` : 'Dot ball';
  return <span className={`ball-chip ${ballKind(ball)}${impact ? ' ball-impact' : ''}`} role="img" aria-label={label} title={ball.commentary}>
    {ball.isWicket ? 'W' : ball.extraType || (ball.runs === 0 ? '•' : ball.runs)}
  </span>;
}
