import { useEffect, useRef, useState } from 'react';
import { Activity, Bell, BellRing, CircleHelp, ClipboardList, Download, LogOut, MessageSquare, Radio, Sparkles, Trophy, UserRound, WifiOff } from 'lucide-react';
import { useAuth } from './context/AuthContext.jsx';
import { useMatch } from './context/MatchStreamContext.jsx';
import { canNotify } from './services/notifications.js';
import { AdminControls } from './components/AdminControls.jsx';
import { AskMatch } from './components/AskMatch.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { AuthToasts } from './components/AuthToasts.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { FanChat } from './components/FanChat.jsx';
import { Leaderboard } from './components/Leaderboard.jsx';
import { PredictionsPanel } from './components/PredictionsPanel.jsx';
import { Scoreboard } from './components/Scoreboard.jsx';
import { Scorecard } from './components/Scorecard.jsx';
import { SignOutDialog } from './components/SignOutDialog.jsx';
import { ThemeToggle } from './components/ThemeToggle.jsx';

const views = [
  { id: 'commentary', text: 'Commentary', icon: Activity, component: BallFeed },
  { id: 'scorecard', text: 'Scorecard', icon: ClipboardList, component: Scorecard },
  { id: 'leaderboard', text: 'Leaderboard', icon: Trophy, component: Leaderboard },
  { id: 'chat', text: 'Fan chat', icon: MessageSquare, component: FanChat },
];

function Brand() {
  return <span className="brand"><img src="/icons/icon-192.png" width="31" height="31" alt="" /><span>Krikbuzz<span className="brand-live"> Live</span></span></span>;
}

