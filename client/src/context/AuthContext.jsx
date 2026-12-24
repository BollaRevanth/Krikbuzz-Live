import { createContext, useContext, useState } from 'react';
import { api, readStorage, writeStorage } from '../services/api.js';

const Auth = createContext(null);
const storageKey = 'krikbuzz:session';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => readStorage(storageKey, null));
  const [authOpen, setAuthOpen] = useState(false);

  async function authenticate(action, fields) {
    const result = await api(`/auth/${action}`, { method: 'POST', body: fields });
    writeStorage(storageKey, result);
    setSession(result);
    setAuthOpen(false);
  }

  function signOut() {
    writeStorage(storageKey, null);
    setSession(null);
  }

  return <Auth.Provider value={{ session, authOpen, setAuthOpen, authenticate, signOut }}>{children}</Auth.Provider>;
}

export const useAuth = () => useContext(Auth);
