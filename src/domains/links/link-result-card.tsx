import { Link } from '@tanstack/react-router';
import { BarChart3Icon, CheckIcon, ExternalLinkIcon, Share2Icon } from 'lucide-react';
import { CopyButton } from '@/components/shared/copy-button';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LazyLinkQrCode } from '@/domains/links/lazy-link-qr-code';
import type { LinkItem } from '@/domains/links/links.queries';

type LinkResultCardProps = {
  link: LinkItem;
  /** Signed-in users get a shortcut to the link's stats. */
  showStatsLink?: boolean;
};

function canShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export function LinkResultCard({ link, showStatsLink = false }: LinkResultCardProps) {
  const share = async () => {
    try {
      await navigator.share({ title: link.title ?? 'Enlace corto', url: link.shortUrl });
    } catch {
      // The user dismissed the share sheet (AbortError): nothing to report.
    }
  };

  return (
    <Card
      className="w-full text-left motion-safe:duration-300 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2"
      aria-live="polite"
    >
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2">
            <span
              className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
              aria-hidden="true"
            >
              <CheckIcon className="size-3.5" strokeWidth={3} />
            </span>
            Tu enlace está listo
          </h2>
        </CardTitle>
        <CardDescription className="truncate" title={link.url}>
          Redirige a {link.url}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <a
            href={link.shortUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border bg-muted/50 px-3 py-2.5 font-mono text-lg font-medium break-all text-foreground underline-offset-4 decoration-primary decoration-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-xl"
            data-testid="short-url"
          >
            {link.shortUrl}
          </a>
          <div className="flex flex-wrap gap-2">
            <CopyButton
              value={link.shortUrl}
              label="Copiar enlace corto"
              showLabel
              variant="default"
            />
            <Button variant="outline" asChild>
              <a href={link.shortUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLinkIcon aria-hidden="true" data-icon="inline-start" />
                Abrir
              </a>
            </Button>
            {canShare() && (
              <Button variant="outline" onClick={() => void share()}>
                <Share2Icon aria-hidden="true" data-icon="inline-start" />
                Compartir
              </Button>
            )}
            {showStatsLink && (
              <Button variant="ghost" asChild>
                <Link to="/dashboard/links/$code" params={{ code: link.code }}>
                  <BarChart3Icon aria-hidden="true" data-icon="inline-start" />
                  Ver estadísticas
                </Link>
              </Button>
            )}
          </div>
        </div>
        <div className="self-center sm:self-start">
          <LazyLinkQrCode value={link.shortUrl} code={link.code} size={144} />
        </div>
      </CardContent>
    </Card>
  );
}
