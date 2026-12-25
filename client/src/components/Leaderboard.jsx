import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { useMatch } from '../context/MatchStreamContext.jsx';
import { api } from '../services/api.js';

export function Leaderboard() {
  const { leaderboard, cycleId, connection } = useMatch();
  const [scope, setScope] = useState('match');
  const [allTime, setAllTime] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (scope !== 'all-time' || connection !== 'live') return;
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const result = await api('/leaderboard', { signal: controller.signal });
        if (!controller.signal.aborted) {
          setAllTime(result.leaderboard);
          setError('');
        }
      } catch {
        if (!controller.signal.aborted) setError('All-time standings are temporarily unavailable. Retrying…');
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 10_000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [scope, connection, leaderboard]);

  const rows = scope === 'match' ? leaderboard : allTime;
  const status = scope === 'all-time' && error ? error : connection === 'offline' ? 'Connect to load standings.' : 'Loading standings…';
  return <section className="panel leaderboard-panel" aria-label="Live leaderboard">
    <div className="panel-heading"><span className="section-icon orange"><Trophy size={20} /></span><div><h2>Leaderboard</h2><p>{scope === 'match' ? `Match ${String(cycleId || 1).padStart(2, '0')} standings` : 'Scored picks across all matches'}</p></div>
      <div className="leaderboard-switch" role="group" aria-label="Leaderboard scope">
        <button type="button" aria-pressed={scope === 'match'} onClick={() => setScope('match')}>Match</button>
        <button type="button" aria-pressed={scope === 'all-time'} onClick={() => setScope('all-time')}>All-Time</button>
      </div>
    </div>
    {rows.length === 0 ? <p className="standings-status" role="status">{status}</p>
      : <div className="table-wrap"><table><thead><tr><th>Rank</th><th>Fan</th><th>Exact</th><th>Adjacent</th><th>Picks</th><th>Points</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.userId}><td><span className={`rank${row.rank === 1 ? ' first' : ''}`}>{row.rank}</span></td><td>{row.name}</td><td>{row.exactHits}</td><td>{row.adjacentHits}</td><td>{row.totalPredictions}</td><td><strong>{row.points.toLocaleString()}</strong></td></tr>)}</tbody>
      </table></div>}
  </section>;
}
