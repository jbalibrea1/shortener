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
import { isListedEmail, parseEmailList } from '@/lib/email-list';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { consumeRateLimit } from '@/lib/redis';

const log = logger.child({ domain: 'auth' });
const isProduction = env.NODE_ENV === 'production';

// Vite dev server origin: it proxies /api to Elysia without rewriting Origin.
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

const ADMIN_EMAILS: ReadonlySet<string> = new Set(parseEmailList(env.ADMIN_EMAILS));

/** SQL twin of hasAdminRole: `role` is a comma-separated list. */
const roleIncludesAdmin = sql`${ADMIN_ROLE} = any(string_to_array(replace(coalesce(${user.role}, ''), ' ', ''), ','))`;

async function countActiveAdmins(): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(user)
    .where(and(sql`${user.banned} is not true`, roleIncludesAdmin));
  return row?.total ?? 0;
}

/**
 * Promotes `userId` to admin when their email is in ADMIN_EMAILS and they are not one yet.
 * A single conditional UPDATE, so concurrent sign-ins cannot race on a read-then-write.
 */
async function promoteListedAdmin(userId: string): Promise<void> {
  if (ADMIN_EMAILS.size === 0) return;
  const promoted = await db
    .update(user)
    .set({ role: ADMIN_ROLE })
    .where(
      and(
        eq(user.id, userId),
        sql`lower(${user.email}) in (${sql.join(
          [...ADMIN_EMAILS].map((email) => sql`${email}`),
          sql`, `,
        )})`,
        sql`not (${roleIncludesAdmin})`,
      ),
    )
    .returning({ id: user.id });
  if (promoted.length > 0) log.info('User promoted to admin via ADMIN_EMAILS', { userId });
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
      create: {
        // Runs after the admin plugin's hook (which sets defaultRole), so this one wins.
        before: async (data) => {
          if (!isListedEmail(data.email, ADMIN_EMAILS)) return;
          return { data: { ...data, role: ADMIN_ROLE } };
        },
      },
      delete: {
        // Covers both /delete-user (self) and /admin/remove-user.
        before: async (target) => {
          await assertNotLastAdmin(target.id);
          // Links and clicks go away by FK cascade; their redirect cache entries must too.
          await invalidateUserLinkCaches(target.id);
        },
      },
    },
    session: {
      create: {
        // Covers sign-in of users that existed before being added to ADMIN_EMAILS. Banned users
        // never get here: the admin plugin's session hook rejects them first.
        before: async (data) => {
          await promoteListedAdmin(data.userId);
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
