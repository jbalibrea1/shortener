import { UAParser } from 'ua-parser-js';

export interface UaInfo {
  browser: string | null;
  os: string | null;
  /** mobile, tablet, desktop, console, smarttv, wearable, xr, embedded */
  device: string | null;
}

export function parseUserAgent(userAgent: string | null): UaInfo {
  if (!userAgent) return { browser: null, os: null, device: null };
  const result = UAParser(userAgent);
  const browser = result.browser.name ?? null;
  const os = result.os.name ?? null;
  // ua-parser leaves device.type empty for desktops; only infer it when the UA looked real.
  const device = result.device.type ?? (browser || os ? 'desktop' : null);
  return { browser, os, device };
}
