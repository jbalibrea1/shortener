import { describe, expect, test } from 'bun:test';
import {
  decodeHtmlEntities,
  fetchPageMetadata,
  parseHtmlMetadata,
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

  function fakeFetch(responses: Record<string, () => Response>): typeof fetch {
    const impl = async (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      const respond = responses[url];
      if (!respond) throw new Error(`unexpected fetch ${url}`);
      return respond();
    };
    return Object.assign(impl, { preconnect: fetch.preconnect });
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
