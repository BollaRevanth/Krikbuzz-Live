import { expect, it } from 'vitest';
import { ballKind, creaseFigures } from '../src/services/deliveries.js';

it('separates batting runs, balls faced and bowling figures when extras and run-outs occur', () => {
  const delivery = { innings: 1, batter: 'Patel', bowler: 'Shah', runs: 0, extraRuns: 0, legal: true };
  const deliveries = [
    { ...delivery, runs: 1, extraRuns: 1, extraType: 'WD', legal: false },
    { ...delivery, runs: 5, extraRuns: 1, extraType: 'NB', legal: false },
    { ...delivery, runs: 2, extraRuns: 2, extraType: 'LB' },
    { ...delivery, runs: 1, isWicket: true, wicketType: 'run out' },
    { ...delivery, isWicket: true, wicketType: 'bowled' },
    { ...delivery, innings: 2, runs: 6 },
  ];
  const { batters, bowlers } = creaseFigures(deliveries, 1);
  expect(batters.get('Patel')).toEqual({ runs: 5, balls: 4 });
  expect(bowlers.get('Shah')).toEqual({ runs: 7, balls: 3, wickets: 1 });
  expect(deliveries.map(ballKind)).toEqual(['extra', 'extra', 'extra', 'wicket', 'wicket', 'six']);
});
