import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { groupDaysByMonth, type DayStripItem } from '../lib/events';

interface Props {
  days: readonly DayStripItem[];
  /** Seçili günler; hafta sonu gibi seçimlerde birden çok olabilir. */
  selected: ReadonlySet<string>;
  onSelect: (dateKey: string) => void;
  /** Erişilebilir ad ve gün hücresindeki sayının birimi. */
  label?: string;
  noun?: string;
}

const DRAG_THRESHOLD_PX = 5;
const ARROW_CLASS =
  'inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-ink)] disabled:cursor-default disabled:opacity-40 disabled:hover:border-[var(--color-border)]';

/** Yatay kayan takvim: telefonda parmakla, masaüstünde fareyle sürükleyerek ya da oklarla. */
export default function EventCalendar({
  days,
  selected,
  onSelect,
  label = 'Etkinlik takvimi',
  noun = 'etkinlik',
}: Props) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [view, setView] = useState({ month: '', atStart: true, atEnd: false });

  const months = useMemo(() => groupDaysByMonth(days), [days]);
  const selectedKey = [...selected].sort()[0] ?? '';
  const enabled = (d: DayStripItem) => d.count > 0 || selected.has(d.dateKey);
  // Klavyede tüm şerit tek durak: Tab ile girilir, ok tuşlarıyla gezilir.
  const tabStop =
    days.find((d) => d.dateKey === selectedKey)?.dateKey ?? days.find(enabled)?.dateKey;

  function update() {
    const rail = railRef.current;
    if (!rail) return;
    const left = rail.getBoundingClientRect().left;
    let month = '';
    for (const el of rail.querySelectorAll<HTMLElement>('[data-month]')) {
      if (!month || el.getBoundingClientRect().left - left < 80) month = el.dataset.month ?? '';
    }
    const atStart = rail.scrollLeft <= 4;
    const atEnd = rail.scrollLeft >= rail.scrollWidth - rail.clientWidth - 4;
    setView((v) =>
      v.month === month && v.atStart === atStart && v.atEnd === atEnd
        ? v
        : { month, atStart, atEnd },
    );
  }

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const observer = new ResizeObserver(update);
    observer.observe(rail);
    update();
    return () => observer.disconnect();
  }, [months.length]);

  function scrollToLeft(left: number) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    railRef.current?.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' });
  }

  /** Öğeyi şeridin soluna getirir; sayfanın dikey konumuna dokunmaz. */
  function scrollToElement(el: HTMLElement, offset: number) {
    const rail = railRef.current;
    if (!rail) return;
    const delta = el.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    scrollToLeft(rail.scrollLeft + delta - offset);
  }

  useEffect(() => {
    const rail = railRef.current;
    const el = rail?.querySelector<HTMLElement>(`[data-day="${selectedKey}"]`);
    if (!rail || !el) return;
    const r = rail.getBoundingClientRect();
    const c = el.getBoundingClientRect();
    if (c.left < r.left || c.right > r.right) scrollToElement(el, (r.width - c.width) / 2);
  }, [selectedKey]);

  function page(dir: 1 | -1) {
    const rail = railRef.current;
    if (rail) scrollToLeft(rail.scrollLeft + dir * rail.clientWidth * 0.8);
  }

  function onPointerDown(e: PointerEvent) {
    suppressClick.current = false;
    if (e.pointerType !== 'mouse' || e.button !== 0 || !railRef.current) return;
    drag.current = { x: e.clientX, left: railRef.current.scrollLeft, moved: false };
  }

  function onPointerMove(e: PointerEvent) {
    const d = drag.current;
    const rail = railRef.current;
    if (!d || !rail) return;
    // Düğme şeridin dışında bırakılmış olabilir.
    if (e.buttons === 0) {
      drag.current = null;
      return;
    }
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > DRAG_THRESHOLD_PX) {
      d.moved = true;
      rail.setPointerCapture(e.pointerId);
    }
    if (d.moved) rail.scrollLeft = d.left - dx;
  }

  function onPointerEnd() {
    suppressClick.current = drag.current?.moved ?? false;
    drag.current = null;
    // Sürükleme tıklama üretmediyse sonraki (ör. klavyeyle) tıklama yutulmasın.
    setTimeout(() => (suppressClick.current = false), 0);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const cells = [
      ...(railRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []),
    ];
    const i = cells.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    cells[i + (e.key === 'ArrowRight' ? 1 : -1)]?.focus();
  }

  return (
    <div role="group" aria-label={label} class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <div class="-mx-2 flex min-w-0 [scrollbar-width:none] overflow-x-auto">
          {months.map((m, i) => {
            const active = view.month ? view.month === m.key : i === 0;
            return (
              <button
                key={m.key}
                type="button"
                aria-current={active ? 'true' : undefined}
                onClick={() => {
                  const el = railRef.current?.querySelector<HTMLElement>(`[data-month="${m.key}"]`);
                  if (el) scrollToElement(el, 16);
                }}
                class={`h-10 shrink-0 px-2 text-base ${
                  active
                    ? 'font-semibold text-[var(--color-ink)]'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                <span class="sm:hidden">{active ? m.name : m.short}</span>
                <span class="hidden sm:inline">{active ? m.label : m.name}</span>
                <span class="sr-only"> ({m.label}) ayına git</span>
              </button>
            );
          })}
        </div>
        <div class="hidden shrink-0 gap-2 sm:flex">
          {([-1, 1] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              class={ARROW_CLASS}
              aria-label={dir < 0 ? 'Önceki günler' : 'Sonraki günler'}
              disabled={dir < 0 ? view.atStart : view.atEnd}
              onClick={() => page(dir)}
            >
              <svg
                viewBox="0 0 24 24"
                class="h-5 w-5"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d={dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
              </svg>
            </button>
          ))}
        </div>
      </div>

      <div
        ref={railRef}
        onScroll={update}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(e) => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        onKeyDown={onKeyDown}
        class="relative -mx-4 flex [scrollbar-width:none] overflow-x-auto overscroll-x-contain px-4 py-1 select-none sm:mx-0 sm:cursor-grab sm:px-1 sm:active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
      >
        {months.map((m, i) => (
          <div
            key={m.key}
            data-month={m.key}
            class={`flex shrink-0 gap-1 ${
              i > 0 ? 'ml-2 border-l border-[var(--color-border)] pl-2' : ''
            }`}
          >
            {m.days.map((day) => {
              const active = selected.has(day.dateKey);
              return (
                <button
                  key={day.dateKey}
                  type="button"
                  data-day={day.dateKey}
                  aria-pressed={active}
                  disabled={!enabled(day)}
                  tabIndex={day.dateKey === tabStop ? 0 : -1}
                  onClick={() => onSelect(day.dateKey)}
                  class={`flex h-16 w-13 shrink-0 flex-col items-center justify-center rounded-xl border transition-colors ${
                    active
                      ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                      : 'border-transparent text-[var(--color-ink)] enabled:hover:border-[var(--color-ink)] disabled:opacity-40'
                  }`}
                >
                  <span
                    class={`text-[11px] leading-tight ${
                      active ? '' : day.isWeekend ? 'font-semibold' : 'text-[var(--color-muted)]'
                    }`}
                  >
                    {day.isToday ? 'Bugün' : day.weekdayShort}
                  </span>
                  <span class="text-lg leading-tight font-semibold">{day.dayNum}</span>
                  <span class="sr-only"> {m.name}, </span>
                  <span
                    class={`h-3.5 text-[11px] leading-tight ${active ? '' : 'text-[var(--color-muted)]'}`}
                  >
                    {day.count > 0 ? day.count : ''}
                    <span class="sr-only">{day.count > 0 ? ` ${noun}` : `${noun} yok`}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
