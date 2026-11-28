import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { analyticsKeys } from '@/domains/analytics/analytics.queries';
import { metadataPollInterval } from '@/domains/links/link-metadata.shared';
import { ApiError, api } from '@/lib/api-client';

export const linkKeys = {
  all: ['links'] as const,
  list: () => [...linkKeys.all, 'list'] as const,
  detail: (code: string) => [...linkKeys.all, 'detail', code] as const,
  admin: (q: string) => ['admin', 'links', q] as const,
};

const PAGE_SIZE = 20;
// Cursor of the first page: none. Kept as '' (not null) so TanStack infers `string` page params.
const FIRST_PAGE = '';

async function createLink(url: string) {
  const { data, error } = await api.api.links.post({ url });
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

async function fetchLinksPage(cursor: string) {
  const { data, error } = await api.api.links.get({
    query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
  });
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

async function fetchLink(code: string) {
  const { data, error } = await api.api.links({ code }).get();
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

async function deleteLink(code: string) {
  const { data, error } = await api.api.links({ code }).delete();
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

async function fetchAdminLinksPage(q: string, cursor: string) {
  const { data, error } = await api.api.admin.links.get({
    query: { limit: PAGE_SIZE, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) },
  });
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

async function adminDeleteLink(code: string) {
  const { data, error } = await api.api.admin.links({ code }).delete();
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

export type LinkItem = Awaited<ReturnType<typeof fetchLink>>;
export type LinkPage = Awaited<ReturnType<typeof fetchLinksPage>>;
export type AdminLinkItem = Awaited<ReturnType<typeof fetchAdminLinksPage>>['items'][number];

type LinkPages = { pages: { items: LinkItem[] }[] };

// Metadata is scraped asynchronously after creation: poll while a recent link still lacks it.
// Polling pauses while the tab is hidden (refetchIntervalInBackground stays false).
function pollPagesForMetadata(data: LinkPages | undefined): number | false {
  if (!data) return false;
  return metadataPollInterval(
    data.pages.flatMap((page) => page.items),
    Date.now(),
  );
}

export const linksInfiniteQueryOptions = infiniteQueryOptions({
  queryKey: linkKeys.list(),
  queryFn: ({ pageParam }) => fetchLinksPage(pageParam),
  initialPageParam: FIRST_PAGE,
  getNextPageParam: (lastPage) => lastPage.nextCursor,
  refetchInterval: (query) => pollPagesForMetadata(query.state.data),
});

export function linkQueryOptions(code: string) {
  return queryOptions({
    queryKey: linkKeys.detail(code),
    queryFn: () => fetchLink(code),
    refetchInterval: (query) => {
      const link = query.state.data;
      return link ? metadataPollInterval([link], Date.now()) : false;
    },
  });
}

export function adminLinksInfiniteQueryOptions(q: string) {
  return infiniteQueryOptions({
    queryKey: linkKeys.admin(q),
    queryFn: ({ pageParam }) => fetchAdminLinksPage(q, pageParam),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    refetchInterval: (query) => pollPagesForMetadata(query.state.data),
  });
}

export function useCreateLink() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createLink,
    onSuccess: () => {
      // Anonymous users have no list/overview cached, so this is a no-op for them.
      void queryClient.invalidateQueries({ queryKey: linkKeys.list() });
      // An admin's new link also shows up in the admin list.
      void queryClient.invalidateQueries({ queryKey: ['admin', 'links'] });
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.overviewAll() });
    },
  });
}

/** Deletes one of the user's links, removing it from the table immediately (rolled back on error). */
export function useDeleteLink() {
  const queryClient = useQueryClient();
  const listKey = linksInfiniteQueryOptions.queryKey;

  return useMutation({
    mutationFn: deleteLink,
    onMutate: async (code) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const previous = queryClient.getQueryData(listKey);
      queryClient.setQueryData(listKey, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.filter((item) => item.code !== code),
              })),
            }
          : data,
      );
      return { previous };
    },
    onError: (_error, _code, context) => {
      if (context?.previous) queryClient.setQueryData(listKey, context.previous);
    },
    onSuccess: (_data, code) => {
      // Only inactive ones: removing the detail page's own queries while it is still mounted would
      // refetch them (404) before the page navigates away.
      queryClient.removeQueries({ queryKey: linkKeys.detail(code), type: 'inactive' });
      queryClient.removeQueries({ queryKey: analyticsKeys.link(code), type: 'inactive' });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: listKey });
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.overviewAll() });
    },
  });
}

export function useAdminDeleteLink() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: adminDeleteLink,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'links'] });
      // The admin may have deleted one of their own links.
      void queryClient.invalidateQueries({ queryKey: linkKeys.all });
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.all });
    },
  });
}
