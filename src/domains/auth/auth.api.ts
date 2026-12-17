import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { admin } from 'better-auth/plugins';
import { and, count, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { account, session, user, verification } from '@/db/schema';
import { adminDemotionTarget, LAST_ADMIN_MESSAGE } from '@/domains/auth/admin-guard';
import type { OAuthProvider } from '@/domains/auth/oauth-providers.shared';
import { ADMIN_ROLE, hasAdminRole } from '@/domains/auth/roles.shared';
import { listUserLinkCodes } from '@/domains/links/links.api';
import { invalidateLinkCache } from '@/domains/redirect/redirect.api';
import { APP_ORIGINS } from '@/lib/app-origins';
import { CLIENT_IP_HEADER } from '@/lib/client-ip';
import { isListedEmail, parseEmailList } from '@/lib/email-list';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { consumeRateLimit } from '@/lib/redis';

const log = logger.child({ domain: 'auth' });
const isProduction = env.NODE_ENV === 'production';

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

// Only verified emails count (anyone can sign up with any address). A single conditional
// UPDATE, so concurrent sign-ins cannot race on a read-then-write.
async function promoteListedAdmin(userId: string): Promise<void> {
  if (ADMIN_EMAILS.size === 0) return;
  const promoted = await db
    .update(user)
    .set({ role: ADMIN_ROLE })
    .where(
      and(
        eq(user.id, userId),
        eq(user.emailVerified, true),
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

// Collected in `user.delete.before`, invalidated in `user.delete.after` (post-commit): earlier
// would let a redirect re-cache a link the uncommitted DELETE is about to remove.
const pendingUserLinkCodes = new Map<string, string[]>();

// Read-only check: two admins demoting each other at the same instant could still race
// (acceptable for an admin UI).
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

function buildSocialProviders(config: typeof env) {
  const providers: {
    google?: { clientId: string; clientSecret: string };
    github?: { clientId: string; clientSecret: string };
  } = {};
  const enabled: OAuthProvider[] = [];

  if (config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET) {
    providers.google = {
      clientId: config.GOOGLE_CLIENT_ID,
      clientSecret: config.GOOGLE_CLIENT_SECRET,
    };
    enabled.push('google');
  }

  if (config.GITHUB_CLIENT_ID && config.GITHUB_CLIENT_SECRET) {
    providers.github = {
      clientId: config.GITHUB_CLIENT_ID,
      clientSecret: config.GITHUB_CLIENT_SECRET,
    };
    enabled.push('github');
  }

  return { providers, enabled };
}

const { providers: socialProviders, enabled: enabledOAuthProviders } = buildSocialProviders(env);

export const ENABLED_OAUTH_PROVIDERS: readonly OAuthProvider[] = enabledOAuthProviders;

export const auth = betterAuth({
  appName: 'Shortener',
  baseURL: env.BETTER_AUTH_URL,
  basePath: '/api/auth',
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [...APP_ORIGINS],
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
  socialProviders,
  user: {
    // Disabled until an email sender exists: changing email without proving ownership of the
    // new address would let anyone claim any address (and with it ADMIN_EMAILS).
    changeEmail: { enabled: false },
    deleteUser: { enabled: true },
  },
  databaseHooks: {
    user: {
      create: {
        // Runs after the admin plugin's hook (which sets defaultRole), so this one wins. Sign-up
        // creates unverified users, so today this only fires for pre-verified creations.
        before: async (data) => {
          if (data.emailVerified !== true || !isListedEmail(data.email, ADMIN_EMAILS)) return;
          return { data: { ...data, role: ADMIN_ROLE } };
        },
      },
      delete: {
        // Covers both /delete-user (self) and /admin/remove-user.
        before: async (target) => {
          await assertNotLastAdmin(target.id);
          // Links and clicks go away by FK cascade; their redirect cache entries must too.
          pendingUserLinkCodes.set(target.id, await listUserLinkCodes(target.id));
        },
        // Better Auth queues this until the deletion's transaction has committed.
        after: async (target) => {
          const codes = pendingUserLinkCodes.get(target.id) ?? [];
          pendingUserLinkCodes.delete(target.id);
          await invalidateLinkCache(codes);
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
      '/sign-in/social': { window: 60, max: 20 },
      // Relaxed outside production: E2E runs sign up many users from the same address.
      '/sign-up/email': isProduction ? { window: 60 * 60, max: 10 } : { window: 60, max: 100 },
      '/change-password': { window: 60, max: 5 },
      '/delete-user': { window: 60, max: 5 },
    },
    customStorage: {
      consume: async (key, rule) => {
        try {
          return await consumeRateLimit(`rl:auth:${key}`, rule.window, rule.max);
        } catch (err) {
          // Fail open (also on timeout): a Redis outage must neither lock every user out of their
          // account nor hang sign-in.
          log.error('Auth rate limit storage failed, allowing request', { err });
          return { allowed: true, retryAfter: null };
        }
      },
    },
  },
  advanced: {
    cookiePrefix: 'shortener',
    useSecureCookies: isProduction,
    defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
    // Set by src/api/infra/auth.ts from the resolved client IP (TRUSTED_PROXIES-aware),
    // overwriting any client value.
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
  },
  plugins: [admin({ defaultRole: 'user', adminRoles: [ADMIN_ROLE] })],
});

export type AuthSession = typeof auth.$Infer.Session;
export type AuthUser = AuthSession['user'];
