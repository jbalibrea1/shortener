import { MousePointerClickIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { CopyButton } from '@/components/shared/copy-button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { LinkFavicon, PendingTitle, useAwaitingMetadata } from '@/domains/links/link-title';
import type { LinkItem } from '@/domains/links/links.queries';
import { TagBadge } from '@/domains/links/tag-badge';
import { displayHost, displayShortUrl, formatDate, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

type Column<T> = {
  header: string;
  cell: (link: T) => ReactNode;
  className?: string;
};

type LinksTableProps<T extends LinkItem> = {
  links: T[];
  /** Row actions (usually a `LinkRowActions` menu). */
  actions: (link: T) => ReactNode;
  /** Extra columns inserted before "Clics" (e.g. the owner in the admin view). */
  extraColumns?: Column<T>[];
  caption: string;
};

const shortLinkClass =
  'truncate rounded-sm font-mono font-medium text-foreground underline-offset-4 decoration-primary decoration-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50';

function LinkStatusAndTags({ link }: { link: LinkItem }) {
  const [now] = useState(() => Date.now());
  const isExpired = link.expiresAt !== null && Date.parse(link.expiresAt) <= now;
  const isExhausted = link.maxClicks !== null && link.totalClicks >= link.maxClicks;
  if (link.isActive && !isExpired && !isExhausted && link.tags.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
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
      {link.tags.map((tag) => (
        <TagBadge key={tag.id} name={tag.name} color={tag.color} />
      ))}
    </div>
  );
}

function Destination({ link }: { link: LinkItem }) {
  const awaitingTitle = useAwaitingMetadata(link);
  return (
    <div className="flex min-w-0 flex-col">
      {awaitingTitle ? (
        <PendingTitle className="text-sm" />
      ) : (
        <span className="flex min-w-0 items-center gap-2">
          <LinkFavicon url={link.url} />
          <span className="truncate text-sm">{link.title ?? displayHost(link.url)}</span>
        </span>
      )}
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        title={link.url}
        className="truncate text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {link.url}
      </a>
      <LinkStatusAndTags link={link} />
    </div>
  );
}

function ShortLink({ link, className }: { link: LinkItem; className?: string }) {
  return (
    <a href={link.shortUrl} target="_blank" rel="noopener noreferrer" className={className}>
      {displayShortUrl(link.shortUrl)}
    </a>
  );
}

/** Small screens: one card per link, with the same data and actions as a table row. */
function LinkCards<T extends LinkItem>({
  links,
  actions,
  extraColumns,
  caption,
}: Required<LinksTableProps<T>>) {
  return (
    <ul className="flex flex-col gap-3 md:hidden" aria-label={caption}>
      {links.map((link) => (
        <li
          key={link.code}
          className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-sm"
          data-testid={`link-card-${link.code}`}
        >
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <ShortLink link={link} className={cn(shortLinkClass, 'text-base')} />
              <Destination link={link} />
            </div>
            <CopyButton
              value={link.shortUrl}
              label="Copiar enlace corto"
              variant="outline"
              size="icon"
              className="size-10"
            />
          </div>

          {extraColumns.length > 0 && (
            <dl className="flex flex-col gap-2">
              {extraColumns.map((column) => (
                <div key={column.header} className="flex min-w-0 items-baseline gap-2">
                  <dt className="w-24 shrink-0 text-xs text-muted-foreground">{column.header}</dt>
                  <dd className="min-w-0 flex-1">{column.cell(link)}</dd>
                </div>
              ))}
            </dl>
          )}

          <div className="flex items-center justify-between gap-2 border-t pt-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MousePointerClickIcon className="size-3.5" aria-hidden="true" />
                <span className="font-medium text-foreground tabular-nums">
                  {formatNumber(link.totalClicks)}
                </span>{' '}
                clics
              </span>
              <time dateTime={link.createdAt}>{formatDate(link.createdAt)}</time>
            </div>
            <div className="flex shrink-0 items-center gap-1 *:data-[slot=button]:size-10">
              {actions(link)}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function LinksTable<T extends LinkItem>({
  links,
  actions,
  extraColumns = [],
  caption,
}: LinksTableProps<T>) {
  return (
    <>
      <LinkCards links={links} actions={actions} extraColumns={extraColumns} caption={caption} />
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <Table className="table-fixed">
          <caption className="sr-only">{caption}</caption>
          <TableHeader className="bg-muted/60">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-56 pl-4 text-xs font-medium text-muted-foreground lg:w-64">
                Enlace corto
              </TableHead>
              <TableHead className="text-xs font-medium text-muted-foreground">Destino</TableHead>
              {extraColumns.map((column) => (
                <TableHead
                  key={column.header}
                  className={cn('text-xs font-medium text-muted-foreground', column.className)}
                >
                  {column.header}
                </TableHead>
              ))}
              <TableHead className="w-20 text-right text-xs font-medium text-muted-foreground">
                Clics
              </TableHead>
              <TableHead className="hidden w-32 text-xs font-medium text-muted-foreground lg:table-cell">
                Creado
              </TableHead>
              <TableHead className="w-14 pr-4">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {links.map((link) => (
              <TableRow key={link.code} data-testid={`link-row-${link.code}`} className="group/row">
                <TableCell className="py-3 pl-4">
                  <div className="flex min-w-0 items-center gap-1">
                    <ShortLink link={link} className={cn(shortLinkClass, 'text-sm')} />
                    <CopyButton
                      value={link.shortUrl}
                      label="Copiar enlace corto"
                      variant="ghost"
                      size="icon-xs"
                      className="text-muted-foreground opacity-70 group-hover/row:opacity-100 focus-visible:opacity-100"
                    />
                  </div>
                </TableCell>
                <TableCell className="py-3">
                  <Destination link={link} />
                </TableCell>
                {extraColumns.map((column) => (
                  <TableCell key={column.header} className={cn('py-3', column.className)}>
                    {column.cell(link)}
                  </TableCell>
                ))}
                <TableCell className="py-3 text-right font-medium tabular-nums">
                  {formatNumber(link.totalClicks)}
                </TableCell>
                <TableCell className="hidden py-3 text-muted-foreground lg:table-cell">
                  <time dateTime={link.createdAt}>{formatDate(link.createdAt)}</time>
                </TableCell>
                <TableCell className="py-3 pr-4">
                  <div className="flex justify-end">{actions(link)}</div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

export function LinksTableSkeleton({ rows = 5 }: { rows?: number }) {
  const items = Array.from({ length: rows }, (_, index) => index);
  return (
    <div role="status" aria-busy="true" aria-label="Cargando enlaces">
      <div className="flex flex-col gap-3 md:hidden">
        {items.map((index) => (
          <div key={index} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <div className="flex justify-between border-t pt-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="size-8" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <Skeleton className="h-10 rounded-none" />
        {items.map((index) => (
          <div key={index} className="flex items-center gap-4 border-t px-4 py-3.5">
            <Skeleton className="h-4 w-40" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-2/3" />
            </div>
            <Skeleton className="h-4 w-10" />
            <Skeleton className="size-8" />
          </div>
        ))}
      </div>
    </div>
  );
}
