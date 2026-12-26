import { useState } from 'react';
import { Activity, CircleDot, Filter, Radio } from 'lucide-react';
import { useMatch } from '../context/MatchStreamContext.jsx';
import { BallChip } from './BallChip.jsx';

function heading(ball) {
  if (ball.isWicket) return 'Wicket';
  if (ball.extraType) return { WD: 'Wide', NB: 'No-ball', B: 'Byes', LB: 'Leg byes' }[ball.extraType];
  return ['Dot ball', 'Single', 'Two runs', 'Three runs', 'Four', 'Five runs', 'Six'][ball.runs] ?? `${ball.runs} runs`;
}

export function BallFeed() {
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(6);
  const { balls, match, connection, impact } = useMatch();
  const filtered = balls.slice(-100).filter(ball => filter === 'all' || ball.isWicket || (!ball.extraType && ball.runs >= 4));
  const visible = filtered.slice(-limit).reverse();
  return <section className="panel feed-panel" aria-label="Ball-by-ball commentary">
    <div className="panel-heading feed-heading">
      <span className="section-icon orange"><Activity size={19} /></span>
      <div><h2>Ball-by-ball</h2><p>Live commentary from the crease</p></div>
      <label className="filter-label"><Filter size={14} /><select aria-label="Filter deliveries" value={filter} onChange={event => { setFilter(event.target.value); setLimit(6); }}><option value="all">All balls</option><option value="highlights">Highlights</option></select></label>
    </div>
    {visible.length === 0 ? <div className="empty-state"><Radio size={26} /><strong>{filter === 'all' ? 'Waiting for the next delivery' : 'No highlights in the current feed'}</strong><p>{connection === 'offline' ? 'New deliveries will appear when you reconnect.' : 'Check back as the match progresses.'}</p></div>
      : <div className="feed-list" role="region" aria-label="Deliveries" tabIndex={0}>{visible.map((ball, index) => <article key={ball.seq} className={`delivery-row ${index === 0 ? 'latest' : ''}`}>
        <div className="delivery-over"><strong>{ball.delivery}</strong><small>{match?.teams[ball.innings - 1]?.short ?? `INN ${ball.innings}`}</small></div>
        <BallChip ball={ball} impact={impact?.seq === ball.seq} />
        <div className="delivery-copy">
          <div className="delivery-title"><strong>{heading(ball)}</strong>{index === 0 && filter === 'all' && <span className="latest-label"><CircleDot size={11} /> Latest</span>}</div>
          <p>{ball.commentary}</p>
        </div>
      </article>)}</div>}
    {visible.length < filtered.length && <div className="feed-more"><button type="button" className="button outline" onClick={() => setLimit(limit + 6)}>Show earlier deliveries</button></div>}
  </section>;
}
