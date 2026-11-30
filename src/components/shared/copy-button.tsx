import { CheckIcon, CopyIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';

type CopyButtonProps = Omit<ComponentProps<typeof Button>, 'onClick' | 'children'> & {
  value: string;
  /** Accessible name, e.g. "Copiar enlace corto". */
  label?: string;
  /** Show the label next to the icon instead of an icon-only button. */
  showLabel?: boolean;
};

export function CopyButton({
  value,
  label = 'Copiar enlace',
  showLabel = false,
  variant = 'outline',
  size,
  ...props
}: CopyButtonProps) {
  const { copied, copy } = useCopyToClipboard();
  const Icon = copied ? CheckIcon : CopyIcon;

  return (
    <Button
      type="button"
      variant={variant}
      size={size ?? (showLabel ? 'default' : 'icon')}
      onClick={() => void copy(value)}
      aria-label={showLabel ? undefined : label}
      title={label}
      {...props}
    >
      <Icon aria-hidden="true" data-icon={showLabel ? 'inline-start' : undefined} />
      {showLabel && (copied ? 'Copiado' : 'Copiar')}
      {/* Announced to screen readers; the toast is not always read out. */}
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copiado al portapapeles' : ''}
      </span>
    </Button>
  );
}
