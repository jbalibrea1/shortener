import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { linkKeys } from '@/domains/links/links.queries';
import type { TagColor } from '@/domains/links/tags.shared';
import { ApiError, api } from '@/lib/api-client';

export const tagKeys = {
  all: ['tags'] as const,
};

export const tagsQueryOptions = queryOptions({
  queryKey: tagKeys.all,
  queryFn: async () => {
    const { data, error } = await api.api.tags.get();
    if (error) throw new ApiError(error.status, error.value);
    return data;
  },
});

export function useTags() {
  return useQuery(tagsQueryOptions);
}

export function useCreateTag() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { name: string; color?: TagColor }) => {
      const { data, error } = await api.api.tags.post(input);
      if (error) throw new ApiError(error.status, error.value);
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tagKeys.all });
    },
  });
}

export function useDeleteTag() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await api.api.tags({ id }).delete();
      if (error) throw new ApiError(error.status, error.value);
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tagKeys.all });
      void queryClient.invalidateQueries({ queryKey: linkKeys.list() });
    },
  });
}
