import { useSyncExternalStore } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

// Keep in sync with public/theme-init.js, which applies the theme before first paint.
const STORAGE_KEY = 'theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function isPreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

function readStoredPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isPreference(stored) ? stored : 'system';
  } catch {
    // Storage may be blocked (privacy mode): behave as if nothing was saved.
    return 'system';
  }
}

function resolve(preference: ThemePreference): ResolvedTheme {
  if (preference !== 'system') return preference;
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

// In-memory copy so the preference still works for this page when storage is unavailable.
let preference: ThemePreference = readStoredPreference();
let resolvedTheme: ResolvedTheme = resolve(preference);
const listeners = new Set<() => void>();

function sync(): void {
  resolvedTheme = resolve(preference);
  document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  // Another tab changed the preference.
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  preference = readStoredPreference();
  sync();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.matchMedia(DARK_QUERY).addEventListener('change', sync);
    window.addEventListener('storage', onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.matchMedia(DARK_QUERY).removeEventListener('change', sync);
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function setThemePreference(next: ThemePreference): void {
  preference = next;
  try {
    if (next === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Not persisted; still applied in memory for the current page.
  }
  sync();
}

function toggleTheme(): void {
  setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark');
}

/**
 * Light/dark theme stored in localStorage, following prefers-color-scheme while the preference is
 * 'system'. Styling relies only on the `.dark` class on <html>.
 */
export function useTheme() {
  const currentPreference = useSyncExternalStore(subscribe, () => preference);
  const currentResolved = useSyncExternalStore(subscribe, () => resolvedTheme);

  return {
    preference: currentPreference,
    resolvedTheme: currentResolved,
    setPreference: setThemePreference,
    toggle: toggleTheme,
  } as const;
}
