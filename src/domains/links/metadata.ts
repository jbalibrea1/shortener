import { lookup as dnsLookup } from 'node:dns/promises';
import { isIpLiteral, isPublicIp } from '@/domains/links/url-safety.shared';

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

export interface FetchMetadataOptions {
  resolveHost?: ResolveHost;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class UnsafeTargetError extends Error {
  override readonly name = 'UnsafeTargetError';
}

const defaultResolveHost: ResolveHost = async (hostname) => {
  const records = await dnsLookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
};

/** Throws UnsafeTargetError unless every address `url` resolves to is public. */
async function assertPublicTarget(url: URL, resolveHost: ResolveHost): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeTargetError(`Protocol not allowed: ${url.protocol}`);
  }
  if (url.username || url.password) throw new UnsafeTargetError('Credentials in URL');

  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIpLiteral(host) ? [host] : await resolveHost(host);
  if (addresses.length === 0 || !addresses.every(isPublicIp)) {
    throw new UnsafeTargetError('Target resolves to a non-public address');
  }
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
 *
 * Residual risk: fetch() resolves DNS again after our check (rebinding window). Pinning the
 * socket to the checked address needs a custom connector; tracked for Phase 2.
 */
export async function fetchPageMetadata(
  rawUrl: string,
  options: FetchMetadataOptions = {},
): Promise<PageMetadata | null> {
  const resolveHost = options.resolveHost ?? defaultResolveHost;
  const doFetch = options.fetch ?? fetch;
  const signal = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS);

  let url = new URL(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicTarget(url, resolveHost);

    const response = await doFetch(url, {
      redirect: 'manual',
      signal,
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location || !URL.canParse(location, url)) return null;
      url = new URL(location, url);
      continue;
    }

    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return null;
    }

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
