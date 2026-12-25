import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { api } from '../services/api.js';

function Health({ status }) {
  return <span className={`health-badge ${status}`}>{status === 'ok' ? 'Healthy' : status === 'disabled' ? 'Disabled' : 'Unavailable'}</span>;
}

export function SystemTelemetry({ token, connection }) {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (connection === 'offline') return;
    const controller = new AbortController();
    let timer;
    async function refresh() {
      if (!document.hidden) {
        try {
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
          const result = await api('/metrics', { token, signal });
          if (!controller.signal.aborted) {
            setMetrics(result);
            setError('');
          }
        } catch (err) {
          if (!controller.signal.aborted) setError(err.status === 401 ? 'Sign in again to view telemetry.' : 'Telemetry unavailable. Retrying…');
          if (err.status === 401) return;
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(refresh, 8000);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, connection]);

  const lock = metrics?.leaderLock === 'redis' ? (metrics.leader ? 'Leader' : 'Standby')
    : metrics?.leaderLock === 'postgres' ? 'Postgres fallback' : 'Inactive';
  const status = connection === 'offline' ? 'Offline. Showing the last available metrics.' : error;

  return <section className="telemetry" aria-labelledby="telemetry-title">
    <h3 id="telemetry-title"><Activity size={15} aria-hidden="true" /> System Telemetry</h3>
    {status && <p className="muted" role="status">{status}</p>}
    {metrics ? <>
      <dl className="telemetry-grid">
        <div><dt>WebSocket clients</dt><dd>{metrics.wsClients}</dd></div>
        <div><dt>Redis leader lock</dt><dd>{lock}</dd></div>
        <div><dt>Database</dt><dd><Health status={metrics.db} /></dd></div>
        <div><dt>Redis</dt><dd><Health status={metrics.redis} /></dd></div>
      </dl>
      <dl className="provider-counts" aria-label="AI provider counts">
        <div><dt>Gemini</dt><dd>{metrics.geminiCalls}</dd></div>
        <div><dt>Groq</dt><dd>{metrics.groqCalls}</dd></div>
        <div><dt>Fallback</dt><dd>{metrics.llmFallbacks}</dd></div>
      </dl>
    </> : !status && <p className="muted" role="status">Loading telemetry…</p>}
  </section>;
}
