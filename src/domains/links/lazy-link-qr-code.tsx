import { type ComponentProps, lazy, Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';

const LinkQrCode = lazy(() => import('@/domains/links/link-qr-code'));

type LazyLinkQrCodeProps = ComponentProps<typeof LinkQrCode>;

/** Code-split QR code: the encoder is only downloaded when a QR is actually shown. */
export function LazyLinkQrCode(props: LazyLinkQrCodeProps) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center gap-3">
          <Skeleton className="aspect-square w-full max-w-60 rounded-lg" />
          <Skeleton className="h-8 w-32" />
        </div>
      }
    >
      <LinkQrCode {...props} />
    </Suspense>
  );
}
