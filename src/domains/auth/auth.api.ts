import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { admin } from 'better-auth/plugins';
import { and, count, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { account, session, user, verification } from '@/db/schema';
import { adminDemotionTarget, LAST_ADMIN_MESSAGE } from '@/domains/auth/admin-guard';
import { ADMIN_ROLE, hasAdminRole } from '@/domains/auth/roles.shared';
import { invalidateUserLinkCaches } from '@/domains/links/links.api';
import { CLIENT_IP_HEADER } from '@/lib/client-ip';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { consumeRateLimit } from '@/lib/redis';

const log = logger.child({ domain: 'auth' });
const isProduction = env.NODE_ENV === 'production';

// Vite dev server origin: it proxies /api to Elysia without rewriting Origin.
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

async function countActiveAdmins(): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(user)
    .where(
      and(
        sql`${user.banned} is not true`,
        sql`${ADMIN_ROLE} = any(string_to_array(replace(${user.role}, ' ', ''), ','))`,
      ),
    );
  return row?.total ?? 0;
}

/**
 * Rejects the operation if `userId` is the only active admin. Read-only check: two admins
 * demoting each other at the very same instant could still race (acceptable for an admin UI).
 */
async function assertNotLastAdmin(userId: string): Promise<void> {
  const [target] = await db
    .select({ role: user.role, banned: user.banned })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!target || !hasAdminRole(target.role) || target.banned === true) return;

  if ((await countActiveAdmins()) <= 1) {
    throw new APIError('CONFLICT', { message: LAST_ADMIN_MESSAGE, code: 'LAST_ADMIN' });
  }
}

export const auth = betterAuth({
  appName: 'Shortener',
  baseURL: env.BETTER_AUTH_URL,
  basePath: '/api/auth',
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.PUBLIC_BASE_URL, ...(isProduction ? [] : DEV_ORIGINS)],
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: { user, session, account, verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // bcrypt-compatible upper bound; also caps hashing cost per request.
    maxPasswordLength: 72,
    autoSignIn: true,
  },
  user: {
    // No email verification is configured, so unverified users change email directly.
    changeEmail: { enabled: true, updateEmailWithoutVerification: true },
    deleteUser: { enabled: true },
  },
  databaseHooks: {
    user: {
      delete: {
        // Covers both /delete-user (self) and /admin/remove-user.
        before: async (target) => {
          await assertNotLastAdmin(target.id);
          // Links and clicks go away by FK cascade; their redirect cache entries must too.
          await invalidateUserLinkCaches(target.id);
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const targetId = adminDemotionTarget(ctx.path, ctx.body);
      if (targetId) await assertNotLastAdmin(targetId);
    }),
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customRules: {
      '/sign-in/email': { window: 60, max: 10 },
      '/sign-up/email': { window: 60 * 60, max: 10 },
      '/change-password': { window: 60, max: 5 },
      '/delete-user': { window: 60, max: 5 },
    },
    customStorage: {
      consume: async (key, rule) => {
        try {
          return await consumeRateLimit(`rl:auth:${key}`, rule.window, rule.max);
        } catch (err) {
          // Fail open: a Redis outage must not lock every user out of their account.
          log.error('Auth rate limit storage failed', { err });
          return { allowed: true, retryAfter: null };
        }
      },
    },
  },
  advanced: {
    cookiePrefix: 'shortener',
    useSecureCookies: isProduction,
    defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
    // Set by src/api/infra/auth.ts from the socket address, overwriting any client value.
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
  },
  plugins: [admin({ defaultRole: 'user', adminRoles: [ADMIN_ROLE] })],
});

export type AuthSession = typeof auth.$Infer.Session;
export type AuthUser = AuthSession['user'];
