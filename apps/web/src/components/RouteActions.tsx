import { useEffect, useState } from 'preact/hooks';
import type { RouteMapsLeg } from '../lib/routes';
import { shareOrCopyUrl } from '../lib/share';
import QrCodeSvg from './QrCodeSvg';

export interface RouteActionsProps {
  routeName: string;
  canonicalUrl: string;
  legs: readonly RouteMapsLeg[];
  cityName?: string;
}

export default function RouteActions({
  routeName,
  canonicalUrl,
  legs,
  cityName = 'Ankara',
}: RouteActionsProps) {
  const [qrOpen, setQrOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const [shareUrl, setShareUrl] = useState(canonicalUrl);

  useEffect(() => {
    setShareUrl(window.location.href);
  }, []);

  async function handleShare() {
    const result = await shareOrCopyUrl(
      `${routeName} — Ubigo ${cityName}`,
      `${routeName} hazır ${cityName} rotası (Ubigo)`,
      shareUrl,
    );
    if (result.outcome !== 'aborted') {
      setShareFeedback(result.message);
    }
  }

  function handlePrint() {
    window.print();
  }

  const isMultiLeg = legs.length > 1;
  const startAppleUrl = legs[0]?.appleMapsUrl;

  return (
    <div class="space-y-4">
      {isMultiLeg && (
        <div
          role="note"
          class="no-print rounded-2xl border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] p-3.5 text-xs leading-relaxed text-[var(--color-accent-ink)]"
        >
          <strong class="font-semibold">Çok duraklı rota bölme:</strong> Google Maps tek bağlantıda
          en fazla 10 durak desteklediği için bu rota kesintisiz bağlantı noktasıyla{' '}
          <strong class="font-semibold">{legs.length} bölüme</strong> ayrıldı.
        </div>
      )}

      <div class="no-print flex flex-wrap items-center gap-2.5 text-sm font-semibold">
        {legs.map((leg) => (
          <a
            key={leg.partNumber}
            href={leg.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-accent)] px-4 text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)]"
          >
            {leg.label} ↗
          </a>
        ))}

        {startAppleUrl && (
          <a
            href={startAppleUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-4 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
          >
            Apple Harita (Başlangıç) ↗
          </a>
        )}

        <button
          type="button"
          onClick={handleShare}
          class="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
        >
          Paylaş / Linki Kopyala
        </button>

        <button
          type="button"
          aria-expanded={qrOpen}
          aria-controls="route-qr-panel"
          onClick={() => setQrOpen((prev) => !prev)}
          class={`inline-flex min-h-11 items-center rounded-xl border px-4 transition-colors ${
            qrOpen
              ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent-ink)]'
              : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
          }`}
        >
          {qrOpen ? 'QR Kodu Gizle' : 'QR Kod'}
        </button>

        <button
          type="button"
          onClick={handlePrint}
          class="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
        >
          Yazdır
        </button>
      </div>

      {shareFeedback && (
        <p
          role="status"
          aria-live="polite"
          class="no-print text-xs font-medium text-[var(--color-muted)]"
        >
          {shareFeedback}
        </p>
      )}

      <div
        id="route-qr-panel"
        class={
          qrOpen
            ? 'print-avoid-break rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-4'
            : 'print-qr print-avoid-break hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-4'
        }
      >
        <div class="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <QrCodeSvg value={shareUrl} label={`${routeName} rota bağlantısı QR kodu`} sizePx={156} />
          <div class="space-y-1.5 text-xs">
            <p class="text-sm font-semibold text-[var(--color-ink)]">
              Rota QR Kodu (Yerel SVG · Çevrimdışı Hazır)
            </p>
            <p class="leading-relaxed text-[var(--color-muted)]">
              Telefon kamerasıyla okutarak rotayı anında açabilir veya yazdırılmış kağıttan
              arkadaşlarınla paylaşabilirsin.
            </p>
            <p class="font-mono text-[11px] break-all text-[var(--color-muted)]">{shareUrl}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
