import { Trash2Icon } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { displayShortUrl } from '@/lib/format';

type DeleteLinkButtonProps = {
  shortUrl: string;
  onConfirm: () => void;
  isPending?: boolean;
  /** Extra sentence for the confirmation, e.g. the owner in the admin view. */
  detail?: string;
  /** Controlled mode without a trigger, e.g. opened from a row actions menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** Icon button + confirmation dialog for deleting a short link. */
export function DeleteLinkButton({
  shortUrl,
  onConfirm,
  isPending,
  detail,
  open,
  onOpenChange,
}: DeleteLinkButtonProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {open === undefined && (
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={isPending}
            aria-label={`Borrar ${displayShortUrl(shortUrl)}`}
            title="Borrar"
          >
            {isPending ? <Spinner /> : <Trash2Icon aria-hidden="true" />}
          </Button>
        </AlertDialogTrigger>
      )}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Borrar este enlace?</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="font-mono">{displayShortUrl(shortUrl)}</span> dejará de funcionar y se
            perderán sus estadísticas. Esta acción no se puede deshacer.
            {detail && <span className="mt-2 block">{detail}</span>}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            Borrar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
