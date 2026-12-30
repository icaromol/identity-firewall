// Light, dark or whatever the system says, shared by the popup and the Dashboard.
// Kept in localStorage: a display preference, read before the first paint.
export type ThemeMode = 'auto' | 'light' | 'dark';

const KEY = 'theme';
const NEXT: Record<ThemeMode, ThemeMode> = { auto: 'light', light: 'dark', dark: 'auto' };

export function themeMode(): ThemeMode {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'auto';
}

function apply(): void {
  const mode = themeMode();
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = mode === 'auto' ? (dark ? 'dark' : 'light') : mode;
}

export function nextThemeMode(): ThemeMode {
  const mode = NEXT[themeMode()];
  localStorage.setItem(KEY, mode);
  apply();
  return mode;
}

export function initTheme(): void {
  apply();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
  // The popup and an open Dashboard follow each other.
  window.addEventListener('storage', apply);
}
