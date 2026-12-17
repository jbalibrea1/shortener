// Preloaded by bunfig.toml so tests never use the DATABASE_URL/REDIS_URL from a developer's .env.
const suite = process.env.SHORTENER_TEST_SUITE ?? 'unit';

process.env.NODE_ENV = 'test';
process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-0000';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.PUBLIC_BASE_URL = 'http://localhost:3000';
process.env.TRUSTED_PROXIES = '10.0.0.0/8';
process.env.CLIENT_IP_HEADER = '';
process.env.ADMIN_EMAILS = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_SECRET = '';
process.env.GITHUB_CLIENT_ID = '';
process.env.GITHUB_CLIENT_SECRET = '';

if (suite === 'integration') {
  const databaseUrl = process.env.INTEGRATION_DATABASE_URL;
  const redisUrl = process.env.INTEGRATION_REDIS_URL;
  if (!databaseUrl || !redisUrl) {
    throw new Error('Integration tests need INTEGRATION_DATABASE_URL and INTEGRATION_REDIS_URL');
  }
  // Integration tests write data, so the target must be given explicitly.
  process.env.DATABASE_URL = databaseUrl;
  process.env.REDIS_URL = redisUrl;
} else {
  // Closed port: anything reaching Postgres/Redis fails fast (both clients connect lazily).
  process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:1/test';
  process.env.REDIS_URL = 'redis://127.0.0.1:1';
}
