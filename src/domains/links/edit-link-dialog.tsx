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
import { isApiError } from '@/lib/api-client';
import { errorMessage } from '@/lib/errors';
import { displayShortUrl } from '@/lib/format';
import { typeboxResolver } from '@/lib/typebox-resolver';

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

  const setOpen = (next: boolean) => {
    if (updateLink.isPending) return;
    if (onOpenChangeProp) onOpenChangeProp(next);
    else setOpenState(next);
    if (!next) reset({ url: link.url, title: link.title ?? '' });
  };

  const onSubmit = handleSubmit(async ({ url, title }) => {
    try {
      await updateLink.mutateAsync({
        code: link.code,
        url: normalizeUrlInput(url),
        title: title.trim() || null,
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
