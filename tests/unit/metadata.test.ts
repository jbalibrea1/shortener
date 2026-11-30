import { describe, expect, test } from 'bun:test';
import {
  decodeHtmlEntities,
  fetchPageMetadata,
  type MetadataFetch,
  MetadataHttpError,
  parseHtmlMetadata,
  pinRequest,
  UnsafeTargetError,
} from '@/domains/links/metadata';

const BASE = new URL('https://example.com/articles/1');

describe('parseHtmlMetadata', () => {
  test('prefers Open Graph tags and resolves relative images', async () => {
    const html = `<!doctype html><html><head>
      <title>Plain title</title>
      <meta name="description" content="Plain description">
      <meta property="og:title" content="OG &amp; title">
      <meta property="og:description" content="OG description">
      <meta property="og:image" content="/img/cover.png">
    </head><body><svg><title>icon</title></svg></body></html>`;

    expect(await parseHtmlMetadata(html, BASE)).toEqual({
      title: 'OG & title',
      description: 'OG description',
      image: 'https://example.com/img/cover.png',
    });
  });

  test('falls back to <title> and meta description, collapsing whitespace', async () => {
    const html = `<html><head><title>
        Hello   &quot;world&quot; &#8212; site
      </title><meta name="Description" content="  A page  "></head></html>`;
    expect(await parseHtmlMetadata(html, BASE)).toEqual({
      title: 'Hello "world" — site',
      description: 'A page',
      image: null,
    });
  });

  test('drops non-http image URLs and empty values', async () => {
    const html = `<meta property="og:image" content="javascript:alert(1)"><meta property="og:title" content="   ">`;
    expect(await parseHtmlMetadata(html, BASE)).toEqual({
      title: null,
      description: null,
      image: null,
    });
  });

  test('caps very long titles', async () => {
    const html = `<title>${'a'.repeat(1000)}</title>`;
    const { title } = await parseHtmlMetadata(html, BASE);
    expect(title).toHaveLength(300);
  });
});

describe('decodeHtmlEntities', () => {
  test('decodes named and numeric entities, leaves unknown ones', () => {
    expect(decodeHtmlEntities('a &lt;b&gt; &#39;c&#x27; &unknown; &#0;')).toBe(
      "a <b> 'c' &unknown; &#0;",
    );
  });
});

