import { Elysia } from 'elysia';

// Anonymous routes (POST /api/links). The /:code redirect is mounted at the root in Phase 1.
export const publicApi = new Elysia({ name: 'api.public' });
