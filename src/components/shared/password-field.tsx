import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { type ComponentProps, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

type PasswordFieldProps = Omit<ComponentProps<typeof Input>, 'type'> & {
  label: string;
  description?: string;
  error?: string;
};

/** Same contract as `TextField`, for passwords, with a show/hide toggle. */
export function PasswordField({
  label,
  description,
  error,
  id,
  className,
  ...inputProps
}: PasswordFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const descriptionId = `${inputId}-description`;
  const describedBy = [description ? descriptionId : null, error ? errorId : null]
    .filter(Boolean)
    .join(' ');
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOffIcon : EyeIcon;

  return (
    <Field data-invalid={error ? true : undefined} className={className}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <div className="relative">
        <Input
          id={inputId}
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className="pr-11"
          {...inputProps}
        />
        <div className="absolute inset-y-0 right-0.5 flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground pointer-coarse:size-9"
            onClick={() => setVisible((current) => !current)}
            // Fixed name + aria-pressed: screen readers announce "Mostrar contraseña, pulsado".
            aria-label="Mostrar contraseña"
            title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            aria-pressed={visible}
            aria-controls={inputId}
          >
            <Icon aria-hidden="true" />
          </Button>
        </div>
      </div>
      {description && <FieldDescription id={descriptionId}>{description}</FieldDescription>}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}