describe('fetchPageMetadata (SSRF guards)', () => {
  const publicDns = async () => ['93.184.216.34'];

  /** Keyed by the logical URL: the pinned IP in the URL is swapped back for the Host header. */
  function fakeFetch(responses: Record<string, () => Response>): MetadataFetch {
    return async (input, init) => {
      const logical = new URL(input);
      const host = new Headers(init.headers).get('host');
      if (host) logical.host = host;
      const respond = responses[logical.href];
      if (!respond) throw new Error(`unexpected fetch ${logical.href}`);
      return respond();
    };
  }

  const html = (body: string, headers: Record<string, string> = {}) =>
    new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });

  test('fetches and parses a public HTML page', async () => {
    const result = await fetchPageMetadata('https://example.com/', {
      resolveHost: publicDns,
      fetch: fakeFetch({ 'https://example.com/': () => html('<title>Hi</title>') }),
    });
    expect(result?.title).toBe('Hi');
  });

  test('rejects hosts resolving to private addresses', async () => {
    const promise = fetchPageMetadata('https://internal.example.com/', {
      resolveHost: async () => ['93.184.216.34', '10.0.0.7'],
      fetch: fakeFetch({}),
    });
    await expect(promise).rejects.toBeInstanceOf(UnsafeTargetError);
  });

  test('re-checks every redirect hop', async () => {
    const promise = fetchPageMetadata('https://example.com/', {
      resolveHost: publicDns,
      fetch: fakeFetch({
        'https://example.com/': () =>
          new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }),
      }),
    });
    await expect(promise).rejects.toBeInstanceOf(UnsafeTargetError);
  });

  test('gives up after 3 redirects', async () => {
    const hop = (n: number) => () =>
      new Response(null, { status: 301, headers: { location: `https://example.com/${n + 1}` } });
    const result = await fetchPageMetadata('https://example.com/0', {
      resolveHost: publicDns,
      fetch: fakeFetch({
        'https://example.com/0': hop(0),
        'https://example.com/1': hop(1),
        'https://example.com/2': hop(2),
        'https://example.com/3': hop(3),
      }),
    });
    expect(result).toBeNull();
  });

  test('ignores non-HTML and oversized responses', async () => {
    const json = await fetchPageMetadata('https://example.com/', {
      resolveHost: publicDns,
      fetch: fakeFetch({
        'https://example.com/': () =>
          new Response('{}', { headers: { 'content-type': 'application/json' } }),
      }),
    });
    expect(json).toBeNull();

    const big = await fetchPageMetadata('https://example.com/', {
      resolveHost: publicDns,
      fetch: fakeFetch({
        'https://example.com/': () => html('<title>x</title>', { 'content-length': '5000000' }),
      }),
    });
    expect(big).toBeNull();
  });

  test('non-2xx responses throw MetadataHttpError with the status and Retry-After', async () => {
    const promise = fetchPageMetadata('https://example.com/', {
      resolveHost: publicDns,
      fetch: fakeFetch({
        'https://example.com/': () =>
          new Response('busy', { status: 429, headers: { 'retry-after': '30' } }),
      }),
    });
    await expect(promise).rejects.toMatchObject({ status: 429, retryAfterSeconds: 30 });
    await expect(promise).rejects.toBeInstanceOf(MetadataHttpError);
  });

  test('reads at most 1 MB of a streamed body', async () => {
    const result = await fetchPageMetadata('https://example.com/', {
      resolveHost: publicDns,
      fetch: fakeFetch({
        'https://example.com/': () =>
          html(
            `<title>${'a'.repeat(200)}</title>${'x'.repeat(2 * 1024 * 1024)}<meta property="og:description" content="late">`,
          ),
      }),
    });
    expect(result?.title).toHaveLength(200);
    expect(result?.description).toBeNull();
  });
});

describe('pinRequest (DNS rebinding)', () => {
  test('https: connects to the checked IP, keeps Host and verifies the cert for the name', () => {
    const pinned = pinRequest(new URL('https://Example.com:8443/a?b=1'), '93.184.216.34');
    expect(pinned.url.href).toBe('https://93.184.216.34:8443/a?b=1');
    expect(pinned.host).toBe('example.com:8443');
    expect(pinned.serverName).toBe('example.com');
  });

  test('http: no SNI, IPv6 addresses are bracketed', () => {
    const pinned = pinRequest(new URL('http://example.com/x'), '2606:2800:220:1::1');
    expect(pinned.url.href).toBe('http://[2606:2800:220:1::1]/x');
    expect(pinned.host).toBe('example.com');
    expect(pinned.serverName).toBeNull();
  });

  test('IP-literal URLs are left as they are', () => {
    const url = new URL('https://93.184.216.34/');
    expect(pinRequest(url, '93.184.216.34')).toEqual({ url, host: null, serverName: null });
  });

  test('fetchPageMetadata sends the pinned request', async () => {
    const calls: { url: string; host: string | null; serverName: string | undefined }[] = [];
    await fetchPageMetadata('https://example.com/', {
      resolveHost: async () => ['93.184.216.34'],
      fetch: async (url, init) => {
        calls.push({
          url: url.href,
          host: new Headers(init.headers).get('host'),
          serverName: init.tls?.serverName,
        });
        return new Response('<title>x</title>', { headers: { 'content-type': 'text/html' } });
      },
    });
    expect(calls).toEqual([
      { url: 'https://93.184.216.34/', host: 'example.com', serverName: 'example.com' },
    ]);
  });
});
