import { QueryClient } from '@tanstack/react-query';
import { isApiError } from '@/lib/api-client';

// Retrying these cannot succeed: the user must sign in, lacks permission, or the resource is gone.
const NON_RETRYABLE_STATUS = new Set([401, 403, 404]);

export function createQueryClient(): QueryClient {
  return new QueryClient({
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
