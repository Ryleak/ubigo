import { useMemo } from 'preact/hooks';
import { ANKARA_CINEMA_HALLS } from '../lib/movies';
import { usePagination } from '../lib/use-pagination';
import Pagination from './Pagination';

interface Props {
  base: string;
  /** Salon kimliği → o salonda seansı olan film sayısı. */
  hallCounts: ReadonlyMap<string, number>;
  onShowMovies: (cinemaId: string) => void;
}

const HALLS_PER_PAGE = 8;

export default function CinemaHalls({ base, hallCounts, onShowMovies }: Props) {
  // Seansı çok olan salon başta, seansı olmayanlar sonda.
  const halls = useMemo(
    () =>
      [...ANKARA_CINEMA_HALLS].sort(
        (a, b) =>
          (hallCounts.get(b.cinemaId) ?? 0) - (hallCounts.get(a.cinemaId) ?? 0) ||
          a.name.localeCompare(b.name, 'tr'),
      ),
    [hallCounts],
  );
  const { page, pages, visible, topRef, goToPage } = usePagination(halls, '', true, {
    pageSize: HALLS_PER_PAGE,
    fromUrl: false,
  });

  return (
    <section aria-labelledby="salonlar-baslik">
      <div ref={topRef} class="scroll-mt-24 space-y-4">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="salonlar-baslik" class="text-xl font-semibold tracking-tight sm:text-2xl">
            Sinema salonları
          </h2>
          <span class="text-sm text-[var(--color-muted)]">{halls.length} salon</span>
        </div>

        <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {visible.map((hall) => {
            const count = hallCounts.get(hall.cinemaId) ?? 0;
            return (
              <li
                key={hall.cinemaId}
                class="flex items-center justify-between gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:h-full sm:flex-col sm:items-start"
              >
                <div class="min-w-0">
                  <p class="text-sm text-[var(--color-muted)]">
                    {hall.neighborhoodLabel}
                    {hall.isIndependent ? ', bağımsız' : ''}
                  </p>
                  <h3 class="mt-0.5 line-clamp-2 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                    {hall.placeId ? (
                      <a href={`${base}/ankara/mekan/${hall.placeId}/`} class="hover:underline">
                        {hall.name}
                      </a>
                    ) : (
                      hall.name
                    )}
                  </h3>
                  <p class="text-sm text-[var(--color-muted)]">
                    {count > 0
                      ? `${count} film seansta`
                      : hall.dataStatus === 'baglanti'
                        ? 'Seanslar salonun sayfasında'
                        : 'Program bekleniyor'}
                  </p>
                </div>
                <div class="flex shrink-0 flex-col items-center sm:mt-auto sm:flex-row sm:gap-2">
                  {count > 0 && (
                    <button
                      type="button"
                      onClick={() => onShowMovies(hall.cinemaId)}
                      class="inline-flex h-10 items-center rounded-xl border border-[var(--color-border)] px-3.5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
                    >
                      Filmler
                      <span class="sr-only">: {hall.name}</span>
                    </button>
                  )}
                  {hall.programUrl && (
                    <a
                      href={hall.programUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class={`inline-flex h-10 items-center text-sm font-medium text-[var(--color-accent-ink)] hover:underline ${count > 0 ? 'px-2' : 'px-2 sm:px-0'}`}
                    >
                      Program ↗<span class="sr-only"> {hall.name}</span>
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <div class="pt-2">
          <Pagination page={page} pages={pages} onChange={goToPage} label="Salon sayfaları" />
        </div>
      </div>
    </section>
  );
}
