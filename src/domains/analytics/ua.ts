import Bowser from 'bowser';

export interface UaInfo {
  browser: string | null;
  os: string | null;
  /** desktop, mobile, tablet, tv, bot (as reported by bowser's platform type) */
  device: string | null;
}

const EMPTY: UaInfo = { browser: null, os: null, device: null };

/** Bowser reports unknown fields as `''` or `undefined`; both become null ("unknown" downstream). */
function orNull(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function parseUserAgent(userAgent: string | null): UaInfo {
  if (!userAgent) return EMPTY;
  const result = Bowser.parse(userAgent);
  const browser = orNull(result.browser.name);
  const os = orNull(result.os.name);
  // Some desktop UAs leave platform.type empty; only infer desktop when the UA looked real.
  const device = orNull(result.platform.type) ?? (browser || os ? 'desktop' : null);
  return { browser, os, device };
}
