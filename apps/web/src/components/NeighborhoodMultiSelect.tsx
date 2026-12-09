import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { NeighborhoodItem } from '../lib/data';
import { normalizeTurkish } from '../lib/search';
import { joinNeighborhoods, neighborhoodSlugs, neighborhoodSummary } from '../lib/semt';

export interface NeighborhoodMultiSelectProps {
  id: string;
  neighborhoods: readonly NeighborhoodItem[];
  /** 'tumu' ya da virgülle ayrılmış slug listesi. */
  value: string;
  onChange: (value: string) => void;
  /** Verilirse semt adının yanında kayıt sayısı gösterilir; sıfır olanlar sona iner. */
  counts?: ReadonlyMap<string, number>;
  class?: string;
}

/**
 * Semtleri ilçeye göre gruplu, içinde aramalı ve çoklu seçimli açılır liste.
 * Dışarı tıklayınca ya da Esc ile kapanır; seçim anında uygulanır.
 */
export default function NeighborhoodMultiSelect({
  id,
  neighborhoods,
  value,
  onChange,
  counts,
  class: className = '',
}: NeighborhoodMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const selected = useMemo(() => new Set(neighborhoodSlugs(value)), [value]);
  const panelId = `${id}-panel`;

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const groups = useMemo(() => {
    const needle = normalizeTurkish(filter);
    const byDistrict = new Map<string, NeighborhoodItem[]>();
    for (const n of neighborhoods) {
      if (needle && !normalizeTurkish(`${n.name} ${n.district}`).includes(needle)) continue;
      const list = byDistrict.get(n.district) ?? [];
      list.push(n);
      byDistrict.set(n.district, list);
    }
    return [...byDistrict.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'tr'))
      .map(([district, items]) => ({
        district,
        items: items.sort((a, b) => {
          if (counts) {
            const za = (counts.get(a.slug) ?? 0) === 0 ? 1 : 0;
            const zb = (counts.get(b.slug) ?? 0) === 0 ? 1 : 0;
            if (za !== zb) return za - zb;
          }
          return a.name.localeCompare(b.name, 'tr');
        }),
      }));
  }, [neighborhoods, filter, counts]);

  function toggle(slug: string) {
    const next = new Set(selected);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    onChange(joinNeighborhoods([...next]));
  }

  function toggleDistrict(items: readonly NeighborhoodItem[]) {
    const allOn = items.every((n) => selected.has(n.slug));
    const next = new Set(selected);
    for (const n of items) {
      if (allOn) next.delete(n.slug);
      else next.add(n.slug);
    }
    onChange(joinNeighborhoods([...next]));
  }

  const summary = neighborhoodSummary(value, neighborhoods);
  const active = selected.size > 0;

  return (
    <div ref={rootRef} class={`relative ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        class={`flex h-12 w-full items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm transition-colors ${
          active
            ? 'border-[var(--color-ink)] bg-[var(--color-surface)] font-medium text-[var(--color-ink)]'
            : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
        }`}
      >
        <span class="min-w-0 truncate">
          <span class="sr-only">Semt seç: </span>
          {summary}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          class="h-4 w-4 shrink-0 text-[var(--color-muted)]"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <path d="m5 8 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="Semtler"
          class="absolute right-0 left-0 z-50 mt-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-lg sm:left-auto sm:w-80"
        >
          <div class="border-b border-[var(--color-border)] p-2">
            <label for={`${id}-ara`} class="sr-only">
              Semt ara
            </label>
            <input
              id={`${id}-ara`}
              type="search"
              value={filter}
              onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value.slice(0, 40))}
              placeholder="Semt ya da ilçe ara"
              class="h-11 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-3 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-ink)] focus:outline-none"
            />
          </div>

          <div class="max-h-[40vh] overflow-y-auto overscroll-contain p-2 sm:max-h-[55vh]">
            {groups.length === 0 && (
              <p class="px-2 py-3 text-sm text-[var(--color-muted)]">Eşleşen semt yok.</p>
            )}
            {groups.map(({ district, items }) => {
              const allOn = items.every((n) => selected.has(n.slug));
              return (
                <div key={district} class="mb-2 last:mb-0">
                  <div class="flex items-center justify-between px-2 pt-1 pb-0.5">
                    <span class="text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
                      {district}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => toggleDistrict(items)}
                        class="min-h-8 rounded px-1 text-xs font-medium text-[var(--color-accent-ink)] hover:underline"
                      >
                        {allOn ? 'Kaldır' : 'Tümünü seç'}
                        <span class="sr-only"> ({district})</span>
                      </button>
                    )}
                  </div>
                  <ul>
                    {items.map((n) => {
                      const count = counts?.get(n.slug);
                      return (
                        <li key={n.slug}>
                          <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]">
                            <input
                              type="checkbox"
                              checked={selected.has(n.slug)}
                              onChange={() => toggle(n.slug)}
                              class="h-4.5 w-4.5 shrink-0 accent-[var(--color-ink)]"
                            />
                            <span class="min-w-0 flex-1 truncate">{n.name}</span>
                            {count !== undefined && (
                              <span class="text-xs text-[var(--color-muted)]">
                                {count.toLocaleString('tr-TR')}
                              </span>
                            )}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>

          <div class="flex items-center justify-between gap-2 border-t border-[var(--color-border)] p-2">
            <button
              type="button"
              onClick={() => onChange(joinNeighborhoods([]))}
              disabled={!active}
              class="min-h-10 rounded-lg px-3 text-sm font-medium text-[var(--color-accent-ink)] hover:underline disabled:text-[var(--color-muted)] disabled:no-underline"
            >
              Temizle
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              class="min-h-10 rounded-lg bg-[var(--color-ink)] px-4 text-sm font-semibold text-[var(--color-canvas)]"
            >
              {active ? `${selected.size} semt seçili, Tamam` : 'Tamam'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
