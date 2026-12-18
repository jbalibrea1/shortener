import { Badge } from '@/components/ui/badge';
import type { TagColor } from '@/domains/links/tags.shared';
import { cn } from '@/lib/utils';

const TAG_COLOR_CLASSES: Record<TagColor, string> = {
  slate: 'border-border bg-muted/60 text-foreground',
  blue: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  rose: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  violet: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
};

export function TagBadge({
  name,
  color,
  className,
}: {
  name: string;
  color: TagColor;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn('text-xs font-normal', TAG_COLOR_CLASSES[color], className)}
    >
      {name}
    </Badge>
  );
}
