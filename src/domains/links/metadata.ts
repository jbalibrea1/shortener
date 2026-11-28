import { lookup as dnsLookup } from 'node:dns/promises';
import { isIpLiteral, isPublicIp } from '@/domains/links/url-safety';

export interface PageMetadata {
  title: string | null;
  description: string | null;
  image: string | null;
}

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 5_000;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_TITLE = 300;
const MAX_DESCRIPTION = 500;
const MAX_IMAGE_URL = 2048;
const USER_AGENT = 'ShortenerBot/1.0 (+link preview)';

export type ResolveHost = (hostname: string) => Promise<string[]>;

/** The slice of Bun's fetch used here (`tls.serverName` is a Bun extension). */
export type MetadataFetch = (url: URL, init: BunFetchRequestInit) => Promise<Response>;

export interface FetchMetadataOptions {
  resolveHost?: ResolveHost;
  fetch?: MetadataFetch;
  timeoutMs?: number;
}

export class UnsafeTargetError extends Error {
  override readonly name = 'UnsafeTargetError';
}

/** The page answered with a non-2xx status (after redirects): the job decides whether to retry. */
export class MetadataHttpError extends Error {
  override readonly name = 'MetadataHttpError';
  readonly status: number;
  /** Seconds from a numeric `Retry-After` header (429/503), null when absent or not numeric. */
  readonly retryAfterSeconds: number | null;

  constructor(status: number, retryAfterSeconds: number | null = null) {
    super(`HTTP ${status}`);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function parseRetryAfter(value: string | null): number | null {
  if (!value || !/^\s*\d+\s*$/.test(value)) return null;
  return Number(value);
}

const defaultResolveHost: ResolveHost = async (hostname) => {
  const records = await dnsLookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
};

/**
 * Throws UnsafeTargetError unless every address `url` resolves to is public; returns the address
 * to connect to (the one that was checked).
 */
async function assertPublicTarget(url: URL, resolveHost: ResolveHost): Promise<string> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeTargetError(`Protocol not allowed: ${url.protocol}`);
  }
  if (url.username || url.password) throw new UnsafeTargetError('Credentials in URL');

  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIpLiteral(host) ? [host] : await resolveHost(host);
  const [first] = addresses;
  if (first === undefined || !addresses.every(isPublicIp)) {
    throw new UnsafeTargetError('Target resolves to a non-public address');
  }
  return first;
}

export interface PinnedRequest {
  /** `url` with its host replaced by the validated IP. */
  url: URL;
  /** Original `host[:port]`, sent as the Host header (null when `url` already was an IP). */
  host: string | null;
  /** SNI and certificate name for https (null for http or IP URLs). */
  serverName: string | null;
}

/**
 * DNS rebinding defence: connect to the address that passed the check instead of letting fetch()
 * resolve the name again (a second lookup could return 127.0.0.1). The original name still
 * travels as the Host header and, for https, as SNI plus the name the certificate is verified
 * against (Bun's `tls.serverName`), so virtual hosts and TLS validation keep working.
 */
export function pinRequest(url: URL, address: string): PinnedRequest {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (isIpLiteral(hostname)) return { url, host: null, serverName: null };

  const pinned = new URL(url);
  pinned.hostname = address.includes(':') ? `[${address}]` : address;
  return {
    url: pinned,
    host: url.host,
    serverName: url.protocol === 'https:' ? hostname : null,
  };
}

