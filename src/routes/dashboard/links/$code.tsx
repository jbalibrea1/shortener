import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, ExternalLinkIcon, LinkIcon } from 'lucide-react';
import { toast } from 'sonner';
import { CopyButton } from '@/components/shared/copy-button';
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
import { Skeleton } from '@/components/ui/skeleton';
import { linkAnalyticsQueryOptions } from '@/domains/analytics/analytics.queries';
import { DEFAULT_RANGE_DAYS, validateRangeSearch } from '@/domains/analytics/analytics-range';
import { AnalyticsSummary, AnalyticsSummarySkeleton } from '@/domains/analytics/analytics-summary';
import { RangeSelect } from '@/domains/analytics/range-select';
import { DeleteLinkButton } from '@/domains/links/delete-link-button';
import { LinkQrDialog } from '@/domains/links/link-qr-dialog';
import { type LinkItem, linkQueryOptions, useDeleteLink } from '@/domains/links/links.queries';
import { isApiError } from '@/lib/api-client';
import { errorMessage } from '@/lib/errors';
import { displayShortUrl, formatDate, formatDateTime } from '@/lib/format';

export const Route = createFileRoute('/dashboard/links/$code')({
  validateSearch: validateRangeSearch,
  loaderDeps: ({ search }) => ({ days: search.days ?? DEFAULT_RANGE_DAYS }),
  // Both requests start together (and before the route chunk is parsed): no waterfall.
  loader: ({ context, params, deps }) => {
    void context.queryClient.prefetchQuery(linkQueryOptions(params.code));
    void context.queryClient.prefetchQuery(linkAnalyticsQueryOptions(params.code, deps.days));
  },
  head: ({ params }) => ({ meta: [{ title: `/${params.code} · Shortener` }] }),
  component: LinkDetailPage,
});

function isNotFound(error: unknown): boolean {
  return isApiError(error) && error.status === 404;
}

function LinkNotFound() {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <LinkIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>
          <h1>Enlace no encontrado</h1>
        </EmptyTitle>
        <EmptyDescription>Este enlace no existe, se ha borrado o no es tuyo.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild>
          <Link to="/dashboard/links">Volver a mis enlaces</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function LinkHeader({ link }: { link: LinkItem }) {
  const navigate = useNavigate();
  const deleteLink = useDeleteLink();

  const onDelete = () =>
    deleteLink.mutate(link.code, {
      onSuccess: () => {
        toast.success('Enlace borrado');
        void navigate({ to: '/dashboard/links', replace: true });
      },
      onError: (error) => toast.error(errorMessage(error, 'No se ha podido borrar el enlace.')),
    });

  return (
    <PageHeader
      title={
        <span className="flex items-center gap-2">
          <span className="truncate font-mono">{displayShortUrl(link.shortUrl)}</span>
          <CopyButton
            value={link.shortUrl}
            label="Copiar enlace corto"
            variant="ghost"
            size="icon-sm"
          />
        </span>
      }
      description={
        <div className="flex min-w-0 flex-col gap-1 text-sm">
          {link.title && <span className="truncate font-medium text-foreground">{link.title}</span>}
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-w-0 items-center gap-1 underline-offset-4 hover:underline"
            title={link.url}
          >
            <span className="truncate">{link.url}</span>
            <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
          </a>
          <span>
            Creado el <time dateTime={link.createdAt}>{formatDate(link.createdAt)}</time>
            {link.lastClickAt && (
              <>
                {' · '}Último clic:{' '}
                <time dateTime={link.lastClickAt}>{formatDateTime(link.lastClickAt)}</time>
              </>
            )}
          </span>
        </div>
      }
      actions={
        <>
          <LinkQrDialog shortUrl={link.shortUrl} code={link.code} showLabel />
          <DeleteLinkButton
            shortUrl={link.shortUrl}
            onConfirm={onDelete}
            isPending={deleteLink.isPending}
          />
        </>
      }
    />
  );
}

function LinkDetailPage() {
  const { code } = Route.useParams();
  const days = Route.useSearch({ select: (search) => search.days ?? DEFAULT_RANGE_DAYS });
  const navigate = Route.useNavigate();
  const linkQuery = useQuery(linkQueryOptions(code));
  const analytics = useQuery({
    ...linkAnalyticsQueryOptions(code, days),
    placeholderData: keepPreviousData,
  });

  if (linkQuery.isError && isNotFound(linkQuery.error)) return <LinkNotFound />;

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="self-start">
        <Link to="/dashboard/links">
          <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
          Enlaces
        </Link>
      </Button>

      {linkQuery.isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-5 w-96 max-w-full" />
        </div>
      ) : linkQuery.isError ? (
        <QueryError error={linkQuery.error} onRetry={() => void linkQuery.refetch()} />
      ) : (
        <LinkHeader link={linkQuery.data} />
      )}

      <div className="flex justify-end">
        <RangeSelect
          value={days}
          onChange={(next) => void navigate({ search: { days: next }, replace: true })}
        />
      </div>

      {analytics.isPending ? (
        <AnalyticsSummarySkeleton />
      ) : analytics.isError ? (
        isNotFound(analytics.error) ? null : (
          <QueryError error={analytics.error} onRetry={() => void analytics.refetch()} />
        )
      ) : (
        <AnalyticsSummary data={analytics.data} isRefreshing={analytics.isPlaceholderData} />
      )}
    </>
  );
}
