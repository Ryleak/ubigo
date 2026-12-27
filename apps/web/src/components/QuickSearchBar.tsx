import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { NeighborhoodItem } from '../lib/data';
import {
  loadGlobalSearchIndex,
  searchGlobalIndex,
  type GlobalSearchEntry,
} from '../lib/global-search';
import { NATURAL_TIME_LABELS, parseNaturalQuery } from '../lib/search';

export interface QuickSearchBarProps {
  neighborhoods: readonly NeighborhoodItem[];
  base: string;
  city?: string;
  cityName?: string;
}

export default function QuickSearchBar({
  neighborhoods,
  base,
  city = 'ankara',
  cityName = 'Ankara',
}: QuickSearchBarProps) {
  const [query, setQuery] = useState('');
  const [neighborhood, setNeighborhood] = useState('tumu');
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<GlobalSearchEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  function ensureIndex() {
    if (entries !== null || loading) return;
    setLoading(true);
    void loadGlobalSearchIndex(base, city).then((loaded) => {
      setEntries(loaded);
      setLoading(false);
    });
  }

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const cleaned = query.replace(/[<>]/g, '').trim().slice(0, 80);
  const parsed = useMemo(() => parseNaturalQuery(cleaned), [cleaned]);

  const groups = useMemo(() => {
    if (!entries || cleaned.length < 2) return [];
    return searchGlobalIndex(entries, cleaned, {
      neighborhood,
      limitPerGroup: 4,
    });
  }, [entries, cleaned, neighborhood]);

  function exploreHref(): string {
    const params = new URLSearchParams();
    const targetQ = parsed.cleanQuery || cleaned;
    if (targetQ) params.set('q', targetQ);
    if (neighborhood !== 'tumu') params.set('semt', neighborhood);
    const qs = params.toString();
    return qs ? `${base}/${city}/kesfet/?${qs}` : `${base}/${city}/kesfet/`;
  }

  function eventsHref(): string {
    const params = new URLSearchParams();
    if (parsed.cleanQuery) params.set('q', parsed.cleanQuery);
    if (parsed.timeIntent) params.set('zaman', parsed.timeIntent);
    if (neighborhood !== 'tumu') params.set('semt', neighborhood);
    const qs = params.toString();
    return qs ? `${base}/${city}/etkinlik/?${qs}` : `${base}/${city}/etkinlik/`;
  }

  function goExplore() {
    setOpen(false);
    window.location.assign(exploreHref());
  }

  const showDropdown = open && cleaned.length >= 2;

  return (
    <div ref={rootRef} class="relative">
      <form
        role="search"
        aria-label="Hızlı mekan arama"
        onSubmit={(e) => {
          e.preventDefault();
          goExplore();
        }}
        class="space-y-2.5"
      >
        <div class="flex h-14 items-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] pr-1.5 pl-4 transition-colors focus-within:border-[var(--color-ink)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-accent)]">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            class="h-5 w-5 shrink-0 text-[var(--color-muted)]"
          >
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4 4" stroke-linecap="round" />
          </svg>
          <label for="ana-mekan-ara" class="sr-only">
            Kafe, çalışma mekanı, workshop, etkinlik veya yemek ara
          </label>
          <input
            id="ana-mekan-ara"
            type="search"
            enterKeyHint="search"
            autocomplete="off"
            value={query}
            onFocus={() => {
              ensureIndex();
              setOpen(true);
            }}
            onInput={(e) => {
              ensureIndex();
              setQuery((e.currentTarget as HTMLInputElement).value);
              setOpen(true);
            }}
            placeholder="Kafe, çalışma, workshop, konser, pide…"
            class="search-inner-input h-full min-w-0 flex-1 bg-transparent px-3 text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:outline-none"
          />
          <button
            type="submit"
            class="inline-flex h-11 shrink-0 items-center rounded-xl bg-[var(--color-accent)] px-5 text-sm font-semibold text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)]"
          >
            Ara
          </button>
        </div>

        <div class="flex items-center gap-2 text-sm text-[var(--color-muted)]">
          <label for="ana-semt-sec">Semt:</label>
          <select
            id="ana-semt-sec"
            value={neighborhood}
            onChange={(e) => setNeighborhood((e.currentTarget as HTMLSelectElement).value)}
            class="h-9 rounded-lg bg-transparent pr-1 font-medium text-[var(--color-ink)]"
          >
            <option value="tumu">Tüm {cityName}</option>
            {neighborhoods.map((n) => (
              <option key={n.slug} value={n.slug}>
                {n.name}
              </option>
            ))}
          </select>
        </div>
      </form>

      {showDropdown && (
        <section
          aria-label="Hızlı arama sonuçları"
          class="absolute inset-x-0 top-[3.75rem] z-50 max-h-[65vh] overflow-y-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 shadow-xl"
        >
          {loading && entries === null ? (
            <p class="px-3 py-4 text-sm text-[var(--color-muted)]">Aranıyor…</p>
          ) : groups.length === 0 ? (
            <div class="space-y-2 p-3">
              <p class="text-sm text-[var(--color-muted)]">
                Öne çıkanlarda doğrudan eşleşme yok. Tüm katalogda arayabilirsin:
              </p>
              <div class="flex flex-wrap gap-2">
                <a
                  href={exploreHref()}
                  class="inline-flex h-10 items-center rounded-xl bg-[var(--color-ink)] px-3.5 text-sm font-medium text-[var(--color-canvas)]"
                >
                  Tüm mekanlarda “{cleaned}” ara
                </a>
                <a
                  href={eventsHref()}
                  class="inline-flex h-10 items-center rounded-xl border border-[var(--color-border)] px-3.5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
                >
                  Etkinliklerde ara
                </a>
              </div>
            </div>
          ) : (
            <div class="space-y-3">
              {parsed.timeIntent && (
                <div class="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-surface-alt)] px-3 py-2 text-xs">
                  <span class="font-medium text-[var(--color-ink)]">
                    {NATURAL_TIME_LABELS[parsed.timeIntent]} için sonuçlar
                  </span>
                  <a
                    href={`${base}/${city}/plan/`}
                    class="font-semibold text-[var(--color-accent-ink)] hover:underline"
                  >
                    {NATURAL_TIME_LABELS[parsed.timeIntent]} planı yap
                  </a>
                </div>
              )}
              {groups.map((group) => (
                <div key={group.kind}>
                  <div class="flex items-center justify-between px-3 pt-1 pb-1">
                    <p class="text-xs font-semibold text-[var(--color-muted)]">
                      {group.label} ({group.total})
                    </p>
                    {group.kind === 'e' && (
                      <a
                        href={eventsHref()}
                        class="text-xs font-medium text-[var(--color-accent-ink)] hover:underline"
                      >
                        Tüm etkinlikler
                      </a>
                    )}
                    {group.kind === 'p' && (
                      <a
                        href={exploreHref()}
                        class="text-xs font-medium text-[var(--color-accent-ink)] hover:underline"
                      >
                        Tüm mekanlar
                      </a>
                    )}
                  </div>
                  <ul class="space-y-0.5">
                    {group.items.map((item) => (
                      <li key={`${item.kind}-${item.slug}`}>
                        <a
                          href={item.href}
                          class="flex flex-col rounded-xl px-3 py-2 transition-colors hover:bg-[var(--color-surface-alt)]"
                        >
                          <span class="truncate text-sm font-semibold text-[var(--color-ink)]">
                            {item.title}
                          </span>
                          <span class="truncate text-xs text-[var(--color-muted)]">
                            {item.meta}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}

              <div class="flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] px-2 pt-2 pb-1">
                <a
                  href={exploreHref()}
                  class="inline-flex h-10 items-center rounded-xl bg-[var(--color-surface-alt)] px-3.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-border)]"
                >
                  Tüm mekanlarda “{cleaned}” ara
                </a>
                <a
                  href={eventsHref()}
                  class="inline-flex h-10 items-center rounded-xl border border-[var(--color-border)] px-3.5 text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-ink)]"
                >
                  Etkinlik &amp; atölyelerde ara
                </a>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