async function readCapped(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let received = 0;
  let html = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maxBytes - received;
      const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      received += chunk.byteLength;
      html += decoder.decode(chunk, { stream: true });
      if (received >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return html + decoder.decode();
}

/**
 * Fetches `rawUrl` and extracts preview metadata, defending against SSRF: every hop is resolved
 * and rejected if any address is private/loopback/link-local/metadata, redirects are followed
 * manually (max 3), the whole exchange has a 5 s budget and only text/html up to 1 MB is read.
 * Returns null when the page has nothing to offer (non-HTML, oversized, too many redirects) and
 * throws MetadataHttpError on a non-2xx status, so callers can tell a 503 from a 404.
 *
 * The connection is pinned to the checked address (pinRequest), so a DNS answer that changes
 * between the check and the connect (rebinding) cannot redirect it to an internal host.
 */
export async function fetchPageMetadata(
  rawUrl: string,
  options: FetchMetadataOptions = {},
): Promise<PageMetadata | null> {
  const resolveHost = options.resolveHost ?? defaultResolveHost;
  const doFetch: MetadataFetch = options.fetch ?? fetch;
  const signal = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS);

  let url = new URL(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const pinned = pinRequest(url, await assertPublicTarget(url, resolveHost));

    const response = await doFetch(pinned.url, {
      redirect: 'manual',
      signal,
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml',
        ...(pinned.host ? { host: pinned.host } : {}),
      },
      ...(pinned.serverName ? { tls: { serverName: pinned.serverName } } : {}),
      // Never through an env-configured proxy: it would resolve the name itself.
      proxy: false,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location || !URL.canParse(location, url)) return null;
      url = new URL(location, url);
      continue;
    }

    if (!response.ok) {
      await response.body?.cancel();
      throw new MetadataHttpError(
        response.status,
        parseRetryAfter(response.headers.get('retry-after')),
      );
    }
    if (!response.body) return null;

    const contentType = response.headers.get('content-type') ?? '';
    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (!/^\s*text\/html\b/i.test(contentType) || declaredLength > MAX_BODY_BYTES) {
      await response.body.cancel();
      return null;
    }

    const html = await readCapped(response.body, MAX_BODY_BYTES);
    return parseHtmlMetadata(html, url);
  }

  return null;
}

// ---------------------------------------------------------------------------------------------
// HTML parsing (pure)
// ---------------------------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Decodes the handful of entities that show up in titles; lol-html leaves them raw. */
export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const isHex = entity[1] === 'x' || entity[1] === 'X';
      const codePoint = Number.parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return match;
      return String.fromCodePoint(codePoint);
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function clean(value: string | undefined, max: number): string | null {
  if (!value) return null;
  const text = decodeHtmlEntities(value).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
}

function absoluteHttpUrl(value: string | undefined, base: URL): string | null {
  const raw = value ? decodeHtmlEntities(value).trim() : '';
  if (!raw || !URL.canParse(raw, base)) return null;
  const url = new URL(raw, base);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return url.href.length <= MAX_IMAGE_URL ? url.href : null;
}

/** Extracts title/description/image, preferring Open Graph over plain HTML tags. */
export async function parseHtmlMetadata(html: string, baseUrl: URL): Promise<PageMetadata> {
  const meta = new Map<string, string>();
  let title = '';
  let inTitle = false;

  const rewriter = new HTMLRewriter()
    .on('title', {
      element(element) {
        // Only the first <title> (an inline <svg><title> must not override it).
        if (title) return;
        inTitle = true;
        element.onEndTag(() => {
          inTitle = false;
        });
      },
      text(chunk) {
        if (inTitle) title += chunk.text;
      },
    })
    .on('meta', {
      element(element) {
        const key = (
          element.getAttribute('property') ?? element.getAttribute('name')
        )?.toLowerCase();
        const content = element.getAttribute('content');
        if (key && content !== null && !meta.has(key)) meta.set(key, content);
      },
    });

  await rewriter.transform(new Response(html)).text();

  return {
    title: clean(meta.get('og:title') ?? meta.get('twitter:title') ?? title, MAX_TITLE),
    description: clean(
      meta.get('og:description') ?? meta.get('twitter:description') ?? meta.get('description'),
      MAX_DESCRIPTION,
    ),
    image: absoluteHttpUrl(meta.get('og:image') ?? meta.get('twitter:image'), baseUrl),
  };
}
