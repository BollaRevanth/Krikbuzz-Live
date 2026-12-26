import { useEffect, useState } from 'react';
import { CircleCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

function Toast({ toast, dismiss }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (hovered || focused) return;
    const timer = setTimeout(() => dismiss(toast.id), 3500);
    return () => clearTimeout(timer);
  }, [toast.id, dismiss, hovered, focused]);

  return <li className="auth-toast" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
    <CircleCheck className="toast-check" size={19} aria-hidden="true" />
    <p>{toast.message}</p>
    <button type="button" className="button ghost icon-button" aria-label="Dismiss notification" onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onClick={() => dismiss(toast.id)}>
      <X size={17} aria-hidden="true" />
    </button>
  </li>;
}

export function AuthToasts() {
  const { toasts, dismissToast } = useAuth();
  const [announcement, setAnnouncement] = useState(null);
  const latest = toasts.at(-1);

  useEffect(() => {
    if (latest) setAnnouncement(current => (current?.id ?? 0) < latest.id ? latest : current);
  }, [latest]);

  return <>
    <div className="sr-only" role="status" aria-atomic="true">{announcement && <span key={announcement.id}>{announcement.message}</span>}</div>
    {toasts.length > 0 && <ul className="auth-toasts" aria-label="Notifications">
      {toasts.map(toast => <Toast key={toast.id} toast={toast} dismiss={dismissToast} />)}
    </ul>}
  </>;
}
