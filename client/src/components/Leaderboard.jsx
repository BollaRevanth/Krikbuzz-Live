import { Medal, Trophy } from 'lucide-react';
import { useMatch } from '../context/MatchStreamContext.jsx';

export function Leaderboard() {
  const { leaderboard, cycleId } = useMatch();
  return <section className="panel leaderboard-panel" aria-label="Live leaderboard">
    <div className="panel-heading"><span className="section-icon orange"><Trophy size={20} /></span><div><h2>Live leaderboard</h2><p>Prediction standings for match {String(cycleId || 1).padStart(2, '0')}</p></div></div>
    {leaderboard.length === 0 ? <div className="empty-state"><Medal size={28} /><strong>The leaderboard is open</strong><p>Make an over prediction to join the standings.</p></div>
      : <div className="table-wrap"><table><thead><tr><th>Rank</th><th>Fan</th><th>Exact</th><th>Adjacent</th><th>Picks</th><th>Points</th></tr></thead>
        <tbody>{leaderboard.map(row => <tr key={row.userId}><td>#{row.rank}</td><td>{row.name}</td><td>{row.exactHits}</td><td>{row.adjacentHits}</td><td>{row.totalPredictions}</td><td><strong>{row.points}</strong></td></tr>)}</tbody>
      </table></div>}
  </section>;
}
