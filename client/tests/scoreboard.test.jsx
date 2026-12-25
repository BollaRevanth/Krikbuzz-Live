import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Scoreboard } from '../src/components/Scoreboard.jsx';
import { useMatch } from '../src/context/MatchStreamContext.jsx';

vi.mock('../src/context/MatchStreamContext.jsx', () => ({ useMatch: vi.fn() }));

it.each([[29, '1 ball'], [28, '2 balls']])('uses the correct chase wording after %i legal balls', (legalBalls, wording) => {
  useMatch.mockReturnValue({
    scorecard: { status: 'live', currentInnings: 2, totalOvers: 5, target: 40, innings: [{}, { runs: 26, legalBalls, runRate: 5.4 }] },
    balls: [], connection: 'live',
  });
  expect(renderToStaticMarkup(<Scoreboard />)).toContain(`need 14 off ${wording}</span>`);
});
