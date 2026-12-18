import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { CalendarIcon, ExternalLinkIcon, LinkIcon, MousePointerClickIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { CopyButton } from '@/components/shared/copy-button';
import { PageHeader } from '@/components/shared/page-header';
import { QueryError } from '@/components/shared/query-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { EditLinkDialog } from '@/domains/links/edit-link-dialog';
import { LinkQrDialog } from '@/domains/links/link-qr-dialog';
import { LinkFavicon, PendingTitle, useAwaitingMetadata } from '@/domains/links/link-title';
import { type LinkItem, linkQueryOptions, useDeleteLink } from '@/domains/links/links.queries';
import { TagBadge } from '@/domains/links/tag-badge';
import { isApiError } from '@/lib/api-client';
import { errorMessage } from '@/lib/errors';
import {
  displayHost,
  displayShortUrl,
  formatDate,
  formatDateTime,
  formatNumber,
} from '@/lib/format';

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
    <Empty className="border bg-card">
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
  const awaitingTitle = useAwaitingMetadata(link);
  const [now] = useState(() => Date.now());
  const [editOpen, setEditOpen] = useState(false);

  const onDelete = () =>
    deleteLink.mutate(link.code, {
      onSuccess: () => {
        toast.success('Enlace borrado');
        void navigate({ to: '/dashboard/links', replace: true });
      },
      onError: (error) => toast.error(errorMessage(error, 'No se ha podido borrar el enlace.')),
    });

  const isExpired = link.expiresAt !== null && Date.parse(link.expiresAt) <= now;
  const isExhausted = link.maxClicks !== null && link.totalClicks >= link.maxClicks;

  return (
    <PageHeader
      title={
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate font-mono">{displayShortUrl(link.shortUrl)}</span>
          <CopyButton
            value={link.shortUrl}
            label="Copiar enlace corto"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
          />
          {!link.isActive && (
            <Badge variant="outline" className="text-xs text-muted-foreground">
              Pausado
            </Badge>
          )}
          {isExpired && (
            <Badge variant="destructive" className="text-xs">
              Caducado
            </Badge>
          )}
          {isExhausted && (
            <Badge variant="destructive" className="text-xs">
              Agotado
            </Badge>
          )}
        </span>
      }
      description={
        <div className="flex min-w-0 flex-col gap-1.5">
          {awaitingTitle ? (
            <PendingTitle className="font-medium" />
          ) : link.title ? (
            <span className="flex min-w-0 items-center gap-2">
              <LinkFavicon url={link.url} />
              <span className="truncate font-medium text-foreground">{link.title}</span>
            </span>
          ) : (
            <span className="flex min-w-0 flex-wrap items-center gap-x-2">
              <LinkFavicon url={link.url} />
              <span className="truncate font-medium text-foreground">{displayHost(link.url)}</span>
              {link.metadataStatus === 'blocked' && (
                <span className="text-xs">
                  Esta web bloquea las vistas previas automáticas.{' '}
                  <button
                    type="button"
                    onClick={() => setEditOpen(true)}
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    Añadir título
                  </button>
                </span>
              )}
            </span>
          )}
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-w-0 items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
            title={link.url}
          >
            <span className="truncate">{link.url}</span>
            <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
          </a>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <CalendarIcon className="size-3.5" aria-hidden="true" />
              Creado el <time dateTime={link.createdAt}>{formatDate(link.createdAt)}</time>
            </span>
            {link.expiresAt && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarIcon className="size-3.5" aria-hidden="true" />
                {isExpired ? 'Caducó' : 'Caduca'} el{' '}
                <time dateTime={link.expiresAt}>{formatDateTime(link.expiresAt)}</time>
              </span>
            )}
            {link.maxClicks !== null && (
              <span className="inline-flex items-center gap-1.5">
                <MousePointerClickIcon className="size-3.5" aria-hidden="true" />
                Límite: {formatNumber(link.maxClicks)} clics
              </span>
            )}
            {link.lastClickAt && (
              <span className="inline-flex items-center gap-1.5">
                <MousePointerClickIcon className="size-3.5" aria-hidden="true" />
                Último clic:{' '}
                <time dateTime={link.lastClickAt}>{formatDateTime(link.lastClickAt)}</time>
              </span>
            )}
          </span>
          {link.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {link.tags.map((tag) => (
                <TagBadge key={tag.id} name={tag.name} color={tag.color} />
              ))}
            </div>
          )}
        </div>
      }
      actions={
        <>
          <EditLinkDialog link={link} open={editOpen} onOpenChange={setEditOpen} showTrigger />
          <LinkQrDialog shortUrl={link.shortUrl} code={link.code} showLabel />
          <Button variant="outline" asChild>
            <a href={link.shortUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon aria-hidden="true" data-icon="inline-start" />
              Abrir
            </a>
          </Button>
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

function LinkPreviewCard({ link }: { link: LinkItem }) {
  const [imageFailed, setImageFailed] = useState(false);

  if (!link.image && !link.description) return null;

  const hostname = URL.canParse(link.url) ? new URL(link.url).hostname : link.url;

  return (
    <Card className="py-4">
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {link.image && !imageFailed && (
          <img
            src={link.image}
            alt={link.title ?? hostname}
            loading="lazy"
            onError={() => setImageFailed(true)}
            className="h-24 w-40 shrink-0 rounded-md border object-cover"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">{hostname}</span>
          {link.title && <p className="truncate font-medium">{link.title}</p>}
          {link.description && (
            <p className="line-clamp-2 text-sm text-muted-foreground">{link.description}</p>
          )}
        </div>
      </CardContent>
    </Card>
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
      {linkQuery.isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="h-5 w-96 max-w-full" />
          <Skeleton className="h-4 w-48" />
        </div>
      ) : linkQuery.isError ? (
        <QueryError error={linkQuery.error} onRetry={() => void linkQuery.refetch()} />
      ) : (
        <>
          <LinkHeader link={linkQuery.data} />
          <LinkPreviewCard link={linkQuery.data} />
        </>
      )}

      <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Estadísticas</h2>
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
        <AnalyticsSummary
          data={analytics.data}
          exportFilename={`enlace-${code}-${days}d.csv`}
          isRefreshing={analytics.isPlaceholderData}
        />
      )}
    </>
  );
}
