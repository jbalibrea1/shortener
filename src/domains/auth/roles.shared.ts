export const ADMIN_ROLE = 'admin';

/** Better Auth's admin plugin stores multiple roles as a comma-separated string. */
export function hasAdminRole(role: string | null | undefined): boolean {
  if (!role) return false;
  return role.split(',').some((value) => value.trim() === ADMIN_ROLE);
}
