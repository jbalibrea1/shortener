import { Link } from '@tanstack/react-router';
import { Link2Icon } from 'lucide-react';
import { cn } from '@/lib/utils';

type LogoProps = {
  className?: string;
  /** E.g. `sr-only` in the collapsed sidebar, so the link keeps its accessible name. */
  wordmarkClassName?: string;
  onClick?: () => void;
};

/** Brand mark + wordmark, linking home. */
export function Logo({ className, wordmarkClassName, onClick }: LogoProps) {
  return (
    <Link
      to="/"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-10 items-center gap-2 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      <span
        className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
        aria-hidden="true"
      >
        <Link2Icon className="size-4" strokeWidth={2.25} />
      </span>
      <span className={cn('truncate', wordmarkClassName)}>Shortener</span>
    </Link>
  );
}
