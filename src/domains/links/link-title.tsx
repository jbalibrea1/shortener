import { useEffect, useState } from 'react';
import { isAwaitingMetadata, metadataDeadline } from '@/domains/links/link-metadata.shared';
import { cn } from '@/lib/utils';

type TitleFields = { title: string | null; createdAt: string };

/**
 * True while the link has no title yet but the worker may still provide it. Re-renders once when
 * the wait window ends: polling stops returning new data by then, so nothing else would.
 */
export function useAwaitingMetadata(link: TitleFields): boolean {
  const [now, setNow] = useState(() => Date.now());
  const awaiting = isAwaitingMetadata(link, now);
  const deadline = metadataDeadline(link);

  useEffect(() => {
    if (!awaiting || deadline === null) return;
    const timeout = setTimeout(() => setNow(Date.now()), Math.max(0, deadline - Date.now()) + 50);
    return () => clearTimeout(timeout);
  }, [awaiting, deadline]);

  return awaiting;
}

export function PendingTitle({ className }: { className?: string }) {
  return (
    <span className={cn('animate-pulse truncate text-muted-foreground', className)}>
      Obteniendo título…
    </span>
  );
}
