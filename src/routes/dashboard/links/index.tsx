import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Link2Icon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LoadMoreButton } from '@/components/shared/load-more-button';
import { PageHeader } from '@/components/shared/page-header';
import { QueryError } from '@/components/shared/query-error';
import { SearchInput } from '@/components/shared/search-input';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CreateLinkDialog } from '@/domains/links/create-link-dialog';
import { LinkRowActions } from '@/domains/links/link-row-actions';
import { linksInfiniteQueryOptions, useDeleteLink } from '@/domains/links/links.queries';
import type { LinkSort } from '@/domains/links/links.schema';
import { LinksTable, LinksTableSkeleton } from '@/domains/links/links-table';
import { useTags } from '@/domains/links/tags.queries';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { errorMessage } from '@/lib/errors';

const SORT_LABELS: Record<LinkSort, string> = {
  recent: 'Más recientes',
  clicks: 'Más clicados',
};

const ALL_TAGS_VALUE = '__all__';
const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isLinkSort(value: unknown): value is LinkSort {
  return value === 'recent' || value === 'clicks';
}

export const Route = createFileRoute('/dashboard/links/')({
  validateSearch: (search: Record<string, unknown>): { sort?: LinkSort; tagId?: string } => {
    const result: { sort?: LinkSort; tagId?: string } = {};
    if (isLinkSort(search.sort)) result.sort = search.sort;
    if (typeof search.tagId === 'string' && UUID_REGEX.test(search.tagId))
      result.tagId = search.tagId;
    return result;
  },
  loaderDeps: ({ search }) => ({ sort: search.sort ?? 'recent', tagId: search.tagId }),
  loader: ({ context, deps }) => {
    void context.queryClient.prefetchInfiniteQuery(
      linksInfiniteQueryOptions({ sort: deps.sort, tagId: deps.tagId }),
    );
  },
  head: () => ({ meta: [{ title: 'Enlaces · Shortener' }] }),
  component: LinksPage,
});

function LinksPage() {
  const sort = Route.useSearch({ select: (search) => search.sort ?? 'recent' });
  const tagId = Route.useSearch({ select: (search) => search.tagId });
  const navigate = Route.useNavigate();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim());
  const { data: tags = [] } = useTags();
  const linksQuery = useInfiniteQuery({
    ...linksInfiniteQueryOptions({ q, sort, tagId }),
    placeholderData: keepPreviousData,
  });
  const deleteLink = useDeleteLink();
  const [createOpen, setCreateOpen] = useState(false);
  const links = linksQuery.data?.pages.flatMap((page) => page.items) ?? [];

  const onDelete = (code: string) =>
    deleteLink.mutate(code, {
      onSuccess: () => toast.success('Enlace borrado'),
      onError: (error) => toast.error(errorMessage(error, 'No se ha podido borrar el enlace.')),
    });

  const showControls = links.length > 0 || q.length > 0 || sort !== 'recent' || Boolean(tagId);

  return (
    <>
      <PageHeader
        title="Enlaces"
        description="Todos tus enlaces cortos."
        actions={<CreateLinkDialog open={createOpen} onOpenChange={setCreateOpen} />}
      />
      {showControls && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput
            id="user-links-search"
            label="Buscar por código, URL o título"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            {tags.length > 0 && (
              <Select
                value={tagId ?? ALL_TAGS_VALUE}
                onValueChange={(next) => {
                  void navigate({
                    search: {
                      ...(sort !== 'recent' ? { sort } : {}),
                      ...(next !== ALL_TAGS_VALUE ? { tagId: next } : {}),
                    },
                    replace: true,
                  });
                }}
              >
                <SelectTrigger className="w-full sm:w-44" aria-label="Filtrar por etiqueta">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_TAGS_VALUE}>Todas las etiquetas</SelectItem>
                  {tags.map((tag) => (
                    <SelectItem key={tag.id} value={tag.id}>
                      {tag.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select
              value={sort}
              onValueChange={(next) => {
                if (isLinkSort(next)) {
                  void navigate({
                    search: {
                      ...(next !== 'recent' ? { sort: next } : {}),
                      ...(tagId ? { tagId } : {}),
                    },
                    replace: true,
                  });
                }
              }}
            >
              <SelectTrigger className="w-full sm:w-44" aria-label="Ordenar enlaces">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">{SORT_LABELS.recent}</SelectItem>
                <SelectItem value="clicks">{SORT_LABELS.clicks}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
      {linksQuery.isPending ? (
        <LinksTableSkeleton />
      ) : linksQuery.isError ? (
        <QueryError error={linksQuery.error} onRetry={() => void linksQuery.refetch()} />
      ) : links.length === 0 ? (
        q.length > 0 || tagId ? (
          <Empty className="border bg-card">
            <EmptyHeader>
              <EmptyTitle>Sin resultados</EmptyTitle>
              <EmptyDescription>
                {q ? `Ningún enlace coincide con «${q}».` : 'No hay enlaces con esa etiqueta.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Empty className="border bg-card">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Link2Icon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No tienes enlaces todavía</EmptyTitle>
              <EmptyDescription>Crea uno y aparecerá aquí con sus clics.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setCreateOpen(true)}>
                <PlusIcon aria-hidden="true" data-icon="inline-start" />
                Crear enlace
              </Button>
            </EmptyContent>
          </Empty>
        )
      ) : (
        <div className="flex flex-col gap-4">
          <LinksTable
            caption="Tus enlaces"
            links={links}
            actions={(link) => (
              <LinkRowActions
                link={link}
                showStats
                isDeleting={deleteLink.isPending && deleteLink.variables === link.code}
                onDelete={() => onDelete(link.code)}
              />
            )}
          />
          <LoadMoreButton
            hasNextPage={linksQuery.hasNextPage}
            isFetchingNextPage={linksQuery.isFetchingNextPage}
            onLoadMore={() => void linksQuery.fetchNextPage()}
          />
        </div>
      )}
    </>
  );
}
