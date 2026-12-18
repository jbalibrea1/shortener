import { PencilIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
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
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import {
  EditLinkFormSchema,
  type EditLinkFormValues,
  normalizeUrlInput,
} from '@/domains/links/link-form.schema';
import { type LinkItem, useUpdateLink } from '@/domains/links/links.queries';
import { parseMaxClicksInput } from '@/domains/links/max-clicks.shared';
import { TagSelector } from '@/domains/links/tag-selector';
import { isApiError } from '@/lib/api-client';
import { errorMessage } from '@/lib/errors';
import { displayShortUrl } from '@/lib/format';
import { typeboxResolver } from '@/lib/typebox-resolver';

function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type EditLinkDialogProps = {
  link: LinkItem;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
};

export function EditLinkDialog({
  link,
  open: openProp,
  onOpenChange: onOpenChangeProp,
  showTrigger = false,
}: EditLinkDialogProps) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const updateLink = useUpdateLink();
  const [isActive, setIsActive] = useState(link.isActive);
  const [expiresLocal, setExpiresLocal] = useState(() => toLocalDateTimeInput(link.expiresAt));
  const [maxClicksText, setMaxClicksText] = useState(() => link.maxClicks?.toString() ?? '');
  const [tagIds, setTagIds] = useState<string[]>(() => link.tags.map((tag) => tag.id));

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<EditLinkFormValues>({
    resolver: typeboxResolver(EditLinkFormSchema),
    values: { url: link.url, title: link.title ?? '' },
  });

  const syncExtraFields = () => {
    setIsActive(link.isActive);
    setExpiresLocal(toLocalDateTimeInput(link.expiresAt));
    setMaxClicksText(link.maxClicks?.toString() ?? '');
    setTagIds(link.tags.map((tag) => tag.id));
  };

  const setOpen = (next: boolean) => {
    if (updateLink.isPending) return;
    if (onOpenChangeProp) onOpenChangeProp(next);
    else setOpenState(next);
    if (next) syncExtraFields();
    else reset({ url: link.url, title: link.title ?? '' });
  };

  const onSubmit = handleSubmit(async ({ url, title }) => {
    const maxClicks = parseMaxClicksInput(maxClicksText);
    if (maxClicks === undefined) {
      toast.error('El límite de clics debe ser un número entero mayor que 0.');
      return;
    }
    try {
      await updateLink.mutateAsync({
        code: link.code,
        url: normalizeUrlInput(url),
        title: title.trim() || null,
        isActive,
        expiresAt: expiresLocal ? new Date(expiresLocal).toISOString() : null,
        // Only when changed: any update of the limit resets its Redis counter.
        ...(maxClicks !== link.maxClicks ? { maxClicks } : {}),
        tagIds,
      });
      toast.success('Enlace actualizado');
      setOpen(false);
    } catch (error) {
      if (isApiError(error) && error.status === 400) {
        setError(
          'url',
          { type: 'server', message: 'Esa URL no es válida o no está permitida.' },
          { shouldFocus: true },
        );
        return;
      }
      toast.error(errorMessage(error, 'No se ha podido actualizar el enlace.'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {showTrigger && (
        <DialogTrigger asChild>
          <Button variant="outline">
            <PencilIcon aria-hidden="true" data-icon="inline-start" />
            Editar
          </Button>
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar enlace</DialogTitle>
          <DialogDescription className="font-mono break-all">
            {displayShortUrl(link.shortUrl)}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field data-invalid={errors.url ? true : undefined}>
            <FieldLabel htmlFor={`edit-url-${link.code}`}>URL de destino</FieldLabel>
            <Input
              id={`edit-url-${link.code}`}
              type="url"
              inputMode="url"
              aria-invalid={errors.url ? true : undefined}
              {...register('url')}
            />
            {errors.url && <FieldError>{errors.url.message}</FieldError>}
          </Field>
          <Field data-invalid={errors.title ? true : undefined}>
            <FieldLabel htmlFor={`edit-title-${link.code}`}>Título (opcional)</FieldLabel>
            <Input
              id={`edit-title-${link.code}`}
              type="text"
              placeholder="Título descriptivo"
              aria-invalid={errors.title ? true : undefined}
              {...register('title')}
            />
            {errors.title && <FieldError>{errors.title.message}</FieldError>}
          </Field>
          <Field>
            <FieldLabel htmlFor={`edit-expires-${link.code}`}>Caducidad (opcional)</FieldLabel>
            <div className="flex items-center gap-2">
              <Input
                id={`edit-expires-${link.code}`}
                type="datetime-local"
                value={expiresLocal}
                onChange={(event) => setExpiresLocal(event.target.value)}
                className="flex-1"
              />
              {expiresLocal && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setExpiresLocal('')}>
                  Quitar
                </Button>
              )}
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor={`edit-max-clicks-${link.code}`}>
              Límite de clics (opcional)
            </FieldLabel>
            <Input
              id={`edit-max-clicks-${link.code}`}
              type="number"
              inputMode="numeric"
              min={1}
              placeholder="Sin límite"
              value={maxClicksText}
              onChange={(event) => setMaxClicksText(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel>Etiquetas</FieldLabel>
            <TagSelector selectedIds={tagIds} onChange={setTagIds} />
          </Field>
          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
              className="size-4 rounded border-input accent-primary"
            />
            <span>Enlace activo (si lo desmarcas, responderá 410 hasta reactivarlo)</span>
          </label>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={updateLink.isPending}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={updateLink.isPending}>
              {updateLink.isPending && <Spinner data-icon="inline-start" />}
              Guardar cambios
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
