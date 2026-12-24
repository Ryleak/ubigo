import { buildDirectionsLinks, buildGooglePlaceUrl } from '../lib/geo';
import type { MapItem } from '../lib/map-items';

interface Props {
  item: MapItem;
  /** Aynı binadaki öteki yerler; haritada üst üste geldikleri için buradan seçilir. */
  sameSpot: readonly MapItem[];
  isFavorite: boolean;
  onToggleFavorite?: ((id: string) => void) | undefined;
  onSelect: (id: string | null) => void;
}

/** Haritada seçilen yerin, haritanın alt kenarında açılan kartı. */
export default function MapCard({ item, sameSpot, isFavorite, onToggleFavorite, onSelect }: Props) {
  return (
    <article
      data-map-card
      aria-live="polite"
      class="absolute inset-x-2 bottom-2 z-10 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:right-auto sm:w-96"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="truncate text-sm text-[var(--color-muted)]">{item.meta}</p>
          <h3 class="line-clamp-2 text-lg leading-snug font-semibold text-[var(--color-ink)]">
            {item.name}
          </h3>
        </div>
        <button
          type="button"
          aria-label="Seçili yeri kapat"
          onClick={() => onSelect(null)}
          class="-mt-2 -mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl text-[var(--color-muted)] hover:bg-[var(--color-surface-alt)]"
        >
          ×
        </button>
      </div>

      {item.note && <p class="mt-1 line-clamp-2 text-sm text-[var(--color-muted)]">{item.note}</p>}

      {item.links && (
        <ul class="mt-1 max-h-32 overflow-y-auto">
          {item.links.map((l) => (
            <li key={`${l.href}${l.label}`}>
              <a
                href={l.href}
                class="flex min-h-10 items-center text-sm font-medium text-[var(--color-ink)] hover:underline"
              >
                <span class="truncate">{l.label}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {sameSpot.length > 0 && (
        <div
          role="group"
          aria-label="Aynı noktadaki öteki yerler"
          class="mt-2 flex items-center gap-2 overflow-x-auto [scrollbar-width:thin]"
        >
          <span class="shrink-0 text-xs text-[var(--color-muted)]">Aynı noktada:</span>
          {sameSpot.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => onSelect(i.id)}
              class="inline-flex h-10 shrink-0 items-center rounded-full border border-[var(--color-border)] px-3 text-sm whitespace-nowrap text-[var(--color-ink)] hover:border-[var(--color-ink)]"
            >
              {i.name}
            </button>
          ))}
        </div>
      )}

      <div class="mt-3 flex flex-wrap gap-2">
        {item.href && (
          <a
            href={item.href}
            class="inline-flex h-10 items-center rounded-xl bg-[var(--color-ink)] px-4 text-sm font-medium text-[var(--color-canvas)]"
          >
            Mekan Detayı
          </a>
        )}
        <a
          href={buildDirectionsLinks(item.geo, item.name, item.address).google}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex h-10 items-center rounded-xl border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
        >
          Yol Tarifi ↗
        </a>
        <a
          href={buildGooglePlaceUrl(item.geo, item.name, item.address)}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex h-10 items-center rounded-xl border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
        >
          Google’da Aç ↗
        </a>
        {onToggleFavorite && (
          <button
            type="button"
            aria-pressed={isFavorite}
            aria-label="Favori"
            onClick={() => onToggleFavorite(item.id)}
            class={`ml-auto inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              isFavorite
                ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                : 'border-[var(--color-border)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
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
              <path d="M10 16.5S3 12.6 3 7.9A3.7 3.7 0 0 1 10 6a3.7 3.7 0 0 1 7 1.9c0 4.7-7 8.6-7 8.6z" />
            </svg>
          </button>
        )}
      </div>
    </article>
  );
}
