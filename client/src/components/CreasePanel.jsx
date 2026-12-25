import { CircleDot } from 'lucide-react';
import { creaseFigures } from '../services/deliveries.js';
import { BallChip } from './BallChip.jsx';

function formatRate(runs, balls, factor) {
  return balls ? (runs * factor / balls).toFixed(1) : '—';
}

export function CreasePanel({ battingTeam, innings, balls, impact, historyReady }) {
  const { batters, bowlers } = creaseFigures(balls, innings?.innings);
  const latest = balls.at(-1);
  const over = latest ? balls.filter(ball => ball.innings === latest.innings && ball.over === latest.over) : [];
  const legal = over.filter(ball => ball.legal).length;
  const bowler = latest && latest.innings === innings?.innings ? latest.bowler : null;
  const awaitingHistory = innings?.legalBalls > 0 && !historyReady;
  const figures = awaitingHistory ? null : bowlers.get(bowler);
  const recent = over.slice(-10);

  return <section className="crease-panel" aria-labelledby="crease-title">
    <header className="crease-heading"><CircleDot size={17} aria-hidden="true" /><h2 id="crease-title">At the Crease</h2></header>
    <table className="crease-table batting-figures">
      <thead><tr><th scope="col">Batter</th><th scope="col"><abbr title="Runs">R</abbr></th><th scope="col"><abbr title="Balls faced">B</abbr></th><th scope="col"><abbr title="Strike rate">SR</abbr></th></tr></thead>
      <tbody>{[['Striker', innings?.striker], ['Non-striker', innings?.nonStriker]].map(([role, index]) => {
        const batter = battingTeam?.players[index];
        const { runs = 0, balls: faced = 0 } = batters.get(batter) ?? {};
        const show = batter && !awaitingHistory;
        return <tr key={role}><th scope="row"><small>{role}</small><strong>{batter || '—'}</strong></th><td>{show ? runs : '—'}</td><td>{show ? faced : '—'}</td><td>{show ? formatRate(runs, faced, 100) : '—'}</td></tr>;
      })}</tbody>
    </table>
    <table className="crease-table bowling-figures">
      <thead><tr><th scope="col">Bowler</th><th scope="col"><abbr title="Overs">O</abbr></th><th scope="col"><abbr title="Runs conceded">R</abbr></th><th scope="col"><abbr title="Wickets">W</abbr></th><th scope="col"><abbr title="Economy rate">Econ</abbr></th></tr></thead>
      <tbody><tr><th scope="row"><strong>{bowler ?? 'Awaiting delivery'}</strong></th>
        <td>{figures ? `${Math.floor(figures.balls / 6)}.${figures.balls % 6}` : '—'}</td>
        <td>{figures?.runs ?? '—'}</td><td>{figures?.wickets ?? '—'}</td>
        <td>{figures ? formatRate(figures.runs, figures.balls, 6) : '—'}</td>
      </tr></tbody>
    </table>
    <div className="crease-over">
      <span>{latest?.innings && latest.innings !== innings?.innings ? 'Previous innings · ' : ''}Over {latest?.over ?? 1}</span>
      <div className="over-chips" aria-label="Current over deliveries">
        {over.length > recent.length && <span className="over-earlier" title="Earlier deliveries">+{over.length - recent.length}</span>}
        {recent.map(ball => <BallChip key={ball.seq} ball={ball} impact={impact?.seq === ball.seq} />)}
        {Array.from({ length: 6 - legal }, (_, i) => <span key={`remaining-${i}`} className="ball-chip unbowled" aria-hidden="true" />)}
      </div>
    </div>
  </section>;
}
