import { describe, expect, test } from 'bun:test';
import { checkDestinationUrl, isPublicIp } from '@/domains/links/url-safety.shared';

const options = { blockedHosts: ['short.example', 'localhost'] };

function reasonOf(url: string): string | null {
  const result = checkDestinationUrl(url, options);
  return result.ok ? null : result.reason;
}

describe('checkDestinationUrl', () => {
  test('accepts and normalizes public http(s) URLs', () => {
    const result = checkDestinationUrl('  HTTPS://Example.COM/Path?q=1#frag ', options);
    expect(result).toEqual({ ok: true, url: 'https://example.com/Path?q=1#frag' });
  });

  test.each([
    'ftp://example.com',
    'javascript:alert(1)',
    'data:text/html,hi',
    'file:///etc/passwd',
  ])('rejects non-http protocol %s', (url) => {
    expect(reasonOf(url)).toBe('protocol');
  });

  test.each(['not a url', '', 'example.com'])('rejects unparsable %p', (url) => {
    expect(reasonOf(url)).toBe('invalid');
  });

  test('rejects credentials in the URL', () => {
    expect(reasonOf('https://user:pass@example.com')).toBe('credentials');
    expect(reasonOf('https://user@example.com')).toBe('credentials');
  });

  test('rejects the app own domain, case and trailing dot insensitive', () => {
    expect(reasonOf('https://short.example/abc')).toBe('own_domain');
    expect(reasonOf('https://SHORT.example./abc')).toBe('own_domain');
    expect(reasonOf('http://short.example:8080/')).toBe('own_domain');
  });

  test.each([
    'http://169.254.169.254/latest/meta-data',
    'http://127.0.0.1/',
    'http://10.0.0.5/',
    'http://172.16.3.4/',
    'http://192.168.1.1/',
    'http://100.64.0.1/',
    'http://0.0.0.0/',
    'http://224.0.0.1/',
    'http://2130706433/', // 127.0.0.1 as a decimal integer
    'http://0x7f000001/',
    'http://[::1]/',
    'http://[fd00::1]/',
    'http://[fe80::1]/',
    'http://[::ffff:10.0.0.1]/',
    'http://[ff02::1]/',
  ])('rejects private/special IP literal %s', (url) => {
    expect(reasonOf(url)).toBe('private_address');
  });

  test.each(['http://localhost:3000/', 'http://app.localhost/', 'http://intranet/'])(
    'rejects local hostname %s',
    (url) => {
      expect(['local_hostname', 'own_domain']).toContain(reasonOf(url) ?? '');
    },
  );

  test('accepts public IP literals', () => {
    expect(reasonOf('http://8.8.8.8/')).toBeNull();
    expect(reasonOf('http://[2606:4700:4700::1111]/')).toBeNull();
  });

  test('rejects URLs longer than 2048 characters', () => {
    expect(reasonOf(`https://example.com/${'a'.repeat(2048)}`)).toBe('too_long');
  });
});

describe('isPublicIp', () => {
  test.each([
    ['8.8.8.8', true],
    ['1.1.1.1', true],
    ['169.254.169.254', false],
    ['::ffff:127.0.0.1', false],
    ['[::1]', false],
    ['fc00::1', false],
    ['not-an-ip', false],
  ])('%s -> %p', (address, expected) => {
    expect(isPublicIp(address)).toBe(expected);
  });
});
