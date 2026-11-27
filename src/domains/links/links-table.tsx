import { GlobeIcon, MousePointerClickIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { CopyButton } from '@/components/shared/copy-button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { LinkItem } from '@/domains/links/links.queries';
import { displayHost, displayShortUrl, formatDate, formatNumber } from '@/lib/format';

type Column<T> = {
  header: string;
  cell: (link: T) => ReactNode;
  className?: string;
};

type LinksTableProps<T extends LinkItem> = {
  links: T[];
  /** Row actions (QR, stats, delete...). */
  actions: (link: T) => ReactNode;
  /** Extra columns inserted before "Clics" (e.g. the owner in the admin view). */
  extraColumns?: Column<T>[];
  caption: string;
};

function Destination({ link }: { link: LinkItem }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <GlobeIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{link.title ?? displayHost(link.url)}</span>
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          title={link.url}
          className="truncate text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          {link.url}
        </a>
      </div>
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
          className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-sm shadow-xs"
          data-testid={`link-card-${link.code}`}
        >
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <ShortLink
                link={link}
                className="truncate font-mono text-base font-semibold text-primary underline-offset-4 hover:underline"
              />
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
      <div className="hidden overflow-hidden rounded-xl border bg-card shadow-xs md:block">
        <Table className="table-fixed">
          <caption className="sr-only">{caption}</caption>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-60 pl-4">Enlace corto</TableHead>
              <TableHead>Destino</TableHead>
              {extraColumns.map((column) => (
                <TableHead key={column.header} className={column.className}>
                  {column.header}
                </TableHead>
              ))}
              <TableHead className="w-20 text-right">Clics</TableHead>
              <TableHead className="hidden w-32 lg:table-cell">Creado</TableHead>
              <TableHead className="w-32 pr-4 text-right">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {links.map((link) => (
              <TableRow key={link.code} data-testid={`link-row-${link.code}`}>
                <TableCell className="pl-4">
                  <div className="flex min-w-0 items-center gap-1">
                    <ShortLink
                      link={link}
                      className="truncate font-mono text-sm font-medium text-primary underline-offset-4 hover:underline"
                    />
                    <CopyButton
                      value={link.shortUrl}
                      label="Copiar enlace corto"
                      variant="ghost"
                      size="icon-xs"
                    />
                  </div>
                </TableCell>
                <TableCell>
                  <Destination link={link} />
                </TableCell>
                {extraColumns.map((column) => (
                  <TableCell key={column.header} className={column.className}>
                    {column.cell(link)}
                  </TableCell>
                ))}
                <TableCell className="text-right font-medium tabular-nums">
                  {formatNumber(link.totalClicks)}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  <time dateTime={link.createdAt}>{formatDate(link.createdAt)}</time>
                </TableCell>
                <TableCell className="pr-4">
                  <div className="flex justify-end gap-1">{actions(link)}</div>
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
              <Skeleton className="h-8 w-28" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <Skeleton className="h-10 rounded-none" />
        {items.map((index) => (
          <div key={index} className="flex items-center gap-4 border-t px-4 py-3">
            <Skeleton className="h-4 w-36" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-2/3" />
            </div>
            <Skeleton className="h-4 w-10" />
            <Skeleton className="h-8 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}
