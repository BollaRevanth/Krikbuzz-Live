import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronRight, Database, Mic, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchStreamContext.jsx';
import { api } from '../services/api.js';
import { canDictate, dictate } from '../services/voice.js';

export function AskMatch() {
  const { session, setAuthOpen } = useAuth();
  const { connection } = useMatch();
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const microphone = useRef(null);

  useEffect(() => () => {
    const recognition = microphone.current;
    if (recognition) {
      recognition.onresult = recognition.onerror = recognition.onend = null;
      recognition.abort();
    }
  }, []);

  async function ask(text) {
    if (busy || connection !== 'live' || text.length < 2) return;
    if (!session) {
      setQuestion(text);
      return setAuthOpen(true);
    }
    setQuestion(text);
    setBusy(true);
    setError('');
    setReply(null);
    try {
      setReply(await api('/matches/demo/ask', { method: 'POST', body: { question: text }, token: session.token }));
    } catch (err) {
      if (err.status === 401) setAuthOpen(true);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function listen() {
    if (listening) return microphone.current?.stop();
    setError('');
    try {
      microphone.current = dictate(value => setQuestion(value.slice(0, 300)), () => {
        microphone.current = null;
        setListening(false);
      }, error => {
        setError(error === 'not-allowed' || error === 'service-not-allowed'
          ? 'Microphone access was denied. You can type your question.'
          : 'Could not capture speech. You can type your question.');
      });
      setListening(Boolean(microphone.current));
    } catch {
      setError('Could not start the microphone. You can type your question.');
    }
  }

  return <section className="panel side-panel ask-panel" aria-label="Ask the match">
    <div className="panel-heading"><span className="section-icon violet"><Sparkles size={19} /></span><div><h2>Ask the match</h2><p>Answers grounded in the scorecard</p></div></div>
    <div className="ask-examples">{['What’s the current run rate?', 'Who has scored the most runs?'].map(text => <button key={text} type="button" disabled={busy || connection !== 'live'} onClick={() => ask(text)}>{text}<ChevronRight size={15} /></button>)}</div>
    <form onSubmit={event => { event.preventDefault(); void ask(question.trim()); }}>
      <div className="input-action ask-input">
        <input value={question} onChange={event => setQuestion(event.target.value)} placeholder="Ask about this match…" aria-label="Question about the match" maxLength={300} />
        {canDictate() && <button type="button" className={`button ghost icon-button ${listening ? 'listening' : ''}`} aria-pressed={listening} aria-label={listening ? 'Stop dictation' : 'Dictate question'} disabled={!listening && connection !== 'live'} onClick={listen}><Mic size={15} /></button>}
        <button className="button ask-submit icon-button" aria-label="Ask question" disabled={busy || question.trim().length < 2 || connection !== 'live'}><ArrowUp size={17} /></button>
      </div>
    </form>
    {busy && <p className="muted ask-status" role="status">Checking the scorecard…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {reply && <div className="ask-answer" aria-live="polite"><p>{reply.answer}</p>{reply.sources.length > 0 && <details><summary><Database size={13} /> Match data used</summary><ul>{reply.sources.map((source, i) => <li key={i}>{source.stat} · innings {source.innings} · match {source.cycleId}</li>)}</ul></details>}</div>}
  </section>;
}
