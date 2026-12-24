import { FileText } from 'lucide-react';
import { useMatch } from '../context/MatchStreamContext.jsx';

export function InningsSummary() {
  const { summaries, match } = useMatch();
  return <section className="panel summary-panel">
    <div className="panel-heading"><span className="section-icon orange"><FileText size={19} /></span><div><h2>Innings summaries</h2><p>Highlights from completed innings</p></div></div>
    {summaries.length ? summaries.map(summary => <div className="summary-item" key={summary.innings}>
      <h3>{match?.teams?.[summary.innings - 1]?.name ?? `Innings ${summary.innings}`}</h3>
      <ul>{summary.highlights.map(highlight => <li key={highlight}>{highlight}</li>)}</ul>
    </div>) : <p className="summary-item muted">An innings summary will appear after the innings ends.</p>}
  </section>;
}
