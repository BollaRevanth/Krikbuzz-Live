import { useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { useMatch } from '../context/MatchStreamContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

export function FanChat() {
  const { chat, connection } = useMatch();
  const { session, setAuthOpen } = useAuth();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!session) return setAuthOpen(true);
    const message = text.trim();
    if (!message) return;
    setBusy(true);
    setError('');
    try {
      await api('/matches/demo/chat', { method: 'POST', token: session.token, body: { text: message } });
      setText('');
    } catch (err) {
      if (err.status === 401) setAuthOpen(true);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel" aria-label="Fan chat">
    <div className="panel-heading"><span className="section-icon orange"><MessageSquare size={19} /></span><div><h2>Fan chat</h2><p>Follow the match with other fans</p></div></div>
    {chat.length ? <ol className="chat-list" aria-label="Chat messages" tabIndex={0}>{[...chat].reverse().map(message => <li key={message.id}>
      <span className="avatar">{message.name.slice(0, 1).toUpperCase()}</span>
      <div><strong>{message.name}</strong><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time><p>{message.text}</p></div>
    </li>)}</ol> : <div className="empty-state"><MessageSquare size={26} /><strong>Start the conversation</strong><p>Share what you think of the match so far.</p></div>}
    <form className="chat-form" onSubmit={submit}>
      <div className="input-action"><input aria-label="Chat message" maxLength={500} value={text} onChange={event => setText(event.target.value)} placeholder="Write a message…" /><button className="button primary icon-button" aria-label="Send message" disabled={busy || connection !== 'live' || !text.trim()}><Send size={17} /></button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  </section>;
}
