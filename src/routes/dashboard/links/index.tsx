import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Link2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { LoadMoreButton } from '@/components/shared/load-more-button';
import { PageHeader } from '@/components/shared/page-header';
import { QueryError } from '@/components/shared/query-error';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { CreateLinkDialog } from '@/domains/links/create-link-dialog';
import { LinkRowActions } from '@/domains/links/link-row-actions';
import { linksInfiniteQueryOptions, useDeleteLink } from '@/domains/links/links.queries';
import { LinksTable, LinksTableSkeleton } from '@/domains/links/links-table';
import { errorMessage } from '@/lib/errors';

export const Route = createFileRoute('/dashboard/links/')({
  loader: ({ context }) => {
    void context.queryClient.prefetchInfiniteQuery(linksInfiniteQueryOptions);
  },
  head: () => ({ meta: [{ title: 'Enlaces · Shortener' }] }),
  component: LinksPage,
});

function LinksPage() {
  const linksQuery = useInfiniteQuery(linksInfiniteQueryOptions);
  const deleteLink = useDeleteLink();
  const links = linksQuery.data?.pages.flatMap((page) => page.items) ?? [];

  const onDelete = (code: string) =>
    deleteLink.mutate(code, {
      onSuccess: () => toast.success('Enlace borrado'),
      onError: (error) => toast.error(errorMessage(error, 'No se ha podido borrar el enlace.')),
    });

  return (
    <>
      <PageHeader
        title="Enlaces"
        description="Todos tus enlaces cortos."
        actions={<CreateLinkDialog />}
      />
      {linksQuery.isPending ? (
        <LinksTableSkeleton />
      ) : linksQuery.isError ? (
        <QueryError error={linksQuery.error} onRetry={() => void linksQuery.refetch()} />
      ) : links.length === 0 ? (
        <Empty className="border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Link2Icon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No tienes enlaces todavía</EmptyTitle>
            <EmptyDescription>Crea uno y aparecerá aquí con sus clics.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <CreateLinkDialog triggerLabel="Crear enlace" />
          </EmptyContent>
        </Empty>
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
