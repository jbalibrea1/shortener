import { GlobeIcon } from 'lucide-react';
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

export function LinksTable<T extends LinkItem>({
  links,
  actions,
  extraColumns = [],
  caption,
}: LinksTableProps<T>) {
  return (
    <Table className="table-fixed">
      <caption className="sr-only">{caption}</caption>
      <TableHeader>
        <TableRow>
          <TableHead className="md:w-48">Enlace corto</TableHead>
          <TableHead className="hidden md:table-cell md:w-72 lg:w-auto">Destino</TableHead>
          {extraColumns.map((column) => (
            <TableHead key={column.header} className={column.className}>
              {column.header}
            </TableHead>
          ))}
          <TableHead className="w-16 text-right md:w-20">Clics</TableHead>
          <TableHead className="hidden w-32 lg:table-cell">Creado</TableHead>
          <TableHead className="w-28 text-right md:w-36">
            <span className="sr-only">Acciones</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {links.map((link) => (
          <TableRow key={link.code} data-testid={`link-row-${link.code}`}>
            <TableCell>
              <div className="flex items-center gap-1">
                <a
                  href={link.shortUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="truncate font-mono text-sm font-medium underline-offset-4 hover:underline"
                >
                  {displayShortUrl(link.shortUrl)}
                </a>
                <CopyButton
                  value={link.shortUrl}
                  label="Copiar enlace corto"
                  variant="ghost"
                  size="icon-xs"
                />
              </div>
              {/* The destination column is hidden on small screens: keep its host visible here. */}
              <span
                className="block truncate text-xs text-muted-foreground md:hidden"
                title={link.url}
              >
                {displayHost(link.url)}
              </span>
            </TableCell>
            <TableCell className="hidden md:table-cell">
              <Destination link={link} />
            </TableCell>
            {extraColumns.map((column) => (
              <TableCell key={column.header} className={column.className}>
                {column.cell(link)}
              </TableCell>
            ))}
            <TableCell className="text-right tabular-nums">
              {formatNumber(link.totalClicks)}
            </TableCell>
            <TableCell className="hidden text-muted-foreground lg:table-cell">
              <time dateTime={link.createdAt}>{formatDate(link.createdAt)}</time>
            </TableCell>
            <TableCell>
              <div className="flex justify-end gap-1">{actions(link)}</div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function LinksTableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      className="flex flex-col gap-2"
      role="status"
      aria-busy="true"
      aria-label="Cargando enlaces"
    >
      {Array.from({ length: rows }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
        <Skeleton key={index} className="h-12 w-full" />
      ))}
    </div>
  );
}
