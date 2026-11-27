// Runs before first paint (blocking, external so a strict CSP without 'unsafe-inline' still works).
// Keep the storage key in sync with src/hooks/use-theme.ts.
(() => {
  let stored = null;
  try {
    stored = window.localStorage.getItem('theme');
  } catch {
    // Storage can be unavailable (privacy mode, blocked cookies): fall back to the system setting.
  }
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = stored === 'dark' || ((stored === null || stored === 'system') && prefersDark);
  document.documentElement.classList.toggle('dark', dark);
})();
