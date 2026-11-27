import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { BarChart3Icon, Link2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { LoadMoreButton } from '@/components/shared/load-more-button';
import { PageHeader } from '@/components/shared/page-header';
import { QueryError } from '@/components/shared/query-error';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { CreateLinkDialog } from '@/domains/links/create-link-dialog';
import { DeleteLinkButton } from '@/domains/links/delete-link-button';
import { LinkQrDialog } from '@/domains/links/link-qr-dialog';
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
        <Empty className="border">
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
          <div className="rounded-lg border">
            <LinksTable
              caption="Tus enlaces"
              links={links}
              actions={(link) => (
                <>
                  <LinkQrDialog shortUrl={link.shortUrl} code={link.code} />
                  <Button variant="ghost" size="icon-sm" asChild>
                    <Link
                      to="/dashboard/links/$code"
                      params={{ code: link.code }}
                      aria-label={`Estadísticas de ${link.code}`}
                      title="Estadísticas"
                    >
                      <BarChart3Icon aria-hidden="true" />
                    </Link>
                  </Button>
                  <DeleteLinkButton
                    shortUrl={link.shortUrl}
                    onConfirm={() => onDelete(link.code)}
                  />
                </>
              )}
            />
          </div>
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
