import ipaddr from 'ipaddr.js';

export const MAX_URL_LENGTH = 2048;

export const URL_REJECTIONS = [
  'invalid',
  'too_long',
  'protocol',
  'credentials',
  'own_domain',
  'private_address',
  'local_hostname',
] as const;

export type UrlRejection = (typeof URL_REJECTIONS)[number];

export type UrlCheck = { ok: true; url: string } | { ok: false; reason: UrlRejection };

export const URL_REJECTION_MESSAGES: Record<UrlRejection, string> = {
  invalid: 'Enter a valid URL',
  too_long: `URL must be at most ${MAX_URL_LENGTH} characters`,
  protocol: 'Only http and https URLs are allowed',
  credentials: 'URLs with a username or password are not allowed',
  own_domain: 'Links to this site cannot be shortened',
  private_address: 'Links to private or local addresses are not allowed',
  local_hostname: 'Links to local hostnames are not allowed',
};

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * True for addresses reachable on the public internet. Everything ipaddr.js does not classify
 * as plain `unicast` (private, loopback, link-local incl. 169.254.169.254, CGNAT, unique-local,
 * multicast, reserved, documentation...) is rejected. IPv4-mapped IPv6 is checked as IPv4.
 */
export function isPublicIp(address: string): boolean {
  const raw = address.startsWith('[') && address.endsWith(']') ? address.slice(1, -1) : address;
  if (!ipaddr.isValid(raw)) return false;
  // process() unwraps IPv4-mapped IPv6 (::ffff:10.0.0.1) so it is classified as IPv4.
  return ipaddr.process(raw).range() === 'unicast';
}

/** True if `hostname` is an IPv4/IPv6 literal (brackets allowed) rather than a DNS name. */
export function isIpLiteral(hostname: string): boolean {
  const raw = hostname.startsWith('[') ? hostname.slice(1, -1) : hostname;
  return ipaddr.isValid(raw);
}

function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, '');
}

function isLocalHostname(hostname: string): boolean {
  // Single-label names (`intranet`, `localhost`) only resolve on private networks.
  return hostname === 'localhost' || hostname.endsWith('.localhost') || !hostname.includes('.');
}

export interface UrlSafetyOptions {
  /** Hostnames that belong to this app (short links pointing at it would loop or phish). */
  blockedHosts: readonly string[];
}

/**
 * Validates and normalizes a destination URL. Pure and synchronous: DNS-based checks happen
 * later, when (and only when) the server itself fetches the URL (see metadata.ts).
 */
export function checkDestinationUrl(input: string, options: UrlSafetyOptions): UrlCheck {
  const trimmed = input.trim();
  if (trimmed.length > MAX_URL_LENGTH) return { ok: false, reason: 'too_long' };
  if (!URL.canParse(trimmed)) return { ok: false, reason: 'invalid' };

  const url = new URL(trimmed);
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return { ok: false, reason: 'protocol' };
  if (url.username || url.password) return { ok: false, reason: 'credentials' };

  const host = normalizeHost(url.hostname);
  if (!host) return { ok: false, reason: 'invalid' };

  const blocked = options.blockedHosts.map(normalizeHost);
  if (blocked.includes(host)) return { ok: false, reason: 'own_domain' };

  if (isIpLiteral(host)) {
    if (!isPublicIp(host)) return { ok: false, reason: 'private_address' };
  } else if (isLocalHostname(host)) {
    return { ok: false, reason: 'local_hostname' };
  }

  const normalized = url.href;
  if (normalized.length > MAX_URL_LENGTH) return { ok: false, reason: 'too_long' };
  return { ok: true, url: normalized };
}
