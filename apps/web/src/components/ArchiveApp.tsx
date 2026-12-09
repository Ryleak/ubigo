import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ArchivedEventMonth } from '../lib/data';
import { EVENT_TYPE_LABELS, formatEventDateTimeTr, formatPriceRange } from '../lib/events';
import { isSafeHttpsUrl } from '../lib/site';
import { usePagination } from '../lib/use-pagination';
import Pagination from './Pagination';

export interface ArchiveAppProps {
  months: readonly ArchivedEventMonth[];
  base: string;
}

function formatMonthTitle(monthKey: string): string {
  return new Intl.DateTimeFormat('tr-TR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${monthKey}-01T00:00:00Z`));
}

export default function ArchiveApp({ months, base }: ArchiveAppProps) {
  const [hydrated, setHydrated] = useState(false);
  const entries = useMemo(
    () => months.flatMap((m) => m.events.map((event) => ({ monthKey: m.monthKey, event }))),
    [months],
  );
  const { page, rawPage, pages, visible, topRef, goToPage } = usePagination(entries, '', hydrated);

  useEffect(() => setHydrated(true), []);

  useEffect(() => {
    if (!hydrated) return;
    const qs = rawPage > 1 ? `?s=${rawPage}` : '';
    window.history.replaceState(null, '', `${window.location.pathname}${qs}`);
  }, [rawPage, hydrated]);

  const groups = months
    .map((m) => ({
      monthKey: m.monthKey,
      total: m.events.length,
      events: visible.filter((e) => e.monthKey === m.monthKey).map((e) => e.event),
    }))
    .filter((g) => g.events.length > 0);

  return (
    <div ref={topRef} class="scroll-mt-24 space-y-8">
      {groups.map((group) => (
        <section key={group.monthKey} aria-labelledby={`arsiv-${group.monthKey}`} class="space-y-4">
          <div class="flex items-baseline justify-between gap-2 border-b border-[var(--color-border)] pb-2">
            <h2
              id={`arsiv-${group.monthKey}`}
              class="text-[1.375rem] leading-tight font-semibold tracking-tight"
            >
              {formatMonthTitle(group.monthKey)}
            </h2>
            <span class="text-xs font-semibold text-[var(--color-muted)]">
              {group.total} etkinlik
            </span>
          </div>

          <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {group.events.map((ev) => {
              const srcUrl = ev.sources[0]?.url;
              return (
                <article
                  key={ev.id}
                  class="flex h-full flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
                >
                  <p class="text-sm text-[var(--color-muted)]">
                    {formatEventDateTimeTr(ev.startsAt, ev.allDay, ev.endsAt)},{' '}
                    {EVENT_TYPE_LABELS[ev.eventType] ?? ev.eventType}
                  </p>
                  <h3 class="mt-0.5 line-clamp-2 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                    {ev.name}
                  </h3>
                  {ev.summary && (
                    <p class="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--color-muted)]">
                      {ev.summary}
                    </p>
                  )}
                  <p class="mt-2 text-sm text-[var(--color-muted)]">
                    {ev.venue.placeId ? (
                      <a
                        href={`${base}/ankara/mekan/${ev.venue.placeId}/`}
                        class="text-[var(--color-ink)] underline decoration-[var(--color-border)] underline-offset-2 hover:decoration-[var(--color-ink)]"
                      >
                        {ev.venue.name}
                      </a>
                    ) : (
                      <span class="text-[var(--color-ink)]">{ev.venue.name}</span>
                    )}
                    , {ev.venue.district}
                  </p>
                  <div class="mt-auto flex items-center justify-between gap-2 pt-4 text-sm">
                    <span class="font-medium text-[var(--color-ink)]">{formatPriceRange(ev)}</span>
                    {isSafeHttpsUrl(srcUrl) && (
                      <a
                        href={srcUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex min-h-10 items-center font-medium text-[var(--color-accent-ink)] hover:underline"
                      >
                        Orijinal kaynak ↗
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      <Pagination page={page} pages={pages} onChange={goToPage} label="Arşiv sayfaları" />
    </div>
  );
}
