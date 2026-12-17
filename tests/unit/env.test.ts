import { describe, expect, test } from 'bun:test';
import { EnvValidationError, parseEnv } from '@/lib/env.schema';

const SECRET = 'x'.repeat(32);

const validSource = {
  DATABASE_URL: 'postgres://shortener:shortener@localhost:5432/shortener',
  REDIS_URL: 'redis://localhost:6379',
  BETTER_AUTH_SECRET: SECRET,
  BETTER_AUTH_URL: 'http://localhost:3000',
  PUBLIC_BASE_URL: 'http://localhost:3000',
};

function issuesOf(source: Record<string, string | undefined>): readonly string[] {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) return error.issues;
    throw error;
  }
  throw new Error('Expected parseEnv to throw');
}

describe('parseEnv', () => {
  test('applies defaults for NODE_ENV and PORT', () => {
    const env = parseEnv(validSource);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
  });

  test('coerces PORT to a number and ignores unknown keys', () => {
    const env = parseEnv({ ...validSource, NODE_ENV: 'production', PORT: '8080', OTHER: 'x' });
    expect(env.PORT).toBe(8080);
    expect(env.NODE_ENV).toBe('production');
    expect(env).not.toHaveProperty('OTHER');
  });

  test('ADMIN_EMAILS defaults to empty and accepts a comma-separated list', () => {
    expect(parseEnv(validSource).ADMIN_EMAILS).toBe('');
    const env = parseEnv({ ...validSource, ADMIN_EMAILS: 'a@example.com, B@example.com' });
    expect(env.ADMIN_EMAILS).toBe('a@example.com, B@example.com');
  });

  test('rejects malformed ADMIN_EMAILS without echoing them', () => {
    const issues = issuesOf({ ...validSource, ADMIN_EMAILS: 'a@example.com,not-an-email' });
    expect(issues.some((issue) => issue.startsWith('ADMIN_EMAILS:'))).toBe(true);
    expect(issues.join('\n')).not.toContain('not-an-email');
  });

  test('TRUSTED_PROXIES defaults to empty and accepts IPs and CIDRs', () => {
    expect(parseEnv(validSource).TRUSTED_PROXIES).toBe('');
    const env = parseEnv({ ...validSource, TRUSTED_PROXIES: '10.0.0.1, 172.16.0.0/12,::1' });
    expect(env.TRUSTED_PROXIES).toBe('10.0.0.1, 172.16.0.0/12,::1');
  });

  test('CLIENT_IP_HEADER defaults to empty and accepts the production pairing', () => {
    expect(parseEnv(validSource).CLIENT_IP_HEADER).toBe('');
    const env = parseEnv({
      ...validSource,
      TRUSTED_PROXIES: '172.22.0.0/16',
      CLIENT_IP_HEADER: 'cf-connecting-ip',
    });
    expect(env.CLIENT_IP_HEADER).toBe('cf-connecting-ip');
  });

  test('rejects CLIENT_IP_HEADER without TRUSTED_PROXIES or with an invalid name', () => {
    const lone = issuesOf({ ...validSource, CLIENT_IP_HEADER: 'cf-connecting-ip' });
    expect(lone.some((issue) => issue.startsWith('CLIENT_IP_HEADER:'))).toBe(true);
    const invalid = issuesOf({
      ...validSource,
      TRUSTED_PROXIES: '172.22.0.0/16',
      CLIENT_IP_HEADER: 'cf connecting ip',
    });
    expect(invalid.some((issue) => issue.startsWith('CLIENT_IP_HEADER:'))).toBe(true);
  });

  test('rejects malformed TRUSTED_PROXIES without echoing them', () => {
    const issues = issuesOf({ ...validSource, TRUSTED_PROXIES: '10.0.0.1,proxy.internal' });
    expect(issues.some((issue) => issue.startsWith('TRUSTED_PROXIES:'))).toBe(true);
    expect(issues.join('\n')).not.toContain('proxy.internal');
  });

  test('treats empty strings as missing', () => {
    const issues = issuesOf({ ...validSource, DATABASE_URL: '  ' });
    expect(issues.some((issue) => issue.startsWith('DATABASE_URL:'))).toBe(true);
  });

  test.each([
    ['NODE_ENV', 'staging'],
    ['PORT', 'abc'],
    ['PORT', '70000'],
    ['BETTER_AUTH_SECRET', 'too-short'],
    ['DATABASE_URL', 'mysql://localhost/db'],
    ['REDIS_URL', 'not a url'],
    ['PUBLIC_BASE_URL', 'ftp://example.com'],
  ])('rejects invalid %s', (key, value) => {
    const issues = issuesOf({ ...validSource, [key]: value });
    expect(issues.some((issue) => issue.startsWith(`${key}:`))).toBe(true);
  });

  test('OAuth provider pairs default to empty and accept complete pairs', () => {
    const empty = parseEnv(validSource);
    expect(empty.GOOGLE_CLIENT_ID).toBe('');
    expect(empty.GOOGLE_CLIENT_SECRET).toBe('');
    expect(empty.GITHUB_CLIENT_ID).toBe('');
    expect(empty.GITHUB_CLIENT_SECRET).toBe('');

    const full = parseEnv({
      ...validSource,
      GOOGLE_CLIENT_ID: 'google-id',
      GOOGLE_CLIENT_SECRET: 'google-secret',
      GITHUB_CLIENT_ID: 'github-id',
      GITHUB_CLIENT_SECRET: 'github-secret',
    });
    expect(full.GOOGLE_CLIENT_ID).toBe('google-id');
    expect(full.GITHUB_CLIENT_SECRET).toBe('github-secret');
  });

  test('rejects incomplete OAuth provider pairs without leaking values', () => {
    const missingGoogleSecret = issuesOf({ ...validSource, GOOGLE_CLIENT_ID: 'secret-gid' });
    expect(missingGoogleSecret.some((i) => i.startsWith('GOOGLE_CLIENT_SECRET:'))).toBe(true);
    expect(missingGoogleSecret.join('\n')).not.toContain('secret-gid');

    const missingGoogleId = issuesOf({ ...validSource, GOOGLE_CLIENT_SECRET: 'secret-gs' });
    expect(missingGoogleId.some((i) => i.startsWith('GOOGLE_CLIENT_ID:'))).toBe(true);
    expect(missingGoogleId.join('\n')).not.toContain('secret-gs');

    const missingGithubSecret = issuesOf({ ...validSource, GITHUB_CLIENT_ID: 'secret-ghid' });
    expect(missingGithubSecret.some((i) => i.startsWith('GITHUB_CLIENT_SECRET:'))).toBe(true);
    expect(missingGithubSecret.join('\n')).not.toContain('secret-ghid');

    const missingGithubId = issuesOf({ ...validSource, GITHUB_CLIENT_SECRET: 'secret-ghs' });
    expect(missingGithubId.some((i) => i.startsWith('GITHUB_CLIENT_ID:'))).toBe(true);
    expect(missingGithubId.join('\n')).not.toContain('secret-ghs');
  });

  test('lists every missing required key without leaking values', () => {
    const issues = issuesOf({ BETTER_AUTH_SECRET: 'short-secret-value' });
    const keys = issues.map((issue) => issue.split(':')[0]);
    for (const key of [
      'DATABASE_URL',
      'REDIS_URL',
      'BETTER_AUTH_SECRET',
      'BETTER_AUTH_URL',
      'PUBLIC_BASE_URL',
    ])
      expect(keys).toContain(key);
    expect(issues.join('\n')).not.toContain('short-secret-value');
  });
});
