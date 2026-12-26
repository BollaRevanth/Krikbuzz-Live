import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../services/useTheme.js';

export function ThemeToggle() {
  const { dark, toggle } = useTheme();
  return <button type="button" className="button ghost icon-button theme-toggle" aria-label="Dark mode"
    aria-pressed={dark} title={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggle}>
    <Sun className="theme-sun" size={19} aria-hidden="true" />
    <Moon className="theme-moon" size={19} aria-hidden="true" />
  </button>;
}
