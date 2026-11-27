import { DownloadIcon } from 'lucide-react';
import { downloadQRCode, QRCode, type QRRenderOptions } from 'react-qrcode-logo';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

type LinkQrCodeProps = {
  value: string;
  /** Used in the downloaded file name. */
  code: string;
  size?: number;
};

/**
 * Heavy (QR encoder + canvas renderer): always load it through `LazyLinkQrCode` so it lands in
 * its own chunk. Colors are fixed black on white on purpose: scanners need maximum contrast,
 * regardless of the app theme.
 */
export default function LinkQrCode({ value, code, size = 200 }: LinkQrCodeProps) {
  const options: QRRenderOptions = {
    value,
    size,
    ecLevel: 'M',
    quietZone: 12,
    fgColor: '#000000',
    bgColor: '#ffffff',
    qrStyle: 'squares',
  };

  const download = async () => {
    try {
      // Export at 2x the on-screen size so the PNG prints sharply.
      await downloadQRCode({ ...options, size: size * 2 }, 'png', `qr-${code}`);
    } catch {
      toast.error('No se ha podido descargar el QR.');
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="overflow-hidden rounded-lg border">
        <QRCode {...options} id={`qr-${code}`} />
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => void download()}>
        <DownloadIcon aria-hidden="true" data-icon="inline-start" />
        Descargar PNG
      </Button>
    </div>
  );
}
