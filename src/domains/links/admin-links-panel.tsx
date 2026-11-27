import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { LoadMoreButton } from '@/components/shared/load-more-button';
import { QueryError } from '@/components/shared/query-error';
import { SearchInput } from '@/components/shared/search-input';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { DeleteLinkButton } from '@/domains/links/delete-link-button';
import { LinkQrDialog } from '@/domains/links/link-qr-dialog';
import {
  type AdminLinkItem,
  adminLinksInfiniteQueryOptions,
  useAdminDeleteLink,
} from '@/domains/links/links.queries';
import { LinksTable, LinksTableSkeleton } from '@/domains/links/links-table';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { errorMessage } from '@/lib/errors';

function Owner({ link }: { link: AdminLinkItem }) {
  if (!link.owner) return <span className="text-muted-foreground">Anónimo</span>;
  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate">{link.owner.name || link.owner.email}</span>
      {link.owner.name && (
        <span className="truncate text-xs text-muted-foreground">{link.owner.email}</span>
      )}
    </div>
  );
}

const ownerColumn = {
  header: 'Propietario',
  className: 'hidden w-48 sm:table-cell',
  cell: (link: AdminLinkItem) => <Owner link={link} />,
};

export function AdminLinksPanel() {
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim());
  const linksQuery = useInfiniteQuery({
    ...adminLinksInfiniteQueryOptions(q),
    placeholderData: keepPreviousData,
  });
  const deleteLink = useAdminDeleteLink();
  const links = linksQuery.data?.pages.flatMap((page) => page.items) ?? [];

  const onDelete = (code: string) =>
    deleteLink.mutate(code, {
      onSuccess: () => toast.success('Enlace borrado'),
      onError: (error) => toast.error(errorMessage(error, 'No se ha podido borrar el enlace.')),
    });

  return (
    <div className="flex flex-col gap-4">
      <SearchInput
        id="admin-links-search"
        label="Buscar por código o URL"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {linksQuery.isPending ? (
        <LinksTableSkeleton />
      ) : linksQuery.isError ? (
        <QueryError error={linksQuery.error} onRetry={() => void linksQuery.refetch()} />
      ) : links.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Sin resultados</EmptyTitle>
            <EmptyDescription>
              {q ? `Ningún enlace coincide con «${q}».` : 'Todavía no hay enlaces.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="rounded-lg border">
            <LinksTable
              caption="Todos los enlaces"
              links={links}
              extraColumns={[ownerColumn]}
              actions={(link) => (
                <>
                  <LinkQrDialog shortUrl={link.shortUrl} code={link.code} />
                  <DeleteLinkButton
                    shortUrl={link.shortUrl}
                    isPending={deleteLink.isPending && deleteLink.variables === link.code}
                    detail={
                      link.owner ? `Pertenece a ${link.owner.email}.` : 'Es un enlace anónimo.'
                    }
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
        </>
      )}
    </div>
  );
}
