import { useState } from 'preact/hooks';
import type { NeighborhoodItem } from '../lib/data';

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

  function goExplore() {
    const params = new URLSearchParams();
    const cleaned = query.replace(/[<>]/g, '').trim().slice(0, 80);
    if (cleaned) params.set('q', cleaned);
    if (neighborhood !== 'tumu') params.set('semt', neighborhood);
    const qs = params.toString();
    const target = qs ? `${base}/${city}/kesfet/?${qs}` : `${base}/${city}/kesfet/`;
    window.location.assign(target);
  }

  return (
    <form
      role="search"
      aria-label="Hızlı mekan arama"
      onSubmit={(e) => {
        e.preventDefault();
        goExplore();
      }}
      class="space-y-2"
    >
      <div class="flex h-14 items-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] pr-1.5 pl-4 focus-within:border-[var(--color-ink)]">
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
          Mekan, yemek veya özellik ara
        </label>
        <input
          id="ana-mekan-ara"
          type="search"
          enterKeyHint="search"
          value={query}
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
          placeholder="Pide, kahve, caz, bahçe…"
          class="h-full min-w-0 flex-1 bg-transparent px-3 text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:outline-none"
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
  );
}
