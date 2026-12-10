import { useMemo } from 'preact/hooks';
import { useNow } from '../lib/live';
import { usePagination } from '../lib/use-pagination';
import Pagination from './Pagination';

/** Mekan sayfasındaki etkinlik satırı; metinler derleme anında hazırlanır. */
export interface VenueEventRow {
  id: string;
  name: string;
  href: string;
  day: string;
  month: string;
  meta: string;
  /** Satırın listeden düşeceği an (ms); gün boyu kayıtta yok. */
  cutoffMs?: number;
  /** Yalnız sunucuda güvenli olduğu doğrulanmış https bağlantısı gelir. */
  ticketUrl?: string;
}

interface Props {
  rows: VenueEventRow[];
  builtAt: string;
}

export default function VenueEvents({ rows, builtAt }: Props) {
  const now = useNow(builtAt);
  const live = useMemo(
    () => rows.filter((r) => r.cutoffMs === undefined || r.cutoffMs > now.getTime()),
    [rows, now],
  );
  const { page, pages, visible, topRef, goToPage } = usePagination(live, '', true, {
    pageSize: 8,
    fromUrl: false,
  });

  if (live.length === 0) return null;

  return (
    <section
      aria-labelledby="etkinlik-programi-baslik"
      class="border-t border-[var(--color-border)] pt-6"
    >
      <div ref={topRef} class="scroll-mt-24">
        <h2
          id="etkinlik-programi-baslik"
          class="text-[1.375rem] leading-tight font-semibold tracking-tight"
        >
          Yaklaşan Etkinlik Programı
        </h2>
        <ol class="mt-4 divide-y divide-[var(--color-border)]">
          {visible.map((r) => (
            <li key={r.id} class="flex items-center gap-3 py-3">
              <div class="flex w-12 shrink-0 flex-col items-center rounded-xl bg-[var(--color-accent-soft)] py-1.5 text-[var(--color-accent-ink)]">
                <span class="text-xl leading-none font-bold">{r.day}</span>
                <span class="text-xs font-medium">{r.month}</span>
              </div>
              <div class="min-w-0 flex-1">
                <h3 class="font-semibold">
                  <a href={r.href} class="block truncate py-0.5 hover:underline">
                    {r.name}
                  </a>
                </h3>
                <p class="text-sm text-[var(--color-muted)]">{r.meta}</p>
              </div>
              {r.ticketUrl && (
                <a
                  href={r.ticketUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex h-10 shrink-0 items-center rounded-xl border border-[var(--color-border)] px-3 text-sm font-medium hover:border-[var(--color-ink)]"
                >
                  Bilet ↗
                </a>
              )}
            </li>
          ))}
        </ol>
        <div class="pt-3">
          <Pagination page={page} pages={pages} onChange={goToPage} label="Etkinlik sayfaları" />
        </div>
      </div>
    </section>
  );
}