function WicketAlerts({ alerts, changeAlerts }) {
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (alerts) {
      changeAlerts(false);
      setNotice('');
      return;
    }
    if (!canNotify()) return setNotice('Wicket alerts require a supported browser and a secure connection.');
    if (Notification.permission === 'denied') return setNotice('Allow notifications for this site in your browser settings.');
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      changeAlerts(permission === 'granted');
      setNotice(permission === 'granted' ? '' : 'Allow notifications in your browser to receive alerts.');
    } catch {
      setNotice('Wicket alerts are unavailable in this browser.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="button ghost icon-button alert-button" aria-label="Wicket alerts" title="Wicket alerts" popoverTarget="wicket-alerts">
      {alerts ? <BellRing size={19} /> : <Bell size={19} />}<span className={`alert-dot${alerts ? ' enabled' : ''}`} />
    </button>
    <div className="alert-popover" id="wicket-alerts" popover="auto" aria-labelledby="wicket-alerts-heading">
      <h2 id="wicket-alerts-heading">Wicket alerts</h2>
      <p>Get a browser notification when a wicket falls.</p>
      <button className={`button ${alerts ? 'outline' : 'primary'} full`} type="button" disabled={busy} onClick={toggle}>
        {busy ? 'Waiting for permission…' : alerts ? 'Turn off alerts' : 'Enable alerts'}
      </button>
      {notice && <p role="status">{notice}</p>}
    </div>
  </>;
}

export function App() {
  const { session, setAuthOpen, signOut } = useAuth();
  const { connection, alerts, changeAlerts, loadError, scorecard } = useMatch();
  const [view, setView] = useState('commentary');
  const [notice, setNotice] = useState('');
  const [installer, setInstaller] = useState(null);
  const tabs = useRef(null);
  const ask = useRef(null);
  const accountButton = useRef(null);
  const signOutDialog = useRef(null);
  const CurrentView = views.find(entry => entry.id === view).component;

  useEffect(() => {
    function prepare(event) {
      event.preventDefault();
      setInstaller(event);
    }
    function installed() { setInstaller(null); }
    addEventListener('beforeinstallprompt', prepare);
    addEventListener('appinstalled', installed);
    return () => {
      removeEventListener('beforeinstallprompt', prepare);
      removeEventListener('appinstalled', installed);
    };
  }, []);

  async function install() {
    try {
      await installer.prompt();
      const { outcome } = await installer.userChoice;
      if (outcome === 'accepted') setNotice('Krikbuzz Live is ready to install.');
    } catch {
      setNotice('Installation is unavailable in this browser.');
    } finally {
      setInstaller(null);
    }
  }

  function navigate(id, scroll = true) {
    setView(id);
    if (scroll) tabs.current?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
  }

  function scrollBehavior() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  }

  function focusAsk() {
    ask.current?.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    ask.current?.querySelector('input')?.focus({ preventScroll: true });
  }

  function onTabKey(event, index) {
    const next = { ArrowRight: (index + 1) % views.length, ArrowLeft: (index + views.length - 1) % views.length, Home: 0, End: views.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setView(views[next].id);
    document.getElementById(`tab-${views[next].id}`).focus();
  }

  return <>
    <header className="site-header">
      <div className="site-bar frame">
        <a href="/" className="brand-link" aria-label="Krikbuzz Live home" onClick={event => { event.preventDefault(); setView('commentary'); window.scrollTo({ top: 0, behavior: scrollBehavior() }); }}><Brand /></a>
        <nav className="site-nav" aria-label="Primary navigation">
          <button onClick={() => navigate('commentary')}><Radio size={16} /> Match centre</button>
        </nav>
        <div className="site-actions">
          <ThemeToggle />
          <WicketAlerts alerts={alerts} changeAlerts={changeAlerts} />
          {session ? <button ref={accountButton} className="button outline sign-in" onClick={() => signOutDialog.current.showModal()} aria-label="Sign out" aria-haspopup="dialog" title="Sign out"><LogOut size={16} /> <span>{session.user.name.split(' ')[0]}</span></button>
            : <button ref={accountButton} className="button primary sign-in" onClick={() => setAuthOpen(true)}><UserRound size={15} /> <span>Sign in</span></button>}
        </div>
      </div>
    </header>
    <main className="frame main">
      <div className="intro">
        <div><div className="eyebrow"><span className="eyebrow-line" /> CRICKET LIVE</div><h1>Match centre<span>.</span></h1><p>Live scores, ball-by-ball updates and fan predictions.</p></div>
        <div className="intro-actions">
          {installer && <button className="button outline install-button" onClick={install}><Download size={16} /> Install app</button>}
          <button className="button ask-shortcut" onClick={focusAsk}><Sparkles size={16} /> Ask the Match</button>
          <div className={`connection ${connection}`} role="status">{connection === 'offline' ? <WifiOff size={14} /> : <span className="connection-dot" />}{connection === 'live' ? 'Live connection' : connection === 'offline' ? 'Offline scorecard' : 'Connecting'}</div>
          {notice && <p className="install-status" role="status">{notice}</p>}
        </div>
      </div>
      {connection === 'offline' && <div className="notice offline-notice">
        <WifiOff size={16} aria-hidden="true" />
        <span>{scorecard ? 'Showing the last saved scorecard. Live updates will resume when you reconnect.' : 'Connect to load and save the scorecard for offline viewing.'}</span>
      </div>}
      {loadError && !scorecard && <div className="notice" role="status">{loadError}</div>}
      <Scoreboard />
      <div className="dashboard">
        <div className="dashboard-main">
          <div className="view-tabs" role="tablist" aria-label="Match views" ref={tabs}>
            {views.map(({ id, text, icon: Icon }, index) => <button key={id} id={`tab-${id}`} role="tab" aria-selected={view === id} aria-controls={`panel-${id}`} tabIndex={view === id ? 0 : -1} type="button" onKeyDown={event => onTabKey(event, index)} onClick={() => navigate(id, false)}><Icon size={17} />{text}</button>)}
          </div>
          <div role="tabpanel" id={`panel-${view}`} aria-labelledby={`tab-${view}`}><CurrentView /></div>
        </div>
        <aside className="dashboard-aside" aria-label="Match activities">
          <div ref={ask}><AskMatch /></div>
          <PredictionsPanel />
          <AdminControls />
        </aside>
      </div>
      <footer className="site-footer"><Brand /><span>Simulated cricket · T5 format</span><button className="text-button" onClick={focusAsk}><CircleHelp size={15} /> Ask the match</button></footer>
    </main>
    <AuthModal />
    <SignOutDialog dialogRef={signOutDialog} onConfirm={signOut} onClose={() => accountButton.current?.focus({ preventScroll: true })} />
    <AuthToasts />
  </>;
}
