import { useState } from 'react';
import { ArrowRight, Check, Crosshair, LockKeyhole } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchStreamContext.jsx';
import { api, readStorage, writeStorage } from '../services/api.js';

const options = [{ bucket: '0-5', label: '0–5' }, { bucket: '6-10', label: '6–10' }, { bucket: '11+', label: '11+' }];

function Pick({ cycleId, innings, over, connection }) {
  const { session, setAuthOpen } = useAuth();
  const [bucket, choose] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const key = `krikbuzz:pick:${session?.user.id}:${cycleId}:${innings}:${over}`;
  const [saved, setSaved] = useState('');
  const locked = saved || readStorage(key, '');
  async function submit(event) {
    event.preventDefault();
    if (!session) return setAuthOpen(true);
    if (!bucket || locked) return;
    setBusy(true);
    setError('');
    try {
      await api('/matches/demo/predictions', { method: 'POST', body: { innings, over, bucket }, token: session.token });
      writeStorage(key, bucket);
      setSaved(bucket);
    } catch (err) {
      if (err.status === 401) setAuthOpen(true);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit}>
    <div className="prediction-prompt"><h3>How many runs next over?</h3><p>Innings {innings} · Over {over}</p></div>
    <div className="bucket-options" role="group" aria-label="Runs in the next over">
      {options.map(option => <button type="button" key={option.bucket} className={`bucket ${(locked || bucket) === option.bucket ? 'selected' : ''}`} aria-pressed={(locked || bucket) === option.bucket} disabled={Boolean(locked) || busy} onClick={() => choose(option.bucket)}>
        <strong>{option.label}</strong><span>runs</span>
      </button>)}
    </div>
    <button className="button primary full" disabled={Boolean(locked) || busy || connection !== 'live' || (session && !bucket)}>
      {locked ? 'Prediction locked in' : busy ? 'Saving…' : 'Lock prediction'} {locked ? <Check size={17} /> : <ArrowRight size={17} />}
    </button>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="prediction-foot"><LockKeyhole size={13} /> Locks as soon as the over starts</div>
  </form>;
}

export function PredictionsPanel() {
  const { cycleId, scorecard, balls, connection } = useMatch();
  const { session } = useAuth();
  const innings = scorecard?.currentInnings ?? 1;
  const state = scorecard?.innings[innings - 1];
  const activeOver = Math.floor((state?.legalBalls ?? 0) / 6) + 1;
  const started = balls.some(ball => ball.innings === innings && ball.over === activeOver);
  const nextOver = activeOver + Number(started);
  const hasOver = scorecard?.status === 'live' && (nextOver <= scorecard.totalOvers || innings === 1);
  const pickInnings = nextOver <= (scorecard?.totalOvers ?? 5) ? innings : 2;
  const pickOver = pickInnings === innings ? nextOver : 1;

  return <section className="panel side-panel" aria-label="Over predictions">
    <div className="panel-heading"><span className="section-icon orange"><Crosshair size={20} /></span><div><h2>Over predictions</h2><p>Exact +10 · Adjacent +3</p></div></div>
    {hasOver ? <Pick key={`${session?.user.id}:${cycleId}:${pickInnings}:${pickOver}`} cycleId={cycleId} innings={pickInnings} over={pickOver} connection={connection} />
      : <p className="muted side-empty">{scorecard ? 'Predictions are closed for this innings.' : 'Waiting for the live scorecard.'}</p>}
  </section>;
}
