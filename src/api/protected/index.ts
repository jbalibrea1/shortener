import { Elysia } from 'elysia';

// Session-protected routes (links, analytics, profile, admin), added in Phase 1.
export const protectedApi = new Elysia({ name: 'api.protected' });
