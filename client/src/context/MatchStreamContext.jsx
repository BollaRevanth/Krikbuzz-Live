import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { api, readStorage, writeStorage } from '../services/api.js';
import { notifyWicket } from '../services/notifications.js';

const Stream = createContext(null);
const matchId = 'demo';
const cacheKey = 'krikbuzz:match';
const empty = { match: null, cycleId: 0, scorecard: null, balls: [], chat: [], leaderboard: [], summaries: [], latestSeq: 0, eventWatermark: 0 };
const freshCycle = (state, cycleId) => ({ ...state, cycleId, balls: [], chat: [], leaderboard: [], summaries: [] });

function apply(state, event) {
  if (event.type === 'snapshot') {
    const watermark = event.eventId ?? event.eventWatermark;
    if (event.cycleId < state.cycleId || event.latestSeq < state.latestSeq || watermark < state.eventWatermark) return state;
    const balls = new Map((event.cycleId === state.cycleId ? state.balls : []).map(ball => [ball.seq, ball]));
    for (const ball of event.recentBalls) balls.set(ball.seq, ball);
    return {
      ...state, cycleId: event.cycleId, scorecard: event.scorecard,
      balls: [...balls.values()].sort((a, b) => a.seq - b.seq).slice(-100),
      chat: event.recentChat, leaderboard: event.leaderboard, summaries: event.inningsSummaries,
      latestSeq: event.latestSeq, eventWatermark: watermark, simulatorRunning: event.simulatorRunning,
    };
  }
  if (event.cycleId && event.cycleId < state.cycleId) return state;
  if (event.type === 'ball' && event.cycleId === state.cycleId && event.seq <= state.latestSeq) {
    if (state.balls.some(ball => ball.seq === event.seq)) return state;
    return { ...state, balls: [...state.balls, event].sort((a, b) => a.seq - b.seq).slice(-100) };
  }
  if (event.eventId && event.eventId < state.eventWatermark) return state;
  const cycle = event.cycleId > state.cycleId ? freshCycle(state, event.cycleId) : state;
  const current = event.eventId ? { ...cycle, eventWatermark: event.eventId } : cycle;
  switch (event.type) {
    case 'ball':
      if (event.seq <= current.latestSeq) return current;
      return { ...current, latestSeq: event.seq, scorecard: event.scorecard, balls: [...current.balls, event].slice(-100) };
    case 'commentary':
      return { ...current, balls: current.balls.map(ball => ball.seq === event.seq ? { ...ball, commentary: event.commentary } : ball) };
    case 'chat':
      if (current.chat.some(message => message.id === event.message.id)) return current;
      return { ...current, chat: [...current.chat, event.message].slice(-40) };
    case 'leaderboard_update':
      return { ...current, leaderboard: event.leaderboard };
    case 'innings_summary':
      return { ...current, summaries: [...current.summaries.filter(item => item.innings !== event.innings), event].sort((a, b) => a.innings - b.innings) };
    default:
      return current;
  }
}

export function MatchStreamProvider({ children }) {
  const [state, setState] = useState(() => readStorage(cacheKey, empty));
  const current = useRef(state);
  const [connection, setConnection] = useState(() => navigator.onLine ? 'connecting' : 'offline');
  const [alerts, setAlerts] = useState(() => readStorage('krikbuzz:alerts', false));
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const [loadError, setLoadError] = useState('');

  function update(reducer) {
    const next = reducer(current.current);
    if (next === current.current) return;
    current.current = next;
    setState(next);
    writeStorage(cacheKey, next);
  }

  useEffect(() => {
    let disposed = false;
    let socket;
    let timer;
    let retries = 0;
    let opened = false;
    let controller;

    async function metadata(signal) {
      const { matches } = await api('/matches', { signal });
      if (disposed) return;
      const match = matches.find(item => item.id === matchId);
      if (!match) return;
      update(state => ({ ...state, match, scorecard: state.scorecard ?? match.scorecard, simulatorRunning: state.simulatorRunning ?? match.simulatorRunning }));
      setLoadError('');
    }

    function connect() {
      if (disposed) return;
      if (!navigator.onLine) return setConnection('offline');
      clearTimeout(timer);
      setConnection('connecting');
      const url = new URL('/ws', location.origin);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('matchId', matchId);
      const resume = opened && current.current.latestSeq > 0;
      if (resume) url.searchParams.set('since', current.current.latestSeq);
      const ws = new WebSocket(url);
      socket = ws;

      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const getMetadata = () => metadata(signal).catch(error => {
        if (!disposed && error.name !== 'AbortError') setLoadError('Could not load match details. Reconnecting…');
      });
      void getMetadata();

      let refreshing = resume;
      let initialized = false;
      const deferred = [];
      const started = Date.now();
      function ready() {
        initialized = true;
        opened = true;
        retries = 0;
        setConnection('live');
        setLoadError('');
      }
      function receive(event) {
        if (event.type === 'ball' && event.seq > current.current.latestSeq && event.isWicket && alertsRef.current
            && Date.parse(event.createdAt) >= started - 1000) void notifyWicket(event).catch(() => {});
        update(state => apply(state, event));
      }

      ws.onopen = async () => {
        if (disposed || socket !== ws || !resume) return;
        try {
          const fresh = await api(`/matches/${matchId}/state`, { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) });
          if (disposed || socket !== ws || ws.readyState !== WebSocket.OPEN) return;
          if (fresh.latestSeq < current.current.latestSeq || fresh.eventWatermark < current.current.eventWatermark) {
            opened = false;
            return ws.close();
          }
          receive(fresh);
          refreshing = false;
          for (const event of deferred) receive(event);
          deferred.length = 0;
          ready();
        } catch {
          if (!disposed && socket === ws) ws.close();
        }
      };
      ws.onmessage = ({ data }) => {
        if (disposed || socket !== ws) return;
        let event;
        try { event = JSON.parse(data); }
        catch { return ws.close(); }
        if (event.type === 'ping') return ws.send(JSON.stringify({ type: 'pong' }));
        if (refreshing) {
          if (deferred.length >= 500) return ws.close();
          deferred.push(event);
        } else if (!initialized && event.type === 'snapshot') {
          // A new subscription can reach a database restored behind the saved scorecard.
          update(state => {
            const restored = event.latestSeq < state.latestSeq || event.eventWatermark < state.eventWatermark;
            return apply(restored ? { ...empty, match: state.match } : state, event);
          });
          ready();
        } else {
          receive(event);
        }
      };
      ws.onclose = () => {
        if (disposed || socket !== ws) return;
        controller.abort();
        setConnection(navigator.onLine ? 'connecting' : 'offline');
        if (navigator.onLine) timer = setTimeout(connect, Math.min(800 * 2 ** retries++, 10000));
      };
    }

    function offline() {
      clearTimeout(timer);
      setConnection('offline');
      socket?.close();
    }

    function online() {
      if (!socket || socket.readyState > WebSocket.OPEN) connect();
    }

    addEventListener('online', online);
    addEventListener('offline', offline);
    connect();
    return () => {
      disposed = true;
      controller?.abort();
      clearTimeout(timer);
      socket?.close();
      removeEventListener('online', online);
      removeEventListener('offline', offline);
    };
  }, []);

  function changeAlerts(enabled) {
    writeStorage('krikbuzz:alerts', enabled);
    setAlerts(enabled);
  }

  return <Stream.Provider value={{ ...state, connection, alerts, changeAlerts, loadError }}>{children}</Stream.Provider>;
}

export const useMatch = () => useContext(Stream);
