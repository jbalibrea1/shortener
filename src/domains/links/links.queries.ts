import {
  type InfiniteData,
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { analyticsKeys } from '@/domains/analytics/analytics.queries';
import { metadataPollInterval } from '@/domains/links/link-metadata.shared';
import type { LinkSort } from '@/domains/links/links.schema';
import { ApiError, api } from '@/lib/api-client';

export type UserLinksFilter = {
  q?: string;
  sort?: LinkSort;
  tagId?: string;
};

export const linkKeys = {
  all: ['links'] as const,
  list: (filter?: UserLinksFilter) =>
    filter ? ([...linkKeys.all, 'list', filter] as const) : ([...linkKeys.all, 'list'] as const),
  detail: (code: string) => [...linkKeys.all, 'detail', code] as const,
  admin: (q: string) => ['admin', 'links', q] as const,
};

const PAGE_SIZE = 20;
// Cursor of the first page: none. Kept as '' (not null) so TanStack infers `string` page params.
const FIRST_PAGE = '';

async function createLink(input: {
  url: string;
  customCode?: string;
  expiresAt?: string | null;
  maxClicks?: number;
  tagIds?: string[];
}) {
  const { data, error } = await api.api.links.post({
    url: input.url,
    ...(input.customCode ? { customCode: input.customCode } : {}),
    ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
    ...(input.maxClicks ? { maxClicks: input.maxClicks } : {}),
    ...(input.tagIds?.length ? { tagIds: input.tagIds } : {}),
  });
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

async function updateLink(input: {
  code: string;
  url?: string;
  title?: string | null;
  isActive?: boolean;
  expiresAt?: string | null;
  maxClicks?: number | null;
  tagIds?: string[];
}) {
  const { data, error } = await api.api.links({ code: input.code }).patch({
    ...(input.url !== undefined ? { url: input.url } : {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
    ...(input.maxClicks !== undefined ? { maxClicks: input.maxClicks } : {}),
    ...(input.tagIds !== undefined ? { tagIds: input.tagIds } : {}),
  });
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

async function fetchLinksPage(filter: UserLinksFilter, cursor: string) {
  const { data, error } = await api.api.links.get({
    query: {
      limit: PAGE_SIZE,
      ...(filter.q ? { q: filter.q } : {}),
      ...(filter.sort ? { sort: filter.sort } : {}),
      ...(filter.tagId ? { tagId: filter.tagId } : {}),
      ...(cursor ? { cursor } : {}),
    },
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

export function linksInfiniteQueryOptions(filter: UserLinksFilter = {}) {
  return infiniteQueryOptions({
    queryKey: linkKeys.list(filter),
    queryFn: ({ pageParam }) => fetchLinksPage(filter, pageParam),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    refetchInterval: (query) => pollPagesForMetadata(query.state.data),
  });
}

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

export function useUpdateLink() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateLink,
    onSuccess: (updated) => {
      queryClient.setQueryData(linkKeys.detail(updated.code), updated);
      void queryClient.invalidateQueries({ queryKey: linkKeys.list() });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'links'] });
    },
  });
}

/** Deletes one of the user's links, removing it from the table immediately (rolled back on error). */
export function useDeleteLink() {
  const queryClient = useQueryClient();
  const listRootKey = linkKeys.list();

  return useMutation({
    mutationFn: deleteLink,
    onMutate: async (code) => {
      await queryClient.cancelQueries({ queryKey: listRootKey });
      const previous = queryClient.getQueriesData<InfiniteData<LinkPage>>({
        queryKey: listRootKey,
      });
      queryClient.setQueriesData<InfiniteData<LinkPage>>({ queryKey: listRootKey }, (data) =>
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
      for (const [key, data] of context?.previous ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSuccess: (_data, code) => {
      // Only inactive ones: removing the detail page's own queries while it is still mounted would
      // refetch them (404) before the page navigates away.
      queryClient.removeQueries({ queryKey: linkKeys.detail(code), type: 'inactive' });
      queryClient.removeQueries({ queryKey: analyticsKeys.link(code), type: 'inactive' });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: listRootKey });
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
