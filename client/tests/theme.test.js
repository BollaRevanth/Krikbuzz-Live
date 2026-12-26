import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const boot = html.match(/<script id="theme-bootstrap">([\s\S]*?)<\/script>/)[1];

it.each([
  ['light', true, 'light'], ['dark', false, 'dark'], [null, true, 'dark'],
  ['invalid', false, 'light'], ['blocked', true, 'dark'],
])('paints with preference %s and system dark %s before the client starts', (stored, systemDark, expected) => {
  const style = {};
  const meta = {};
  const classes = new Set();
  runInNewContext(boot, {
    localStorage: { getItem(key) {
      expect(key).toBe('krikbuzz-theme');
      if (stored === 'blocked') throw new Error('Storage is blocked');
      return stored;
    } },
    window: { matchMedia: () => ({ matches: systemDark }) },
    document: { documentElement: { style, classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) } }, querySelector: () => meta },
  });
  expect(classes.has('dark')).toBe(expected === 'dark');
  expect(style.colorScheme).toBe(expected);
  expect(meta.content).toBe(expected === 'dark' ? '#0b0e13' : '#f7f7f2');
  expect(style.backgroundColor).toBe(meta.content);
});
