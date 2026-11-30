import { QrCodeIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { LazyLinkQrCode } from '@/domains/links/lazy-link-qr-code';
import { displayShortUrl } from '@/lib/format';

type LinkQrDialogProps = {
  shortUrl: string;
  code: string;
  /** Show "QR" next to the icon. */
  showLabel?: boolean;
  /** Controlled mode without a trigger, e.g. opened from a row actions menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function LinkQrDialog({
  shortUrl,
  code,
  showLabel = false,
  open: openProp,
  onOpenChange,
}: LinkQrDialogProps) {
  const [openState, setOpenState] = useState(false);
  const controlled = openProp !== undefined;
  const open = openProp ?? openState;
  const setOpen = onOpenChange ?? setOpenState;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>
          <Button
            variant={showLabel ? 'outline' : 'ghost'}
            size={showLabel ? 'default' : 'icon-sm'}
            aria-label={showLabel ? undefined : 'Ver código QR'}
            title="Código QR"
          >
            <QrCodeIcon aria-hidden="true" data-icon={showLabel ? 'inline-start' : undefined} />
            {showLabel && 'QR'}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Código QR</DialogTitle>
          <DialogDescription className="break-all">{displayShortUrl(shortUrl)}</DialogDescription>
        </DialogHeader>
        {/* Rendered only while open so the QR chunk is fetched on demand. */}
        {open && <LazyLinkQrCode value={shortUrl} code={code} size={224} />}
      </DialogContent>
    </Dialog>
  );
}
