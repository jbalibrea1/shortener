import { adminClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

// Client-only: never import server modules here. Same origin as the API, so it relies on the
// httpOnly session cookie set by /api/auth.
export const authClient = createAuthClient({
  basePath: '/api/auth',
  plugins: [adminClient()],
});

export const { useSession, signIn, signUp, signOut } = authClient;
