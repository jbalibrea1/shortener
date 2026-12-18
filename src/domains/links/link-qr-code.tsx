import { DownloadIcon } from 'lucide-react';
import { useState } from 'react';
import { downloadQRCode, type FileType, QRCode, type QRRenderOptions } from 'react-qrcode-logo';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type LinkQrCodeProps = {
  value: string;
  /** Used in the downloaded file name. */
  code: string;
  size?: number;
};

const COLOR_PRESETS = [
  { label: 'Negro', value: '#000000' },
  { label: 'Azul', value: '#1d4ed8' },
  { label: 'Verde', value: '#15803d' },
  { label: 'Morado', value: '#7e22ce' },
  { label: 'Ámbar', value: '#b45309' },
] as const;

const EXPORT_SIZES = [256, 512, 1024] as const;
const QR_STYLES = [
  { label: 'Cuadrado', value: 'squares' },
  { label: 'Puntos', value: 'dots' },
] as const;

// Heavy: always load it through `LazyLinkQrCode` so it gets its own chunk.
export default function LinkQrCode({ value, code, size = 200 }: LinkQrCodeProps) {
  const [fgColor, setFgColor] = useState<string>('#000000');
  const [qrStyle, setQrStyle] = useState<'squares' | 'dots'>('squares');
  const [exportSize, setExportSize] = useState<number>(512);

  const options: QRRenderOptions = {
    value,
    size,
    ecLevel: 'M',
    quietZone: 12,
    fgColor,
    bgColor: '#ffffff',
    qrStyle,
  };

  const download = async (format: FileType) => {
    try {
      await downloadQRCode({ ...options, size: exportSize }, format, `qr-${code}`);
    } catch {
      toast.error('No se ha podido descargar el QR.');
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="overflow-hidden rounded-lg border bg-white">
        <QRCode {...options} id={`qr-${code}`} />
      </div>

      <div className="flex w-full flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Color</span>
          <div className="flex items-center gap-1.5" role="group" aria-label="Color del QR">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                aria-label={preset.label}
                aria-pressed={fgColor === preset.value}
                onClick={() => setFgColor(preset.value)}
                className={cn(
                  'size-6 rounded-full border transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                  fgColor === preset.value
                    ? 'scale-110 ring-2 ring-ring ring-offset-2 ring-offset-background'
                    : 'hover:scale-105',
                )}
                style={{ backgroundColor: preset.value }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Estilo</span>
          <div className="flex items-center gap-1" role="group" aria-label="Estilo del QR">
            {QR_STYLES.map((style) => (
              <Button
                key={style.value}
                type="button"
                variant={qrStyle === style.value ? 'secondary' : 'ghost'}
                size="xs"
                aria-pressed={qrStyle === style.value}
                onClick={() => setQrStyle(style.value)}
              >
                {style.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Tamaño</span>
          <div className="flex items-center gap-1" role="group" aria-label="Tamaño de descarga">
            {EXPORT_SIZES.map((s) => (
              <Button
                key={s}
                type="button"
                variant={exportSize === s ? 'secondary' : 'ghost'}
                size="xs"
                aria-pressed={exportSize === s}
                onClick={() => setExportSize(s)}
              >
                {s}px
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex w-full gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => void download('png')}
        >
          <DownloadIcon aria-hidden="true" data-icon="inline-start" />
          PNG
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => void download('webp')}
        >
          <DownloadIcon aria-hidden="true" data-icon="inline-start" />
          WebP
        </Button>
      </div>
    </div>
  );
}
