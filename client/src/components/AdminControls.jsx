import { useState } from 'react';
import { Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchStreamContext.jsx';
import { api } from '../services/api.js';
import { SystemTelemetry } from './SystemTelemetry.jsx';

export function AdminControls() {
  const { session, setAuthOpen } = useAuth();
  const { simulatorRunning, connection } = useMatch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (session?.user.role !== 'admin') return null;

  async function action(name) {
    setBusy(true);
    setError('');
    try {
      await api('/matches/demo/simulate', { method: 'POST', token: session.token, body: { action: name } });
    } catch (err) {
      if (err.status === 401) setAuthOpen(true);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel side-panel">
    <div className="panel-heading"><span className="section-icon orange"><SlidersHorizontal size={18} /></span><div><h2>Simulator</h2><p>Match admin controls</p></div></div>
    <div className="admin-actions">
      <button className="button outline" disabled={busy || connection !== 'live'} onClick={() => action(simulatorRunning ? 'stop' : 'start')}>{simulatorRunning ? <Pause size={15} /> : <Play size={15} />}{simulatorRunning ? 'Pause' : 'Resume'}</button>
      <button className="button outline" disabled={busy || connection !== 'live'} onClick={() => action('ball')}>Bowl a ball</button>
      <button className="button outline" disabled={busy || connection !== 'live'} onClick={() => action('reset')}><RotateCcw size={14} /> Reset</button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <SystemTelemetry key={session.token} token={session.token} connection={connection} />
  </section>;
}
