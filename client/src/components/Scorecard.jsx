import { ClipboardList } from 'lucide-react';
import { useMatch } from '../context/MatchStreamContext.jsx';
import { InningsSummary } from './InningsSummary.jsx';

export function Scorecard() {
  const { match, scorecard, balls } = useMatch();

  return <div className="scorecard-stack">
    <section className="panel">
      <div className="panel-heading"><span className="section-icon orange"><ClipboardList size={20} /></span><div><h2>Match scorecard</h2><p>Innings totals and recent deliveries</p></div></div>
      {scorecard?.innings?.length ? <div className="table-wrap"><table>
        <thead><tr><th>Team</th><th>Score</th><th>Overs</th><th>Extras</th><th>Run rate</th></tr></thead>
        <tbody>{scorecard.innings.map((innings, index) => <tr key={innings.innings}>
          <td>{match?.teams[index]?.name ?? `Innings ${innings.innings}`}</td><td><strong>{innings.runs}/{innings.wickets}</strong></td><td>{innings.overs}</td><td>{innings.extras}</td><td>{innings.runRate.toFixed(2)}</td>
        </tr>)}</tbody>
      </table></div> : <p className="summary-item muted">Waiting for match details.</p>}
      {balls.length > 0 && <div className="summary-item"><h3>Latest wicket</h3><p>{balls.findLast(ball => ball.isWicket)?.commentary ?? 'No wickets in the recent deliveries.'}</p></div>}
    </section>
    <InningsSummary />
  </div>;
}
