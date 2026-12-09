import { useState } from 'preact/hooks';
import { isSafeTmdbPosterUrl } from '../lib/movies';

export interface MoviePosterProps {
  title: string;
  originalTitle?: string | undefined;
  posterUrl?: string | undefined;
  genres?: readonly string[] | undefined;
  releaseYear?: string | undefined;
  isIndependent?: boolean | undefined;
  size?: 'card' | 'detail';
}

/**
 * Renders an official TMDB CDN poster (`https://image.tmdb.org`) with fixed aspect ratio
 * and a zero-JS-error typographic SVG fallback when unavailable or offline.
 */
export default function MoviePoster({
  title,
  originalTitle,
  posterUrl,
  genres = [],
  releaseYear,
  isIndependent,
  size = 'card',
}: MoviePosterProps) {
  const [failed, setFailed] = useState(false);
  const safePoster = isSafeTmdbPosterUrl(posterUrl) ? posterUrl : null;
  const dims = size === 'detail' ? { w: 340, h: 510 } : { w: 220, h: 330 };

  if (safePoster && !failed) {
    return (
      <div class="aspect-[2/3] w-full overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)]">
        <img
          src={safePoster}
          alt={`${title} film afişi`}
          width={dims.w}
          height={dims.h}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          class="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={`${title} afiş görseli`}
      class="flex aspect-[2/3] w-full flex-col justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-4 text-[var(--color-ink)]"
    >
      <div class="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--color-muted)]">
        <span>{isIndependent ? 'Başka Sinema' : 'Ubigo Sinema'}</span>
        {releaseYear && <span>{releaseYear}</span>}
      </div>

      <div class="my-auto space-y-2 py-2 text-center">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          class="mx-auto h-8 w-8 text-[var(--color-accent)]"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="M7 4v16M17 4v16M2 8h5M17 8h5M2 12h20M2 16h5M17 16h5" />
        </svg>
        <p class="line-clamp-3 text-sm leading-snug font-semibold text-[var(--color-ink)]">
          {title}
        </p>
        {originalTitle && originalTitle !== title && (
          <p class="line-clamp-2 text-xs text-[var(--color-muted)]">{originalTitle}</p>
        )}
      </div>

      <div class="flex flex-wrap justify-center gap-1">
        {genres.slice(0, 2).map((g) => (
          <span class="rounded bg-[var(--color-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-muted)]">
            {g}
          </span>
        ))}
      </div>
    </div>
  );
}
