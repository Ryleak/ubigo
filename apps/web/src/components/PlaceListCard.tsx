import { placeDetailHref } from '../lib/place-catalog';
import { BADGE_LABELS, CATEGORY_LABELS, formatPriceLevel } from '../lib/labels';
import { formatFixMenuFrom } from '../lib/offers';
import { formatDistance } from '../lib/geo';
import type { FilteredPlaceResult } from '../lib/places-filter';

const BADGE_VARIANT_CLASS: Record<string, string> = {
  accent: 'bg-[var(--color-accent-soft)] text-[var(--color-accent-ink)]',
  gem: 'bg-[var(--color-gem-soft)] text-[var(--color-gem-ink)]',
  new: 'bg-[var(--color-new-soft)] text-[var(--color-new-ink)]',
};

export interface PlaceListCardProps {
  result: FilteredPlaceResult;
  isFavorite: boolean;
  onToggleFavorite: (slug: string) => void;
  base: string;
  city: string;
  /** Üst satırda kategori yerine gösterilecek kısa ad (yemek sayfasında yemeğin türü). */
  kindLabel?: string;
}

export default function PlaceListCard({
  result: { place, distanceKm, openStatus, isNew },
  isFavorite,
  onToggleFavorite,
  base,
  city,
  kindLabel,
}: PlaceListCardProps) {
  const badges = [
    ...(place.badges.includes('michelin')
      ? [{ label: BADGE_LABELS.michelin?.label ?? 'Michelin', variant: 'accent' }]
      : []),
    ...(isNew || place.badges.includes('yeni') ? [{ label: 'Yeni', variant: 'new' }] : []),
    ...(place.badges.includes('gizli-cevher')
      ? [{ label: BADGE_LABELS['gizli-cevher']?.label ?? 'Gizli cevher', variant: 'gem' }]
      : []),
  ].slice(0, 2);

  return (
    <li class="group relative flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 transition-colors hover:border-[var(--color-muted)]">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="truncate text-xs text-[var(--color-muted)]">
            {kindLabel ?? CATEGORY_LABELS[place.category] ?? place.category} ·{' '}
            {place.neighborhoodLabel}
          </p>
          <h3 class="mt-1 text-base leading-snug font-semibold text-[var(--color-ink)]">
            <a
              href={placeDetailHref(base, city, place)}
              class="after:absolute after:inset-0 after:rounded-2xl"
            >
              {place.name}
            </a>
          </h3>
        </div>
        <button
          type="button"
          aria-pressed={isFavorite}
          aria-label={isFavorite ? `Favoride: ${place.name} (çıkar)` : `Kaydet: ${place.name}`}
          onClick={() => onToggleFavorite(place.slug)}
          class={`relative z-10 -mt-1 -mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--color-surface-alt)] ${
            isFavorite ? 'text-[var(--color-accent)]' : 'text-[var(--color-muted)]'
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            class="h-5 w-5"
            fill={isFavorite ? 'currentColor' : 'none'}
            stroke="currentColor"
            stroke-width="1.6"
          >
            <path
              d="M10 17s-6.5-3.9-6.5-8.6A3.6 3.6 0 0 1 10 6.1a3.6 3.6 0 0 1 6.5 2.3C16.5 13.1 10 17 10 17Z"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>

      <p class="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--color-muted)]">
        {place.why ?? place.summary}
      </p>

      {place.dishes && (
        <p class="mt-auto truncate pt-3 text-sm text-[var(--color-ink)]">
          <span class="sr-only">Öne çıkan: </span>
          {place.dishes.join(', ')}
        </p>
      )}

      <div
        class={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-muted)] ${
          place.dishes ? 'pt-2' : 'mt-auto pt-4'
        }`}
      >
        <span class="font-medium text-[var(--color-ink)]">{formatDistance(distanceKm)}</span>
        <span>
          {place.fixMenuFrom === undefined
            ? formatPriceLevel(place.priceLevel)
            : formatFixMenuFrom(place.fixMenuFrom)}
        </span>
        {openStatus.status !== 'unknown' && (
          <span
            class={openStatus.status === 'open' ? 'font-medium text-[var(--color-free-ink)]' : ''}
          >
            {openStatus.label}
          </span>
        )}
        {badges.map((b) => (
          <span
            key={b.label}
            class={`rounded px-1.5 py-0.5 font-medium ${BADGE_VARIANT_CLASS[b.variant] ?? ''}`}
          >
            {b.label}
          </span>
        ))}
      </div>
    </li>
  );
}
