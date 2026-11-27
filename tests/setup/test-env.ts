/**
 * Preloaded for every `bun test` run (bunfig.toml). Tests never use the DATABASE_URL/REDIS_URL of
 * a developer's .env (which Bun loads automatically):
 * - unit tests (default): connection strings point at a closed local port, so anything that
 *   tries to reach Postgres/Redis fails fast instead of writing data. Both clients connect
 *   lazily, so importing the app opens no connections.
 * - integration tests (`bun run test:integration`): they write test data, so the target must be
 *   given explicitly with INTEGRATION_DATABASE_URL / INTEGRATION_REDIS_URL.
 */
const suite = process.env.SHORTENER_TEST_SUITE ?? 'unit';

process.env.NODE_ENV = 'test';
process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-0000';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.PUBLIC_BASE_URL = 'http://localhost:3000';
process.env.TRUSTED_PROXIES = '10.0.0.0/8';
process.env.ADMIN_EMAILS = '';

if (suite === 'integration') {
  const databaseUrl = process.env.INTEGRATION_DATABASE_URL;
  const redisUrl = process.env.INTEGRATION_REDIS_URL;
  if (!databaseUrl || !redisUrl) {
    throw new Error('Integration tests need INTEGRATION_DATABASE_URL and INTEGRATION_REDIS_URL');
  }
  process.env.DATABASE_URL = databaseUrl;
  process.env.REDIS_URL = redisUrl;
} else {
  process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:1/test';
  process.env.REDIS_URL = 'redis://127.0.0.1:1';
}
