import { useMemo, useState } from 'preact/hooks';
import { liveShowtimes, useNow } from '../lib/live';
import { usePagination } from '../lib/use-pagination';
import Pagination from './Pagination';

/** Gün seçicide gösterilen tek seans. Gruplama alanları (salon ya da film) sayfaya göre değişir. */
export interface DayPickerShowtime {
  startsAt: string;
  groupKey: string;
  groupTitle: string;
  groupHref?: string;
  groupSubtitle?: string;
  groupBadge?: string;
  /** Kısa ayrıntı, ör. "2D · Altyazılı". */
  detail?: string;
  /** Yalnız sunucuda güvenli olduğu doğrulanmış https bağlantısı gelir. */
  ticketUrl?: string;
}

interface Props {
  showtimes: DayPickerShowtime[];
  /** Erişilebilir ad: gün seçici şeridi için. */
  label: string;
  builtAt: string;
}

/** Seçili günde bir sayfada gösterilen salon (ya da film) sayısı. */
const GROUPS_PER_PAGE = 6;
const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;
const WEEKDAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

function istanbulShift(input: string | number): Date | null {
  const ms = typeof input === 'number' ? input : Date.parse(input);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + ISTANBUL_OFFSET_MS);
}

function dayKeyOf(input: string | number): string {
  return istanbulShift(input)?.toISOString().slice(0, 10) ?? '';
}

function timeOf(iso: string): string {
  const d = istanbulShift(iso);
  if (!d) return '';
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function dayLabel(key: string, todayKey: string): string {
  const d = new Date(`${key}T00:00:00Z`);
  const tomorrowKey = new Date(Date.parse(`${todayKey}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  if (key === todayKey) return 'Bugün';
  if (key === tomorrowKey) return 'Yarın';
  return `${WEEKDAYS[d.getUTCDay()] ?? ''} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()] ?? ''}`;
}

export default function ShowtimeDayPicker({ showtimes: all, label, builtAt }: Props) {
  const now = useNow(builtAt);
  const todayKey = dayKeyOf(now.getTime());
  const showtimes = useMemo(() => liveShowtimes(all, now), [all, now]);

  const days = useMemo(() => {
    return [...new Set(showtimes.map((s) => dayKeyOf(s.startsAt)).filter(Boolean))].sort();
  }, [showtimes]);

  const [selected, setSelected] = useState<string>('');
  const activeDay = days.includes(selected) ? selected : (days[0] ?? '');

  const groups = useMemo(() => {
    const map = new Map<string, { head: DayPickerShowtime; items: DayPickerShowtime[] }>();
    for (const s of showtimes) {
      if (dayKeyOf(s.startsAt) !== activeDay) continue;
      const g = map.get(s.groupKey);
      if (g) g.items.push(s);
      else map.set(s.groupKey, { head: s, items: [s] });
    }
    for (const g of map.values()) g.items.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return [...map.values()];
  }, [showtimes, activeDay]);

  const { page, pages, visible, topRef, goToPage } = usePagination(groups, activeDay, true, {
    pageSize: GROUPS_PER_PAGE,
    fromUrl: false,
  });

  const countByDay = useMemo(() => {
    const c = new Map<string, number>();
    for (const s of showtimes) {
      const k = dayKeyOf(s.startsAt);
      c.set(k, (c.get(k) ?? 0) + 1);
    }
    return c;
  }, [showtimes]);

  if (days.length === 0) {
    return <p class="text-sm text-[var(--color-muted)]">Listede yaklaşan seans kalmadı.</p>;
  }

  return (
    <div ref={topRef} class="scroll-mt-24 space-y-4">
      <div
        role="group"
        aria-label={label}
        class="rail -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0"
      >
        {days.map((key) => {
          const active = key === activeDay;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setSelected(key)}
              class={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                active
                  ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                  : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
              }`}
            >
              {dayLabel(key, todayKey)}
              <span class={active ? 'opacity-80' : 'text-[var(--color-muted)]'}>
                ({countByDay.get(key) ?? 0})
              </span>
            </button>
          );
        })}
      </div>

      <div class="space-y-3" aria-live="polite">
        {visible.map(({ head, items }) => (
          <div
            key={head.groupKey}
            class="space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-4"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0">
                <h3 class="text-base font-semibold text-[var(--color-ink)]">
                  {head.groupHref ? (
                    <a href={head.groupHref} class="text-[var(--color-accent-ink)] hover:underline">
                      {head.groupTitle}
                    </a>
                  ) : (
                    head.groupTitle
                  )}
                </h3>
                {head.groupSubtitle && (
                  <p class="text-sm text-[var(--color-muted)]">{head.groupSubtitle}</p>
                )}
              </div>
              {head.groupBadge && (
                <span class="rounded-full bg-[var(--color-gem-soft)] px-2.5 py-0.5 text-sm font-medium text-[var(--color-ink)]">
                  {head.groupBadge}
                </span>
              )}
            </div>
            <ul class="flex flex-wrap gap-2">
              {items.map((s) => {
                const inner = (
                  <>
                    <span class="text-base leading-none font-semibold">{timeOf(s.startsAt)}</span>
                    {s.detail && (
                      <span class="mt-1 text-sm leading-none text-[var(--color-muted)]">
                        {s.detail}
                      </span>
                    )}
                  </>
                );
                const cls =
                  'flex min-h-12 min-w-[4.5rem] flex-col items-center justify-center rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2';
                return (
                  <li key={`${s.groupKey}-${s.startsAt}-${s.detail ?? ''}`}>
                    {s.ticketUrl ? (
                      <a
                        href={s.ticketUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class={`${cls} hover:border-[var(--color-ink)]`}
                      >
                        {inner}
                        <span class="sr-only"> seansı için bilet al (yeni sekme)</span>
                      </a>
                    ) : (
                      <div class={cls}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <Pagination page={page} pages={pages} onChange={goToPage} label="Seans sayfaları" />
    </div>
  );
}
