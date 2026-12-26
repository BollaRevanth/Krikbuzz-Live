import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { api, readStorage, writeStorage } from '../services/api.js';

const Auth = createContext(null);
const storageKey = 'krikbuzz:session';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => readStorage(storageKey, null));
  const [authOpen, setAuthOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const nextToast = useRef(0);

  function notify(message) {
    const id = ++nextToast.current;
    setToasts(current => [...current, { id, message }]);
  }

  const dismissToast = useCallback(id => {
    setToasts(current => current.filter(toast => toast.id !== id));
  }, []);

  async function authenticate(action, fields) {
    const result = await api(`/auth/${action}`, { method: 'POST', body: fields });
    writeStorage(storageKey, result);
    setSession(result);
    setAuthOpen(false);
    notify(action === 'register' ? `Welcome to Krikbuzz Live, ${result.user.name}!` : `Welcome back, ${result.user.name}!`);
  }

  function signOut() {
    writeStorage(storageKey, null);
    setSession(null);
    notify('Signed out successfully.');
  }

  return <Auth.Provider value={{ session, authOpen, setAuthOpen, authenticate, signOut, toasts, dismissToast }}>{children}</Auth.Provider>;
}

export const useAuth = () => useContext(Auth);
