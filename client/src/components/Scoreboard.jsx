import { ArrowUpRight, Radio } from 'lucide-react';
import { useMatch } from '../context/MatchStreamContext.jsx';

export function BallChip({ ball }) {
  const status = ball.isWicket ? 'wicket' : ball.extraType ? 'extra' : ball.runs === 4 || ball.runs === 6 ? 'boundary' : ball.runs === 0 ? 'dot-ball' : '';
  return <span className={`ball-chip ${status}`} title={ball.commentary}>{ball.isWicket ? 'W' : ball.extraType || (ball.runs === 0 ? '•' : ball.runs)}</span>;
}

function TeamMark({ team }) {
  return <span className={`team-mark team-${team.id}`} aria-hidden="true">
    {team.id === 'mum' ? <svg viewBox="0 0 48 48" fill="none"><path d="M38 10 26 37l-5-10-11-3L38 10Z" fill="currentColor"/><path d="m20 21-9 11m8-2-7 8m15-6-5 6" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round"/><path d="m25 26 7-9" stroke="#142b59" strokeWidth="2.3" strokeLinecap="round"/></svg>
      : <svg viewBox="0 0 48 48"><path d="M26 7 12 27h10l-1 14 16-22H26l3-12Z" fill="currentColor"/><path d="m12 13 3 5m19 13 3 4" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"/></svg>}
  </span>;
}

export function Scoreboard() {
  const { match, scorecard, balls, connection, simulatorRunning } = useMatch();
  const live = connection === 'live' && scorecard?.status === 'live' && simulatorRunning !== false;
  const state = scorecard?.innings[scorecard.currentInnings - 1];
  const latest = balls.at(-1);
  const overBalls = latest?.innings === state?.innings
    ? balls.filter(ball => ball.innings === latest.innings && ball.over === latest.over).slice(-9) : [];
  const winner = match?.teams.find(team => team.id === scorecard?.result?.winnerId);
  const battingTeam = match?.teams.find(team => team.id === state?.teamId);
  const ballsLeft = state ? Math.max(0, scorecard.totalOvers * 6 - state.legalBalls) : 0;
  const message = scorecard?.result
    ? winner ? `${winner.name} won by ${scorecard.result.margin} ${scorecard.result.margin === 1 ? scorecard.result.unit.slice(0, -1) : scorecard.result.unit}` : 'Match tied'
    : scorecard?.target != null ? `${battingTeam?.name ?? 'Chasing team'} need ${Math.max(0, scorecard.target - state.runs)} off ${ballsLeft} ${ballsLeft === 1 ? 'ball' : 'balls'}`
    : battingTeam ? `${battingTeam.name} are batting` : 'Connecting to the match';

  return <section className="score-hero" aria-label="Live scoreboard">
    <div className="hero-image" />
    <div className="hero-content">
      <div className="hero-top">
        <span className={`live-badge ${live ? '' : 'quiet'}`}><span />{live ? 'LIVE' : scorecard?.status === 'complete' ? 'FINAL' : connection === 'offline' ? 'OFFLINE' : connection !== 'live' ? 'CONNECTING' : 'PAUSED'}</span>
        <span>T{scorecard?.totalOvers ?? 5} SERIES</span><span className="separator">/</span><span>MATCH {String(scorecard?.cycleId ?? 1).padStart(2, '0')}</span>
      </div>
      <div className="teams-score">
        {match?.teams.map((team, index) => {
          const innings = scorecard?.innings[index];
          return <div className={`team-score ${scorecard?.currentInnings === index + 1 ? 'batting' : ''}`} key={team.id}>
            <TeamMark team={team} />
            <div>
              <div className="team-name">{team.name}</div>
              <div className="score-line">
                <strong>{innings ? `${innings.runs}/${innings.wickets}` : '—'}</strong>
                <span>{innings ? `(${innings.overs} ov)` : 'Yet to bat'}</span>
              </div>
            </div>
          </div>;
        }) ?? <div className="waiting-score"><Radio size={22} /> Loading live score</div>}
      </div>
      <div className="hero-bottom">
        <div className="hero-description"><ArrowUpRight size={17} /><span>{message}</span></div>
        <div className="hero-stats">
          <span><b>CRR</b> {state?.runRate.toFixed(2) ?? '0.00'}</span>
          {overBalls.length > 0 && <div className="over-chips"><b>{latest.over} OV</b>{overBalls.map(ball => <BallChip key={ball.seq} ball={ball} />)}</div>}
        </div>
      </div>
    </div>
  </section>;
}
