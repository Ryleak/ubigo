import { useEffect, useMemo, useState } from 'preact/hooks';
import type { RouteItem } from '../lib/data';
import { matchesQuery } from '../lib/search';
import SearchField from './SearchField';
import { TRAVEL_MODE_LABELS, formatDuration } from '../lib/labels';
import {
  ROUTE_THEME_LABELS,
  buildRouteMapsLegs,
  type RouteTheme,
  type RouteTravelMode,
} from '../lib/routes';

export interface RoutesFilterAppProps {
  routes: readonly RouteItem[];
  base: string;
  city?: string;
}

const VALID_THEMES = new Set<string>(Object.keys(ROUTE_THEME_LABELS));
const VALID_MODES = new Set<string>(['walking', 'driving', 'transit']);

export default function RoutesFilterApp({ routes, base, city = 'ankara' }: RoutesFilterAppProps) {
  const [theme, setTheme] = useState<'tumu' | RouteTheme>('tumu');
  const [mode, setMode] = useState<'tumu' | RouteTravelMode>('tumu');
  const [guestOnly, setGuestOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [hydrated, setHydrated] = useState(false);

  const availableThemes = useMemo(() => {
    const counts = new Map<RouteTheme, number>();
    for (const r of routes) {
      counts.set(r.theme, (counts.get(r.theme) ?? 0) + 1);
    }
    return (Object.keys(ROUTE_THEME_LABELS) as RouteTheme[]).filter(
      (t) => (counts.get(t) ?? 0) > 0,
    );
  }, [routes]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tema') ?? '';
    if (VALID_THEMES.has(t)) setTheme(t as RouteTheme);
    const m = params.get('mod') ?? '';
    if (VALID_MODES.has(m)) setMode(m as RouteTravelMode);
    if (params.get('misafir') === '1') setGuestOnly(true);
    setQuery((params.get('q') ?? '').replace(/[<>]/g, '').slice(0, 80));
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    if (theme !== 'tumu') params.set('tema', theme);
    if (mode !== 'tumu') params.set('mod', mode);
    if (guestOnly) params.set('misafir', '1');
    if (query.trim()) params.set('q', query.trim());
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [theme, mode, guestOnly, query, hydrated]);

  const filtered = useMemo(() => {
    return routes.filter((r) => {
      if (theme !== 'tumu' && r.theme !== theme) return false;
      if (mode !== 'tumu' && r.mode !== mode) return false;
      if (guestOnly && !r.guestFriendly) return false;
      if (
        !matchesQuery(query, [
          r.name,
          r.subtitle,
          ROUTE_THEME_LABELS[r.theme],
          ...(r.tags ?? []),
          ...r.stops.map((s) => s.name),
        ])
      ) {
        return false;
      }
      return true;
    });
  }, [routes, theme, mode, guestOnly, query]);

  function resetFilters() {
    setTheme('tumu');
    setMode('tumu');
    setGuestOnly(false);
    setQuery('');
  }

  const hasActiveFilter =
    theme !== 'tumu' || mode !== 'tumu' || guestOnly || query.trim().length > 0;

  return (
    <div class="space-y-6">
      <section aria-label="Rota filtreleri" class="space-y-3">
        <SearchField
          id="rota-ara"
          label="Rotalarda ara"
          value={query}
          onInput={setQuery}
          placeholder="Rota, durak ya da semt ara (Ulus, Hamamönü…)"
        />
        <div class="rail -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0">
          <button
            type="button"
            aria-pressed={theme === 'tumu'}
            onClick={() => setTheme('tumu')}
            class={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium transition-colors ${
              theme === 'tumu'
                ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
            }`}
          >
            Tüm Temalar ({routes.length})
          </button>

          {availableThemes.map((t) => {
            const count = routes.filter((r) => r.theme === t).length;
            const active = theme === t;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={active}
                onClick={() => setTheme(active ? 'tumu' : t)}
                class={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                    : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
                }`}
              >
                {ROUTE_THEME_LABELS[t]} ({count})
              </button>
            );
          })}
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--color-border)] py-3">
          <div class="rail -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0 -mx-0 w-full sm:w-auto">
            {(['tumu', 'walking', 'transit', 'driving'] as const).map((m) => {
              const active = mode === m;
              const label = m === 'tumu' ? 'Tüm Ulaşım' : TRAVEL_MODE_LABELS[m];
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(m)}
                  class={`inline-flex min-h-10 shrink-0 items-center rounded-xl border px-3 text-sm font-medium transition-colors ${
                    active
                      ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                      : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}

            <button
              type="button"
              aria-pressed={guestOnly}
              onClick={() => setGuestOnly((v) => !v)}
              class={`inline-flex min-h-10 shrink-0 items-center rounded-xl border px-3 text-sm font-medium transition-colors ${
                guestOnly
                  ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                  : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)]'
              }`}
            >
              İlk Kez Gelenler
            </button>
          </div>

          <div class="flex items-center gap-3 text-xs text-[var(--color-muted)]">
            <span role="status" aria-live="polite">
              <strong class="font-semibold text-[var(--color-ink)]">{filtered.length}</strong> rota
            </span>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                class="font-semibold text-[var(--color-accent-ink)] hover:underline"
              >
                Temizle
              </button>
            )}
          </div>
        </div>
      </section>

      {filtered.length === 0 ? (
        <div class="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
          <p class="text-sm font-semibold text-[var(--color-ink)]">
            Seçtiğin filtrelere uygun rota bulunamadı.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            class="mt-3 inline-flex min-h-10 items-center rounded-xl bg-[var(--color-accent)] px-4 text-sm font-semibold text-[var(--color-on-accent)]"
          >
            Tüm Rotaları Göster
          </button>
        </div>
      ) : (
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((route) => {
            const detailUrl = `${base}/${city}/rota/${route.slug}/`;
            const legs = buildRouteMapsLegs(route.stops, route.mode);
            const previewStops = route.stops.slice(0, 4);
            const hiddenCount = route.stops.length - previewStops.length;

            return (
              <article
                key={route.slug}
                class="flex h-full flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
              >
                <p class="text-sm text-[var(--color-muted)]">
                  {route.stops.length} durak, {formatDuration(route.durationMin)},{' '}
                  {TRAVEL_MODE_LABELS[route.mode].toLocaleLowerCase('tr-TR')}
                </p>
                <h2 class="mt-0.5 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                  <a href={detailUrl} class="block py-0.5 hover:underline">
                    {route.name}
                  </a>
                </h2>
                <p class="mt-1 line-clamp-2 text-sm leading-relaxed text-[var(--color-muted)]">
                  {route.subtitle}
                </p>

                <ol class="mt-3 space-y-1.5 text-sm">
                  {previewStops.map((stop) => (
                    <li key={stop.order} class="flex items-center gap-2.5">
                      <span class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-alt)] text-xs font-medium text-[var(--color-muted)]">
                        {stop.order}
                      </span>
                      <span class="truncate text-[var(--color-ink)]">{stop.name}</span>
                    </li>
                  ))}
                  {hiddenCount > 0 && (
                    <li class="pl-7 text-[var(--color-muted)]">+{hiddenCount} durak daha</li>
                  )}
                </ol>

                <div class="mt-auto flex flex-wrap items-center gap-2 pt-4">
                  {legs.map((leg) => (
                    <a
                      key={leg.partNumber}
                      href={leg.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex h-10 items-center rounded-xl bg-[var(--color-accent)] px-3.5 text-sm font-medium text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)]"
                    >
                      {legs.length === 1 ? 'Haritada aç ↗' : `Bölüm ${leg.partNumber} ↗`}
                    </a>
                  ))}
                  <a
                    href={detailUrl}
                    class="inline-flex h-10 items-center px-2 text-sm font-medium text-[var(--color-accent-ink)] hover:underline"
                  >
                    Detay ve QR
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
