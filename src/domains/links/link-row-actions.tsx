import { Link } from '@tanstack/react-router';
import {
  BarChart3Icon,
  CopyIcon,
  ExternalLinkIcon,
  MoreHorizontalIcon,
  QrCodeIcon,
  Trash2Icon,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { DeleteLinkButton } from '@/domains/links/delete-link-button';
import { LinkQrDialog } from '@/domains/links/link-qr-dialog';
import type { LinkItem } from '@/domains/links/links.queries';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { displayShortUrl } from '@/lib/format';

type LinkRowActionsProps = {
  link: LinkItem;
  onDelete: () => void;
  isDeleting?: boolean;
  /** Adds "Estadísticas" (the owner's own links). */
  showStats?: boolean;
  /** Extra sentence for the delete confirmation. */
  deleteDetail?: string;
};

/** data-table style "⋯" menu. The dialogs live outside the menu so they survive it closing. */
export function LinkRowActions({
  link,
  onDelete,
  isDeleting = false,
  showStats = false,
  deleteDetail,
}: LinkRowActionsProps) {
  const [qrOpen, setQrOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { copy } = useCopyToClipboard();
  const label = displayShortUrl(link.shortUrl);

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={isDeleting}
            aria-label={`Acciones para ${label}`}
            className="text-muted-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground"
          >
            {isDeleting ? <Spinner /> : <MoreHorizontalIcon aria-hidden="true" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => void copy(link.shortUrl)}>
              <CopyIcon aria-hidden="true" />
              Copiar enlace
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={link.shortUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLinkIcon aria-hidden="true" />
                Abrir
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setQrOpen(true)}>
              <QrCodeIcon aria-hidden="true" />
              Código QR
            </DropdownMenuItem>
            {showStats && (
              <DropdownMenuItem asChild>
                <Link to="/dashboard/links/$code" params={{ code: link.code }}>
                  <BarChart3Icon aria-hidden="true" />
                  Estadísticas
                </Link>
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
            <Trash2Icon aria-hidden="true" />
            Borrar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LinkQrDialog
        shortUrl={link.shortUrl}
        code={link.code}
        open={qrOpen}
        onOpenChange={setQrOpen}
      />
      <DeleteLinkButton
        shortUrl={link.shortUrl}
        detail={deleteDetail}
        onConfirm={onDelete}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
      />
    </>
  );
}
