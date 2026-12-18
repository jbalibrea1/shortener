import { PlusIcon } from 'lucide-react';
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
import type { LinkItem } from '@/domains/links/links.queries';

type CreateLinkDialogProps = {
  triggerLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
};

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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{created ? 'Enlace creado' : 'Nuevo enlace'}</DialogTitle>
          <DialogDescription>
            {created
              ? 'Cópialo y compártelo donde quieras.'
              : 'Pega la URL larga que quieres acortar.'}
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <>
            <div className="flex items-center gap-2 rounded-md border p-3" aria-live="polite">
              <span
                className="min-w-0 flex-1 font-mono text-sm break-all"
                data-testid="created-short-url"
              >
                {created.shortUrl}
              </span>
              <CopyButton value={created.shortUrl} label="Copiar enlace corto" size="icon-sm" />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreated(null)}>
                Crear otro
              </Button>
              <Button onClick={() => onOpenChange(false)}>Hecho</Button>
            </DialogFooter>
          </>
        ) : (
          <CreateLinkForm onCreated={setCreated} allowCustomCode autoFocus />
        )}
      </DialogContent>
    </Dialog>
  );
}
