import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

const key = 'krikbuzz-theme';
const schemeQuery = '(prefers-color-scheme: dark)';
const motionQuery = '(prefers-reduced-motion: reduce)';
const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';

function preference() {
  try {
    const value = localStorage.getItem(key);
    if (value === 'dark' || value === 'light') return value;
  } catch { /* The operating system theme still works with storage blocked. */ }
  return null;
}

export function useTheme() {
  const root = document.documentElement;
  const [dark, setDark] = useState(() => root.classList.contains('dark'));
  const explicit = useRef(preference());
  const reveal = useRef(null);
  const timer = useRef(null);
  const frame = useRef(null);

  function apply(next, animate = false) {
    cancelAnimationFrame(frame.current);
    root.classList.toggle('theme-instant', !animate);
    root.classList.toggle('dark', next);
    root.style.colorScheme = next ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]').content = next ? '#0b0e13' : '#f7f7f2';
    setDark(next);
    if (!animate) {
      frame.current = requestAnimationFrame(() => {
        frame.current = requestAnimationFrame(() => root.classList.remove('theme-instant'));
      });
    }
  }

  useLayoutEffect(() => {
    root.style.removeProperty('background-color');
  }, [root]);

  useEffect(() => {
    const system = window.matchMedia(schemeQuery);
    function sync() { apply(explicit.current ? explicit.current === 'dark' : system.matches); }
    function deviceChanged() { if (!explicit.current) sync(); }
    function storageChanged(event) {
      if (event.key === key || event.key === null) {
        explicit.current = preference();
        sync();
      }
    }
    system.addEventListener('change', deviceChanged);
    window.addEventListener('storage', storageChanged);
    return () => {
      system.removeEventListener('change', deviceChanged);
      window.removeEventListener('storage', storageChanged);
      clearTimeout(timer.current);
      cancelAnimationFrame(frame.current);
      reveal.current?.skipTransition();
      root.classList.remove('theme-instant', 'theme-revealing', 'theme-transitioning');
    };
  }, [root]);

  function toggle(event) {
    if (reveal.current) return;
    const next = !root.classList.contains('dark');
    const choice = next ? 'dark' : 'light';
    explicit.current = choice;
    try { localStorage.setItem(key, choice); } catch { /* Keep the current tab usable. */ }

    if (window.matchMedia(motionQuery).matches) {
      apply(next);
    } else if (document.startViewTransition) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const x = event.detail ? event.clientX : bounds.left + bounds.width / 2;
      const y = event.detail ? event.clientY : bounds.top + bounds.height / 2;
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.classList.add('theme-revealing');
      const transition = document.startViewTransition(() => flushSync(() => apply(next, true)));
      reveal.current = transition;
      void transition.ready.then(() => root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 420, easing, pseudoElement: '::view-transition-new(root)' },
      )).catch(() => {});
      void transition.finished.catch(() => {}).finally(() => {
        root.classList.remove('theme-revealing');
        reveal.current = null;
      });
    } else {
      clearTimeout(timer.current);
      root.classList.add('theme-transitioning');
      // Compute the old colors with the transition enabled before changing tokens.
      getComputedStyle(root).backgroundColor;
      apply(next, true);
      timer.current = setTimeout(() => root.classList.remove('theme-transitioning'), 280);
    }
  }

  return { dark, toggle };
}
