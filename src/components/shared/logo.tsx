import { Link } from '@tanstack/react-router';
import { Link2Icon } from 'lucide-react';
import { cn } from '@/lib/utils';

type LogoProps = {
  className?: string;
  onClick?: () => void;
};

/** Brand mark + wordmark, linking home. */
export function Logo({ className, onClick }: LogoProps) {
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
        className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs"
        aria-hidden="true"
      >
        <Link2Icon className="size-4" />
      </span>
      Shortener
    </Link>
  );
}
