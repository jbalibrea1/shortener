import { queryOptions, useQuery } from '@tanstack/react-query';
import { ApiError, api } from '@/lib/api-client';

export const healthQueryOptions = queryOptions({
  queryKey: ['health'],
  queryFn: async () => {
    const { data, error } = await api.health.get();
    // 503 still carries a typed body describing which dependency is down.
    if (error) {
      if (error.status === 503) return error.value;
      throw new ApiError(error.status, error.value);
    }
    return data;
  },
  refetchInterval: 60_000,
});

export function useHealth() {
  return useQuery(healthQueryOptions);
}
