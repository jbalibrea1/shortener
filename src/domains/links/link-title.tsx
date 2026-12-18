import { GlobeIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isAwaitingMetadata, metadataDeadline } from '@/domains/links/link-metadata.shared';
import { displayHost } from '@/lib/format';
import { cn } from '@/lib/utils';

type TitleFields = { title: string | null; createdAt: string };

// Re-renders once when the wait window ends: polling stops returning new data by then, so
// nothing else would.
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

/** Site icon via DuckDuckGo's favicon service (the browser asks it, so the host is shared with it). */
export function LinkFavicon({ url, className }: { url: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const host = displayHost(url);

  if (failed || !URL.canParse(url)) {
    return <GlobeIcon className={cn('size-4 shrink-0 text-muted-foreground', className)} />;
  }
  return (
    <img
      src={`https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`}
      alt=""
      width={16}
      height={16}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn('size-4 shrink-0 rounded-sm', className)}
    />
  );
}
