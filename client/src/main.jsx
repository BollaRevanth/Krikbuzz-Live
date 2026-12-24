import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { MatchStreamProvider } from './context/MatchStreamContext.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <AuthProvider>
    <MatchStreamProvider><App /></MatchStreamProvider>
  </AuthProvider>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline scorecard unavailable', error));
}
