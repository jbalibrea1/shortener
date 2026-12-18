import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import {
  CreateLinkFormSchema,
  type CreateLinkFormValues,
  normalizeUrlInput,
} from '@/domains/links/link-form.schema';
import { type LinkItem, useCreateLink } from '@/domains/links/links.queries';
import { parseMaxClicksInput } from '@/domains/links/max-clicks.shared';
import { TagSelector } from '@/domains/links/tag-selector';
import type { UrlRejection } from '@/domains/links/url-rules.shared';
import { isApiError } from '@/lib/api-client';
import { errorMessage, isRecord } from '@/lib/errors';
import { typeboxResolver } from '@/lib/typebox-resolver';
import { cn } from '@/lib/utils';

// Spanish copy of URL_REJECTION_MESSAGES (the API returns them in English). Typed by the
// server's UrlRejection union, so a new rejection reason fails to compile until it is added here.
const URL_REJECTION_MESSAGES_ES: Record<UrlRejection, string> = {
  invalid: 'Esa URL no es válida. Revisa que esté bien escrita (p. ej. https://ejemplo.com).',
  too_long: 'La URL es demasiado larga.',
  protocol: 'Solo se pueden acortar enlaces http:// o https://.',
  credentials: 'Las URLs con usuario o contraseña no están permitidas.',
  own_domain: 'No se pueden acortar enlaces a este mismo sitio.',
  private_address: 'No se permiten enlaces a direcciones privadas o locales.',
  local_hostname: 'No se permiten enlaces a nombres de host locales.',
};

function isUrlRejection(value: unknown): value is UrlRejection {
  return typeof value === 'string' && Object.hasOwn(URL_REJECTION_MESSAGES_ES, value);
}

function createLinkErrorMessage(error: unknown): string {
  if (isApiError(error) && error.status === 400 && isRecord(error.value)) {
    const { reason } = error.value;
    if (error.value.code === 'INVALID_URL' && isUrlRejection(reason)) {
      return URL_REJECTION_MESSAGES_ES[reason];
    }
    return URL_REJECTION_MESSAGES_ES.invalid;
  }
  return errorMessage(error, 'No se ha podido acortar el enlace. Inténtalo de nuevo.');
}

type CreateLinkFormProps = {
  onCreated: (link: LinkItem) => void;
  /** `hero` = large single-row input for the landing page. */
  variant?: 'hero' | 'compact';
  allowCustomCode?: boolean;
  autoFocus?: boolean;
};

