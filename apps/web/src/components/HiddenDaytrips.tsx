import { usePagination } from '../lib/use-pagination';
import Pagination from './Pagination';

export interface HiddenDaytrip {
  slug: string;
  name: string;
  summary: string;
  distanceKm: number;
  driveMin: number;
}

interface Props {
  trips: HiddenDaytrip[];
  base: string;
}

/** Gizli cevherler sayfasındaki şehir dışı kartları. */
export default function HiddenDaytrips({ trips, base }: Props) {
  const { page, pages, visible, topRef, goToPage } = usePagination(trips, '', true, {
    pageSize: 6,
    fromUrl: false,
  });

  return (
    <section aria-labelledby="gizli-gunubirlik-baslik">
      <div ref={topRef} class="scroll-mt-24 space-y-4">
        <div class="flex items-end justify-between gap-4">
          <h2
            id="gizli-gunubirlik-baslik"
            class="text-[1.375rem] leading-tight font-semibold tracking-tight sm:text-2xl"
          >
            Şehir dışında az bilinenler
          </h2>
          <a
            href={`${base}/ankara/gunubirlik/`}
            class="shrink-0 py-2 text-sm font-medium text-[var(--color-accent-ink)] underline-offset-4 hover:underline"
          >
            Tümünü gör
          </a>
        </div>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((trip) => (
            <a
              key={trip.slug}
              href={`${base}/ankara/gunubirlik/#${trip.slug}`}
              class="flex h-full flex-col rounded-2xl bg-[var(--color-gem-soft)] p-4 text-[var(--color-gem-ink)]"
            >
              <span class="text-sm">
                {trip.distanceKm} km, yaklaşık {trip.driveMin} dk
              </span>
              <h3 class="mt-0.5 text-lg leading-snug font-semibold">{trip.name}</h3>
              <p class="mt-1 line-clamp-2 text-sm">{trip.summary}</p>
            </a>
          ))}
        </div>
        <div class="pt-2">
          <Pagination page={page} pages={pages} onChange={goToPage} label="Günübirlik sayfaları" />
        </div>
      </div>
    </section>
  );
}
