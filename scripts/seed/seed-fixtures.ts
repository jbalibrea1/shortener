/** Fixed demo data for `bun run db:seed`. Codes are deterministic so re-runs never duplicate. */

export type SeedOwner = 'admin' | 'user' | 'empty';

export interface SeedUser {
  key: SeedOwner;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

export const SEED_USERS: readonly SeedUser[] = [
  { key: 'admin', name: 'Demo Admin', email: 'admin@test.local', role: 'admin' },
  { key: 'user', name: 'Demo User', email: 'user@test.local', role: 'user' },
  { key: 'empty', name: 'Empty User', email: 'empty@test.local', role: 'user' },
];

export const DEFAULT_SEED_PASSWORD = 'Password123!';
export const DEFAULT_SEED_ADMIN_PASSWORD = 'AdminPass123!';

export interface SeedLink {
  code: string;
  /** null = anonymous link. */
  owner: Exclude<SeedOwner, 'empty'> | null;
  url: string;
  title: string;
  description: string;
  /** Created this many days ago (kept under the 90-day click retention). */
  daysAgo: number;
  /** Clicks generated between creation and now. */
  clicks: number;
}

export const SEED_LINKS: readonly SeedLink[] = [
  {
    code: 'demo001',
    owner: 'user',
    url: 'https://github.com/oven-sh/bun',
    title:
      'oven-sh/bun: Incredibly fast JavaScript runtime, bundler, test runner, and package manager',
    description: 'Bun is an all-in-one toolkit for JavaScript and TypeScript apps.',
    daysAgo: 88,
    clicks: 520,
  },
  {
    code: 'demo002',
    owner: 'user',
    url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Status/302',
    title: '302 Found - HTTP | MDN',
    description:
      'The HTTP 302 Found redirection response status code indicates that the requested resource has been temporarily moved to the URL in the Location header.',
    daysAgo: 81,
    clicks: 380,
  },
  {
    code: 'demo003',
    owner: 'user',
    url: 'https://en.wikipedia.org/wiki/URL_shortening',
    title: 'URL shortening - Wikipedia',
    description:
      'URL shortening is a technique on the World Wide Web in which a URL may be made substantially shorter and still direct to the required page.',
    daysAgo: 74,
    clicks: 300,
  },
  {
    code: 'demo004',
    owner: 'user',
    url: 'https://www.youtube.com/watch?v=8aGhZQkoFbQ',
    title: 'What the heck is the event loop anyway? | Philip Roberts | JSConf EU',
    description:
      'A talk on how the JavaScript event loop, call stack and task queue work together.',
    daysAgo: 66,
    clicks: 240,
  },
  {
    code: 'demo005',
    owner: 'user',
    url: 'https://www.bbc.com/news/technology',
    title: 'Technology - BBC News',
    description: 'Get the latest BBC Technology News: breaking news and analysis on computing.',
    daysAgo: 58,
    clicks: 180,
  },
  {
    code: 'demo006',
    owner: 'user',
    url: 'https://www.postgresql.org/docs/current/indexes-types.html',
    title: 'PostgreSQL Documentation: Index Types',
    description:
      'PostgreSQL provides several index types: B-tree, Hash, GiST, SP-GiST, GIN, BRIN, and the extension bloom.',
    daysAgo: 50,
    clicks: 150,
  },
  {
    code: 'demo007',
    owner: 'user',
    url: 'https://elpais.com/tecnologia/',
    title: 'Tecnología | EL PAÍS',
    description: 'Noticias de tecnología, internet, ciencia y videojuegos.',
    daysAgo: 43,
    clicks: 110,
  },
  {
    code: 'demo008',
    owner: 'user',
    url: 'https://redis.io/docs/latest/develop/data-types/streams/',
    title: 'Redis Streams | Docs',
    description: 'Introduction to Redis streams: an append-only log with consumer groups.',
    daysAgo: 35,
    clicks: 80,
  },
  {
    code: 'demo009',
    owner: 'user',
    url: 'https://www.theverge.com/tech',
    title: 'Tech - The Verge',
    description:
      'The latest tech news about the world’s best (and sometimes worst) hardware and apps.',
    daysAgo: 27,
    clicks: 60,
  },
  {
    code: 'demo010',
    owner: 'user',
    url: 'https://elysiajs.com/at-glance.html',
    title: 'At Glance - ElysiaJS',
    description:
      'Ergonomic framework for humans: a TypeScript web framework with end-to-end types.',
    daysAgo: 18,
    clicks: 35,
  },
  {
    code: 'demo011',
    owner: 'user',
    url: 'https://tanstack.com/router/latest',
    title: 'TanStack Router',
    description:
      'Modern and scalable routing for React applications, with first-class type safety.',
    daysAgo: 9,
    clicks: 12,
  },
  {
    // No clicks: shows the per-link empty state.
    code: 'demo012',
    owner: 'user',
    url: 'https://orm.drizzle.team/docs/overview',
    title: 'Drizzle ORM - Overview',
    description: 'Drizzle ORM is a headless TypeScript ORM with a head.',
    daysAgo: 2,
    clicks: 0,
  },
  {
    code: 'demo101',
    owner: 'admin',
    url: 'https://github.com/better-auth/better-auth',
    title:
      'better-auth/better-auth: The most comprehensive authentication framework for TypeScript',
    description: 'Framework-agnostic authentication and authorization library for TypeScript.',
    daysAgo: 70,
    clicks: 140,
  },
  {
    code: 'demo102',
    owner: 'admin',
    url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP',
    title: 'Content Security Policy (CSP) - HTTP | MDN',
    description:
      'Content Security Policy is a feature that helps to prevent or minimize the risk of certain types of security threats.',
    daysAgo: 40,
    clicks: 60,
  },
  {
    code: 'demo103',
    owner: 'admin',
    url: 'https://news.ycombinator.com/',
    title: 'Hacker News',
    description: 'Links and discussion for hackers and startup founders.',
    daysAgo: 12,
    clicks: 25,
  },
  {
    code: 'demo201',
    owner: null,
    url: 'https://en.wikipedia.org/wiki/HTTP_302',
    title: 'HTTP 302 - Wikipedia',
    description:
      'The HTTP response status code 302 Found is a common way of performing URL redirection.',
    daysAgo: 60,
    clicks: 90,
  },
  {
    code: 'demo202',
    owner: null,
    url: 'https://www.reuters.com/technology/',
    title: 'Technology News | Reuters',
    description: 'Find latest technology news from every corner of the globe at Reuters.',
    daysAgo: 21,
    clicks: 30,
  },
];

/** Size of the shared synthetic visitor population (repeat visitors across links). */
export const SEED_VISITORS = 700;
