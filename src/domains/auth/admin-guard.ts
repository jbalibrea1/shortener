import { ADMIN_ROLE } from '@/domains/auth/roles.shared';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function includesAdmin(role: unknown): boolean {
  const roles = Array.isArray(role) ? role : [role];
  return roles.some(
    (value) =>
      typeof value === 'string' && value.split(',').some((part) => part.trim() === ADMIN_ROLE),
  );
}

/**
 * For Better Auth admin endpoints that can strip a user of admin powers, returns the id of the
 * affected user; null when the request cannot demote anyone. Deletions are guarded separately
 * (databaseHooks.user.delete) because they can also come from the user's own /delete-user.
 */
export function adminDemotionTarget(path: string, body: unknown): string | null {
  if (!isRecord(body) || typeof body.userId !== 'string') return null;

  switch (path) {
    case '/admin/ban-user':
      return body.userId;
    case '/admin/set-role':
      return includesAdmin(body.role) ? null : body.userId;
    case '/admin/update-user': {
      const data = isRecord(body.data) ? body.data : {};
      const demotes = 'role' in data && !includesAdmin(data.role);
      return demotes || data.banned === true ? body.userId : null;
    }
    default:
      return null;
  }
}

export const LAST_ADMIN_MESSAGE = 'The last admin cannot be demoted, banned or deleted';
