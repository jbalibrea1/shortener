import { Value } from '@sinclair/typebox/value';
import { type Static, t } from 'elysia';
import { invalidEmailEntries } from '@/lib/email-list';
import { invalidIpRangeEntries } from '@/lib/ip-ranges';

export const EnvSchema = t.Object({
  NODE_ENV: t.Union([t.Literal('development'), t.Literal('production'), t.Literal('test')], {
    default: 'development',
  }),
  PORT: t.Number({ minimum: 1, maximum: 65535, multipleOf: 1, default: 3000 }),
  /** `127.0.0.1` keeps a dev server off the LAN. */
  HOST: t.String({ minLength: 1, default: '0.0.0.0' }),
  DATABASE_URL: t.String({ minLength: 1 }),
  REDIS_URL: t.String({ minLength: 1 }),
  BETTER_AUTH_SECRET: t.String({ minLength: 32 }),
  BETTER_AUTH_URL: t.String({ minLength: 1 }),
  PUBLIC_BASE_URL: t.String({ minLength: 1 }),
  // Inert until email verification exists (only verified emails are promoted): use admin:promote.
  ADMIN_EMAILS: t.String({ default: '' }),
  // Reverse proxy IPs/CIDRs whose X-Forwarded-For and X-Request-Id are believed.
  TRUSTED_PROXIES: t.String({ default: '' }),
  // Single-IP header set by the edge (`cf-connecting-ip`), believed only from TRUSTED_PROXIES.
  CLIENT_IP_HEADER: t.String({ pattern: '^[A-Za-z0-9-]*$', default: '' }),
  // Optional OAuth providers: both client ID and secret must be set together.
  GOOGLE_CLIENT_ID: t.String({ default: '' }),
  GOOGLE_CLIENT_SECRET: t.String({ default: '' }),
  GITHUB_CLIENT_ID: t.String({ default: '' }),
  GITHUB_CLIENT_SECRET: t.String({ default: '' }),
});

export type Env = Static<typeof EnvSchema>;

type EnvKey = keyof Env;

const ENV_KEYS = Object.keys(EnvSchema.properties).filter(
  (key): key is EnvKey => key in EnvSchema.properties,
);

// TypeBox string formats are not registered by default, so URL shape and scheme are checked here.
const URL_PROTOCOLS: Partial<Record<EnvKey, readonly string[]>> = {
  DATABASE_URL: ['postgres:', 'postgresql:'],
  REDIS_URL: ['redis:', 'rediss:'],
  BETTER_AUTH_URL: ['http:', 'https:'],
  PUBLIC_BASE_URL: ['http:', 'https:'],
};

export class EnvValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid environment variables:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

/** Error messages never include values, so secrets cannot leak into logs. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const raw: Record<string, string> = {};
  for (const key of ENV_KEYS) {
    const value = source[key]?.trim();
    if (value) raw[key] = value;
  }

  const candidate = Value.Convert(EnvSchema, Value.Default(EnvSchema, raw));

  const issues = new Map<string, string>();
  for (const error of Value.Errors(EnvSchema, candidate)) {
    const key = error.path.replace(/^\//, '') || '(root)';
    if (!issues.has(key)) issues.set(key, error.message);
  }

  for (const [key, protocols] of Object.entries(URL_PROTOCOLS)) {
    const value = raw[key];
    if (!value || issues.has(key) || !protocols) continue;
    if (!isUrlWithProtocol(value, protocols)) {
      issues.set(key, `Expected a URL with protocol ${protocols.join(' or ')}`);
    }
  }

  const invalidEmails = invalidEmailEntries(raw.ADMIN_EMAILS ?? '').length;
  if (invalidEmails > 0) {
    issues.set('ADMIN_EMAILS', `${invalidEmails} entries are not valid email addresses`);
  }

  const invalidProxies = invalidIpRangeEntries(raw.TRUSTED_PROXIES ?? '').length;
  if (invalidProxies > 0) {
    issues.set('TRUSTED_PROXIES', `${invalidProxies} entries are not valid IPs or CIDRs`);
  }

  if (raw.CLIENT_IP_HEADER && !raw.TRUSTED_PROXIES) {
    issues.set('CLIENT_IP_HEADER', 'Requires TRUSTED_PROXIES (the proxy that sets the header)');
  }

  validateOAuthPair(raw, issues, 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET');
  validateOAuthPair(raw, issues, 'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET');

  // Value.Check doubles as the type guard that narrows `candidate` to Env.
  if (issues.size > 0 || !Value.Check(EnvSchema, candidate)) {
    const messages = [...issues].map(([key, message]) => `${key}: ${message}`);
    throw new EnvValidationError(messages.length > 0 ? messages : ['(root): Invalid environment']);
  }

  return candidate;
}

function validateOAuthPair(
  raw: Record<string, string>,
  issues: Map<string, string>,
  idKey: EnvKey,
  secretKey: EnvKey,
): void {
  if (raw[idKey] && !raw[secretKey]) issues.set(secretKey, `Requires ${idKey}`);
  else if (raw[secretKey] && !raw[idKey]) issues.set(idKey, `Requires ${secretKey}`);
}

function isUrlWithProtocol(value: string, protocols: readonly string[]): boolean {
  if (!URL.canParse(value)) return false;
  return protocols.includes(new URL(value).protocol);
}
