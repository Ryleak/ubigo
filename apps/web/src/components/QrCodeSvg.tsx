import { useMemo } from 'preact/hooks';
import { generateQrCode } from '../lib/qr';

export interface QrCodeSvgProps {
  value: string;
  label: string;
  sizePx?: number;
}

/**
 * Pure local SVG QR code renderer. Always renders dark modules on a white quiet zone
 * regardless of theme so phone cameras can scan reliably without network calls.
 */
export default function QrCodeSvg({ value, label, sizePx = 176 }: QrCodeSvgProps) {
  const qr = useMemo(() => {
    try {
      return generateQrCode(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) {
    return (
      <p class="text-xs text-[var(--color-muted)]">Bu bağlantı uzunluğu için QR oluşturulamadı.</p>
    );
  }

  return (
    <div class="inline-flex flex-col items-center rounded-2xl border border-[var(--color-border)] bg-white p-3 shadow-xs">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
        width={sizePx}
        height={sizePx}
        shape-rendering="crispEdges"
        class="block"
      >
        <rect width={qr.viewBoxSize} height={qr.viewBoxSize} fill="#ffffff" />
        <path d={qr.pathD} fill="#111111" />
      </svg>
    </div>
  );
}
