import { env } from '@/lib/env';
import { type IpRangeList, normalizeIp, parseIpRangeList } from '@/lib/ip-ranges';
import { type Logger, logger } from '@/lib/logger';

/**
 * Header the server sets (overwriting any client value) before handing requests to Better Auth,
 * so its rate limiter keys on the resolved client IP instead of a spoofable X-Forwarded-For.
 */
export const CLIENT_IP_HEADER = 'x-shortener-client-ip';

/** Structural slice of Bun's `Server` (null when driven via `app.handle` in tests). */
export interface RequestIpSource {
  requestIP(request: Request): { address: string } | null;
}

/** Validated at startup by env.schema.ts, so parsing cannot throw here. */
const trustedProxies: IpRangeList = parseIpRangeList(env.TRUSTED_PROXIES);

/** `1.2.3.4:5678` and `[::1]:5678` (some proxies append the port) -> bare address. */
function stripPort(entry: string): string {
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(entry);
  if (bracketed?.[1]) return bracketed[1];
  const v4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(entry);
  return v4WithPort?.[1] ?? entry;
}

/**
 * Pure resolution of the client address:
 * - peer not a trusted proxy (or no peer): the peer itself; X-Forwarded-For is ignored because
 *   anyone can send it.
 * - peer trusted: walk X-Forwarded-For from the right (each proxy appends the address it saw),
 *   skipping trusted hops; the first untrusted one is the client. Entries left of it were written
 *   by the client and are never used. A malformed entry stops the walk at the last good hop.
 */
export function resolveClientIp(
  peer: string | null,
  forwardedFor: string | null,
  trusted: IpRangeList,
): string | null {
  const peerIp = peer ? normalizeIp(peer) : null;
  if (!peerIp || !forwardedFor || !trusted.contains(peerIp)) return peerIp;

  const hops = forwardedFor.split(',');
  let candidate = peerIp;
  for (let index = hops.length - 1; index >= 0; index--) {
    const hop = normalizeIp(stripPort(hops[index]?.trim() ?? ''));
    if (!hop) break;
    candidate = hop;
    if (!trusted.contains(hop)) return hop;
  }
  // Every hop is a trusted proxy: the left-most one is the closest thing to a client.
  return candidate;
}

/**
 * Logs a single warning per process the first time X-Forwarded-For arrives from a peer outside
 * TRUSTED_PROXIES. Behind a misconfigured proxy every visitor then shares the proxy's IP (one
 * rate-limit bucket, no geo analytics); once is enough to spot it without flooding the logs when
 * clients forge the header.
 */
export function createUntrustedForwardWarning(log: Pick<Logger, 'warn'>): (peer: string) => void {
  let warned = false;
  return (peer) => {
    if (warned) return;
    warned = true;
    log.warn('X-Forwarded-For ignored: the peer is not in TRUSTED_PROXIES', {
      peer,
      hint: 'If this is your reverse proxy, add its address to TRUSTED_PROXIES (see README)',
    });
  };
}

const warnUntrustedForward =
  env.NODE_ENV === 'production' ? createUntrustedForwardWarning(logger) : () => {};

function peerAddress(request: Request, server: RequestIpSource | null | undefined): string | null {
  return server?.requestIP(request)?.address ?? null;
}

/** True when the socket peer is one of TRUSTED_PROXIES (its forwarding headers are believed). */
export function isTrustedPeer(
  request: Request,
  server: RequestIpSource | null | undefined,
): boolean {
  const peer = peerAddress(request, server);
  return peer !== null && trustedProxies.contains(peer);
}

/**
 * Client IP for rate limiting, click analytics and logs. The only place that reads
 * X-Forwarded-For: every caller must go through here.
 */
export function getClientIp(
  request: Request,
  server: RequestIpSource | null | undefined,
): string | null {
  const peer = peerAddress(request, server);
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (peer !== null && forwardedFor !== null && !trustedProxies.contains(peer)) {
    warnUntrustedForward(normalizeIp(peer) ?? peer);
  }
  return resolveClientIp(peer, forwardedFor, trustedProxies);
}

/** Copy of `request` whose CLIENT_IP_HEADER holds the resolved client IP (or nothing). */
export function withClientIpHeader(request: Request, ip: string | null): Request {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  return new Request(request, { headers });
}
