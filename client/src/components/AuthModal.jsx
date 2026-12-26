import { useEffect, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

const demoRoles = [['fan', 'Demo Fan'], ['admin', 'Demo Admin']];

export function AuthModal() {
  const { authOpen, setAuthOpen, authenticate } = useAuth();
  const [mode, setMode] = useState('login');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [demoLoginEnabled, setDemoLoginEnabled] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    const dialog = box.current;
    if (authOpen && !dialog.open) dialog.showModal();
    if (!authOpen && dialog.open) dialog.close();
  }, [authOpen]);

  useEffect(() => {
    if (!authOpen) return;
    const controller = new AbortController();
    api('/auth/config', { signal: controller.signal }).then(config => {
      if (!controller.signal.aborted) setDemoLoginEnabled(config.demoLoginEnabled === true);
    }).catch(() => {
      if (!controller.signal.aborted) setDemoLoginEnabled(false);
    });
    return () => controller.abort();
  }, [authOpen]);

  async function signIn(action, fields, form) {
    setBusy(fields.role ?? action);
    setError(null);
    try {
      await authenticate(action, fields);
      (form ?? box.current?.querySelector('form'))?.reset();
    } catch (err) {
      setError({ demo: action === 'demo', message: err.message });
    } finally {
      setBusy(null);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    void signIn(mode, Object.fromEntries(new FormData(form)), form);
  }

  return <dialog ref={box} className="auth-dialog" aria-labelledby="auth-title" onClose={() => { setAuthOpen(false); setDemoLoginEnabled(false); setMode('login'); setError(null); }} onClick={event => { if (event.target === box.current) box.current.close(); }}>
    <section>
      <button type="button" className="button ghost icon-button dialog-close" aria-label="Close sign-in" onClick={() => box.current.close()}><X size={20} /></button>
      <h2 id="auth-title">{mode === 'login' ? 'Sign in' : 'Create your account'}</h2>
      <p>Join the conversation and make your over predictions.</p>
      <form key={mode} onSubmit={submit}>
        {mode === 'register' && <label>Name<input name="name" required maxLength={80} autoComplete="nickname" /></label>}
        <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
        <label>Password<input name="password" type="password" minLength={mode === 'register' ? 6 : undefined} maxLength={72} required autoComplete={mode === 'register' ? 'new-password' : 'current-password'} /></label>
        {error && !error.demo && <p className="form-error" role="alert">{error.message}</p>}
        <button className="button primary full" disabled={Boolean(busy)}>{busy === mode ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Sign up'} <ArrowRight size={16} /></button>
      </form>
      <button className="text-button" type="button" disabled={Boolean(busy)} onClick={() => { setError(null); setMode(mode === 'login' ? 'register' : 'login'); }}>{mode === 'login' ? 'Create an account' : 'Already have an account? Sign in'}</button>
      {mode === 'login' && demoLoginEnabled && <div className="demo-access" role="group" aria-labelledby="demo-access-label">
        <div className="demo-divider" id="demo-access-label">Quick demo access</div>
        <div className="demo-actions">
          {demoRoles.map(([role, label]) => <button key={role} className="button outline" type="button" disabled={Boolean(busy)} aria-busy={busy === role} onClick={() => void signIn('demo', { role })}>{busy === role ? 'Signing in…' : label}</button>)}
        </div>
        {error?.demo && <p className="form-error" role="alert">{error.message}</p>}
      </div>}
    </section>
  </dialog>;
}
