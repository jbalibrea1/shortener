import { Link } from '@tanstack/react-router';
import { BarChart3Icon, ExternalLinkIcon, PlusIcon, Share2Icon } from 'lucide-react';
import { useState } from 'react';
import { CopyButton } from '@/components/shared/copy-button';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { CreateLinkForm } from '@/domains/links/create-link-form';
import { LazyLinkQrCode } from '@/domains/links/lazy-link-qr-code';
import type { LinkItem } from '@/domains/links/links.queries';

type CreateLinkDialogProps = {
  triggerLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
};

function canShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export function CreateLinkDialog({
  triggerLabel = 'Nuevo enlace',
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  hideTrigger = false,
}: CreateLinkDialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [created, setCreated] = useState<LinkItem | null>(null);

  const open = controlledOpen ?? uncontrolledOpen;

  const onOpenChange = (next: boolean) => {
    if (controlledOnOpenChange) controlledOnOpenChange(next);
    else setUncontrolledOpen(next);
    if (!next) setCreated(null);
  };

  const share = async () => {
    if (!created) return;
    try {
      await navigator.share({ title: created.title ?? 'Enlace corto', url: created.shortUrl });
    } catch {
      // The user dismissed the share sheet (AbortError): nothing to report.
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {!hideTrigger && (
        <DialogTrigger asChild>
          <Button>
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {triggerLabel}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className={created ? 'max-h-[90vh] overflow-y-auto sm:max-w-lg' : undefined}>
        <DialogHeader>
          <DialogTitle>{created ? 'Enlace creado' : 'Nuevo enlace'}</DialogTitle>
          <DialogDescription>
            {created ? `Redirige a ${created.url}` : 'Pega la URL larga que quieres acortar.'}
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <div className="flex flex-col gap-4" aria-live="polite">
            <a
              href={created.shortUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border bg-muted/50 px-3 py-2.5 font-mono text-base font-medium break-all text-foreground underline-offset-4 decoration-primary decoration-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              data-testid="created-short-url"
            >
              {created.shortUrl}
            </a>

            <div className="flex flex-wrap gap-2">
              <CopyButton
                value={created.shortUrl}
                label="Copiar enlace corto"
                showLabel
                variant="default"
              />
              <Button variant="outline" asChild>
                <a href={created.shortUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLinkIcon aria-hidden="true" data-icon="inline-start" />
                  Abrir
                </a>
              </Button>
              {canShare() && (
                <Button variant="outline" onClick={() => void share()}>
                  <Share2Icon aria-hidden="true" data-icon="inline-start" />
                  Compartir
                </Button>
              )}
              <Button variant="ghost" asChild>
                <Link
                  to="/dashboard/links/$code"
                  params={{ code: created.code }}
                  onClick={() => onOpenChange(false)}
                >
                  <BarChart3Icon aria-hidden="true" data-icon="inline-start" />
                  Ver estadísticas
                </Link>
              </Button>
            </div>

            <div className="flex justify-center rounded-lg border bg-muted/20 p-4">
              <LazyLinkQrCode value={created.shortUrl} code={created.code} size={160} />
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setCreated(null)}>
                Crear otro
              </Button>
              <Button onClick={() => onOpenChange(false)}>Hecho</Button>
            </DialogFooter>
          </div>
        ) : (
          <CreateLinkForm onCreated={setCreated} allowCustomCode autoFocus />
        )}
      </DialogContent>
    </Dialog>
  );
}
