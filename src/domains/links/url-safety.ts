import ipaddr from 'ipaddr.js';
import { MAX_URL_LENGTH, type UrlCheck } from '@/domains/links/url-rules.shared';

// Server-only (ipaddr.js): the client imports the constants from url-rules.shared.ts.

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
