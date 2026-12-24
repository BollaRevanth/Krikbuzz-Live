import { useEffect, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export function AuthModal() {
  const { authOpen, setAuthOpen, authenticate } = useAuth();
  const [mode, setMode] = useState('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef(null);

  useEffect(() => {
    const dialog = box.current;
    if (authOpen && !dialog.open) dialog.showModal();
    if (!authOpen && dialog.open) dialog.close();
  }, [authOpen]);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      await authenticate(mode, Object.fromEntries(new FormData(form)));
      form.reset();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={box} className="auth-dialog" aria-labelledby="auth-title" onClose={() => { setAuthOpen(false); setError(''); }} onClick={event => { if (event.target === box.current) box.current.close(); }}>
    <section>
      <button type="button" className="button ghost icon-button dialog-close" aria-label="Close sign-in" onClick={() => box.current.close()}><X size={20} /></button>
      <h2 id="auth-title">{mode === 'login' ? 'Sign in' : 'Create your account'}</h2>
      <p>Join the conversation and make your over predictions.</p>
      <form key={mode} onSubmit={submit}>
        {mode === 'signup' && <label>Name<input name="name" required maxLength={80} autoComplete="nickname" /></label>}
        <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
        <label>Password<input name="password" type="password" minLength={mode === 'signup' ? 6 : undefined} maxLength={72} required autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary full" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Sign up'} <ArrowRight size={16} /></button>
      </form>
      <button className="text-button" type="button" onClick={() => { setError(''); setMode(mode === 'login' ? 'signup' : 'login'); }}>{mode === 'login' ? 'Create an account' : 'Already have an account? Sign in'}</button>
    </section>
  </dialog>;
}
