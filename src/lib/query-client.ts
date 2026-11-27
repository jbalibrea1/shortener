import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { dedupeInFlight } from '@/domains/auth/auth-guards';
import { isApiError } from '@/lib/api-client';

// Retrying these cannot succeed: the user must sign in, lacks permission, or the resource is gone.
const NON_RETRYABLE_STATUS = new Set([401, 403, 404]);

let handleUnauthorized: (() => Promise<void>) | null = null;

/**
 * Registers what to do when an API call answers 401 (session expired or revoked while the cached
 * session still says signed in). Registered from main.tsx so this module never imports the
 * router, which itself depends on the query client. Concurrent 401s run the handler once.
 */
export function setOnUnauthorized(handler: () => Promise<void>): void {
  handleUnauthorized = dedupeInFlight(handler);
}

// Only Eden calls throw ApiError. Better Auth errors (AuthClientError) are left out on purpose:
// sign-in answers 401 for a wrong password, which must not trigger a redirect.
function onError(error: unknown): void {
  if (!isApiError(error) || error.status !== 401 || !handleUnauthorized) return;
  handleUnauthorized().catch((cause: unknown) => {
    console.error('Failed to handle 401 response', cause);
  });
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, error) => {
          if (isApiError(error) && NON_RETRYABLE_STATUS.has(error.status)) return false;
          return failureCount < 1;
        },
      },
    },
  });
}

export const queryClient = createQueryClient();
