import { useEffect, useState } from 'preact/hooks';
import { readFavorites, toggleFavorite } from '../lib/favorites';
import { isPlaceOpenNow, type OpenStatus } from '../lib/opening-hours';
import { shareOrCopyUrl } from '../lib/share';

export interface PlaceActionsProps {
  slug: string;
  name: string;
  openingHours?: string | undefined;
  base: string;
  city?: string;
  cityName?: string;
}

export default function PlaceActions({
  slug,
  name,
  openingHours,
  base,
  city = 'ankara',
  cityName = 'Ankara',
}: PlaceActionsProps) {
  const [isFavorite, setIsFavorite] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const [openStatus, setOpenStatus] = useState<OpenStatus>(() => isPlaceOpenNow(openingHours));

  useEffect(() => {
    setIsFavorite(readFavorites(undefined, city).includes(slug));
    setOpenStatus(isPlaceOpenNow(openingHours));
  }, [slug, openingHours, city]);

  function handleToggleFavorite() {
    const next = toggleFavorite(slug, undefined, city);
    setIsFavorite(next.includes(slug));
  }

  async function handleShare() {
    const result = await shareOrCopyUrl(
      `${name} — Ubigo ${cityName}`,
      `${name} mekan detayları (Ubigo ${cityName})`,
      window.location.href,
    );
    if (result.outcome !== 'aborted') {
      setShareFeedback(result.message);
    }
  }

  return (
    <>
      {openStatus.status !== 'unknown' && (
        <span
          class={`order-first w-full text-sm ${
            openStatus.status === 'open'
              ? 'font-medium text-[var(--color-free-ink)]'
              : 'text-[var(--color-muted)]'
          }`}
        >
          {openStatus.label}
        </span>
      )}

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-pressed={isFavorite}
          class={`inline-flex h-12 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors ${
            isFavorite
              ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
              : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
          }`}
        >
          <span>{isFavorite ? 'Favorilerde Kayıtlı' : 'Favorilere Ekle'}</span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          class="inline-flex h-12 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
        >
          Paylaş / Linki Kopyala
        </button>

        {isFavorite && (
          <a
            href={`${base}/${city}/favoriler/`}
            class="inline-flex h-12 items-center px-2 text-sm font-medium text-[var(--color-accent-ink)] hover:underline"
          >
            Favorilerime Git
          </a>
        )}
      </div>

      {shareFeedback && (
        <p
          role="status"
          aria-live="polite"
          class="w-full text-xs font-medium text-[var(--color-muted)]"
        >
          {shareFeedback}
        </p>
      )}
    </>
  );
}
