import { env } from '@/lib/env';
import { type IpRangeList, normalizeIp, parseIpRangeList } from '@/lib/ip-ranges';
import { type Logger, logger } from '@/lib/logger';

// Overwritten before Better Auth sees the request, so its rate limiter cannot be spoofed.
export const CLIENT_IP_HEADER = 'x-shortener-client-ip';

/** Slice of Bun's `Server` (null under `app.handle` in tests). */
export interface RequestIpSource {
  requestIP(request: Request): { address: string } | null;
}

const trustedProxies: IpRangeList = parseIpRangeList(env.TRUSTED_PROXIES);

// Some proxies append the port: `1.2.3.4:5678`, `[::1]:5678`.
function stripPort(entry: string): string {
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(entry);
  if (bracketed?.[1]) return bracketed[1];
  const v4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(entry);
  return v4WithPort?.[1] ?? entry;
}

// X-Forwarded-For counts only from a trusted peer; the right-most untrusted hop is the client.
export function resolveClientIp(
  peer: string | null,
  forwardedFor: string | null,
  trusted: IpRangeList,
): string | null {
  const peerIp = peer ? normalizeIp(peer) : null;
  if (!peerIp || !forwardedFor || !trusted.contains(peerIp)) return peerIp;

  // Entries left of the client are client-written; a malformed hop stops the walk.
  const hops = forwardedFor.split(',');
  let candidate = peerIp;
  for (let index = hops.length - 1; index >= 0; index--) {
    const hop = normalizeIp(stripPort(hops[index]?.trim() ?? ''));
    if (!hop) break;
    candidate = hop;
    if (!trusted.contains(hop)) return hop;
  }
  return candidate;
}

// Warn once: a misconfigured proxy shows up without flooding logs when clients forge the header.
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

export function isTrustedPeer(
  request: Request,
  server: RequestIpSource | null | undefined,
): boolean {
  const peer = peerAddress(request, server);
  return peer !== null && trustedProxies.contains(peer);
}

/** The only place that reads X-Forwarded-For: every caller must go through here. */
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

export function withClientIpHeader(request: Request, ip: string | null): Request {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  return new Request(request, { headers });
}
