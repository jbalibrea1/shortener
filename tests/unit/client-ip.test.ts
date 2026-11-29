import { describe, expect, test } from 'bun:test';
import { createUntrustedForwardWarning, resolveClientIp } from '@/lib/client-ip';
import { invalidIpRangeEntries, normalizeIp, parseIpRangeList } from '@/lib/ip-ranges';

const trusted = parseIpRangeList('10.0.0.0/8, 172.18.0.1, fd00::/8');
const none = parseIpRangeList('');

describe('parseIpRangeList', () => {
  test('matches single IPs and CIDRs of both families', () => {
    expect(trusted.contains('10.1.2.3')).toBe(true);
    expect(trusted.contains('172.18.0.1')).toBe(true);
    expect(trusted.contains('172.18.0.2')).toBe(false);
    expect(trusted.contains('fd00::1')).toBe(true);
    expect(trusted.contains('2001:db8::1')).toBe(false);
  });

  test('treats IPv4-mapped IPv6 peers as IPv4', () => {
    expect(trusted.contains('::ffff:10.0.0.5')).toBe(true);
    expect(parseIpRangeList('::ffff:10.0.0.0/104').contains('10.9.9.9')).toBe(true);
  });

  test('empty list trusts nothing; garbage is never contained', () => {
    expect(none.size).toBe(0);
    expect(none.contains('10.0.0.1')).toBe(false);
    expect(trusted.contains('not-an-ip')).toBe(false);
  });

  test('reports and rejects invalid entries', () => {
    expect(invalidIpRangeEntries('10.0.0.1, proxy, 10.0.0.0/33,,::1')).toEqual([
      'proxy',
      '10.0.0.0/33',
    ]);
    expect(() => parseIpRangeList('10.0.0.1,proxy')).toThrow();
  });

  test('rejects non-canonical IPv4 shapes (inet_aton legacy forms)', () => {
    expect(invalidIpRangeEntries('172.17.0, 10, 1, 0x0a.0.0.1, 010.0.0.1, 172.17.0/16')).toEqual([
      '172.17.0',
      '10',
      '1',
      '0x0a.0.0.1',
      '010.0.0.1',
      '172.17.0/16',
    ]);
    expect(
      invalidIpRangeEntries('172.17.0.1, 172.17.0.0/16, ::ffff:10.0.0.0/104, fd00::/8'),
    ).toEqual([]);
    expect(normalizeIp('172.17.0')).toBeNull();
    expect(normalizeIp('10')).toBeNull();
    expect(trusted.contains('10')).toBe(false);
  });

  test('normalizeIp unwraps mapped addresses and rejects non-IPs', () => {
    expect(normalizeIp('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(normalizeIp('[2001:db8::1]')).toBe('2001:db8::1');
    expect(normalizeIp('example.com')).toBeNull();
  });
});

describe('resolveClientIp', () => {
  test('untrusted peer: X-Forwarded-For is ignored', () => {
    expect(resolveClientIp('203.0.113.9', '1.2.3.4', trusted)).toBe('203.0.113.9');
    expect(resolveClientIp('10.0.0.2', '1.2.3.4', none)).toBe('10.0.0.2');
  });

  test('no peer (app.handle in tests) means no IP', () => {
    expect(resolveClientIp(null, '1.2.3.4', trusted)).toBeNull();
  });

  test('trusted peer: right-most untrusted hop wins, spoofed left entries are ignored', () => {
    // client claims 6.6.6.6, real client 198.51.100.7, then two internal proxies.
    expect(resolveClientIp('10.0.0.2', '6.6.6.6, 198.51.100.7, 10.0.0.9', trusted)).toBe(
      '198.51.100.7',
    );
  });

  test('trusted peer without X-Forwarded-For is the client', () => {
    expect(resolveClientIp('10.0.0.2', null, trusted)).toBe('10.0.0.2');
  });

  test('strips ports and unwraps mapped addresses', () => {
    expect(resolveClientIp('::ffff:10.0.0.2', '198.51.100.7:4711', trusted)).toBe('198.51.100.7');
    expect(resolveClientIp('10.0.0.2', '[2001:db8::7]:443', trusted)).toBe('2001:db8::7');
  });

  test('a malformed hop stops the walk at the last good one', () => {
    expect(resolveClientIp('10.0.0.2', '198.51.100.7, garbage, 10.0.0.9', trusted)).toBe(
      '10.0.0.9',
    );
    expect(resolveClientIp('10.0.0.2', 'garbage', trusted)).toBe('10.0.0.2');
  });

  test('non-canonical IPv4 hops are malformed', () => {
    expect(resolveClientIp('10.0.0.2', '1', trusted)).toBe('10.0.0.2');
    expect(resolveClientIp('10.0.0.2', '198.51.100.7, 172.17.0', trusted)).toBe('10.0.0.2');
    expect(resolveClientIp('10.0.0.2', '10', trusted)).toBe('10.0.0.2');
  });

  test('all hops trusted: the left-most one', () => {
    expect(resolveClientIp('10.0.0.2', '10.0.0.4, 10.0.0.3', trusted)).toBe('10.0.0.4');
  });
});

describe('CLIENT_IP_HEADER (client -> Cloudflare -> Traefik -> app)', () => {
  const traefikSubnet = parseIpRangeList('172.22.0.0/16');
  const traefik = '172.22.0.3';
  const xff = '198.51.100.7, 172.70.1.2';

  test('from a trusted peer the edge header wins over X-Forwarded-For', () => {
    expect(resolveClientIp(traefik, xff, traefikSubnet, '203.0.113.50')).toBe('203.0.113.50');
    expect(resolveClientIp(traefik, null, traefikSubnet, ' 203.0.113.50 ')).toBe('203.0.113.50');
  });

  test('IPv6 in the header is normalized', () => {
    expect(resolveClientIp(traefik, xff, traefikSubnet, '2001:DB8:0:0::7')).toBe('2001:db8::7');
    expect(resolveClientIp(traefik, xff, traefikSubnet, '::ffff:203.0.113.50')).toBe(
      '203.0.113.50',
    );
  });

  test('a spoofed header from an untrusted peer is ignored', () => {
    expect(resolveClientIp('203.0.113.9', xff, traefikSubnet, '1.2.3.4')).toBe('203.0.113.9');
    expect(resolveClientIp('203.0.113.9', null, none, '1.2.3.4')).toBe('203.0.113.9');
  });

  test('a missing or invalid header falls back to X-Forwarded-For, then the peer', () => {
    expect(resolveClientIp(traefik, xff, traefikSubnet, null)).toBe('172.70.1.2');
    expect(resolveClientIp(traefik, xff, traefikSubnet, 'garbage')).toBe('172.70.1.2');
    expect(resolveClientIp(traefik, xff, traefikSubnet, '1.2.3.4, 5.6.7.8')).toBe('172.70.1.2');
    expect(resolveClientIp(traefik, xff, traefikSubnet, '172.17.0')).toBe('172.70.1.2');
    expect(resolveClientIp(traefik, null, traefikSubnet, '')).toBe(traefik);
  });
});

describe('createUntrustedForwardWarning', () => {
  test('warns once per process, with the peer address', () => {
    const warnings: unknown[] = [];
    const warn = createUntrustedForwardWarning({
      warn: (message, fields) => warnings.push({ message, fields }),
    });
    warn('172.31.250.1');
    warn('203.0.113.9');
    expect(warnings).toHaveLength(1);
    expect(JSON.stringify(warnings[0])).toContain('172.31.250.1');
    expect(JSON.stringify(warnings[0])).toContain('TRUSTED_PROXIES');
  });
});