export function CreateLinkForm({
  onCreated,
  variant = 'compact',
  allowCustomCode = false,
  autoFocus,
}: CreateLinkFormProps) {
  const createLink = useCreateLink();
  const [expiresLocal, setExpiresLocal] = useState('');
  const [maxClicksText, setMaxClicksText] = useState('');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<CreateLinkFormValues>({
    resolver: typeboxResolver(CreateLinkFormSchema),
    defaultValues: { url: '', customCode: '' },
  });

  const onSubmit = handleSubmit(async ({ url, customCode }) => {
    const trimmedCode = customCode?.trim();
    const expiresAt = expiresLocal ? new Date(expiresLocal).toISOString() : undefined;
    const maxClicks = parseMaxClicksInput(maxClicksText);
    if (maxClicks === undefined) {
      toast.error('El límite de clics debe ser un número entero mayor que 0.');
      return;
    }
    try {
      const link = await createLink.mutateAsync({
        url: normalizeUrlInput(url),
        ...(trimmedCode ? { customCode: trimmedCode } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        ...(maxClicks ? { maxClicks } : {}),
        ...(tagIds.length > 0 ? { tagIds } : {}),
      });
      reset();
      setExpiresLocal('');
      setMaxClicksText('');
      setTagIds([]);
      onCreated(link);
    } catch (error) {
      if (isApiError(error) && isRecord(error.value)) {
        if (error.value.code === 'CODE_TAKEN') {
          setError(
            'customCode',
            { type: 'server', message: 'Ese alias ya está en uso. Prueba con otro.' },
            { shouldFocus: true },
          );
          return;
        }
        if (error.value.code === 'INVALID_CODE' || (error.status === 400 && !error.value.reason)) {
          setError(
            'customCode',
            { type: 'server', message: 'Ese alias no es válido o está reservado.' },
            { shouldFocus: true },
          );
          return;
        }
      }
      setError(
        'url',
        { type: 'server', message: createLinkErrorMessage(error) },
        { shouldFocus: true },
      );
    }
  });

  const urlError = errors.url?.message;
  const codeError = errors.customCode?.message;
  const isHero = variant === 'hero';

  return (
    <form onSubmit={onSubmit} noValidate className="flex w-full flex-col gap-3">
      <Field data-invalid={urlError ? true : undefined}>
        <FieldLabel htmlFor="create-link-url" className={cn(isHero && 'sr-only')}>
          URL que quieres acortar
        </FieldLabel>
        <div className={cn('flex gap-2', isHero ? 'flex-col sm:flex-row' : 'flex-col')}>
          <Input
            id="create-link-url"
            type="url"
            inputMode="url"
            autoComplete="url"
            placeholder="https://ejemplo.com/una-url-muy-larga"
            autoFocus={autoFocus}
            aria-invalid={urlError ? true : undefined}
            aria-describedby={urlError ? 'create-link-url-error' : undefined}
            className={cn(
              isHero && 'h-11 bg-background text-base shadow-xs sm:flex-1 md:text-base',
            )}
            {...register('url')}
          />
          {(!allowCustomCode || isHero) && (
            <Button
              type="submit"
              size={isHero ? 'lg' : 'default'}
              disabled={createLink.isPending}
              className={cn(isHero && 'h-11 px-5 pointer-coarse:h-11')}
            >
              {createLink.isPending && <Spinner data-icon="inline-start" />}
              Acortar
            </Button>
          )}
        </div>
        {urlError && (
          <FieldError id="create-link-url-error" className={cn(isHero && 'px-1 pb-1 text-left')}>
            {urlError}
          </FieldError>
        )}
      </Field>

      {allowCustomCode && !isHero && (
        <>
          <Field data-invalid={codeError ? true : undefined}>
            <FieldLabel htmlFor="create-link-custom-code">
              Alias personalizado (opcional)
            </FieldLabel>
            <Input
              id="create-link-custom-code"
              type="text"
              autoComplete="off"
              placeholder="mi-enlace"
              aria-invalid={codeError ? true : undefined}
              aria-describedby={
                codeError ? 'create-link-custom-code-error' : 'create-link-custom-code-hint'
              }
              {...register('customCode')}
            />
            {codeError ? (
              <FieldError id="create-link-custom-code-error">{codeError}</FieldError>
            ) : (
              <FieldDescription id="create-link-custom-code-hint">
                4–16 caracteres: letras, números, - o _.
              </FieldDescription>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor="create-link-expires">Caducidad (opcional)</FieldLabel>
            <Input
              id="create-link-expires"
              type="datetime-local"
              value={expiresLocal}
              onChange={(event) => setExpiresLocal(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="create-link-max-clicks">Límite de clics (opcional)</FieldLabel>
            <Input
              id="create-link-max-clicks"
              type="number"
              inputMode="numeric"
              min={1}
              placeholder="Sin límite (1 = un solo uso)"
              value={maxClicksText}
              onChange={(event) => setMaxClicksText(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel>Etiquetas (opcional)</FieldLabel>
            <TagSelector selectedIds={tagIds} onChange={setTagIds} />
          </Field>
          <Button type="submit" disabled={createLink.isPending}>
            {createLink.isPending && <Spinner data-icon="inline-start" />}
            Acortar
          </Button>
        </>
      )}
    </form>
  );
}
