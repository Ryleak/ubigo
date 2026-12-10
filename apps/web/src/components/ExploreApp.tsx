import type { ComponentType } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import BottomSheet from './BottomSheet';
import { FilterChip, FilterRail } from './FilterControls';
import NeighborhoodMultiSelect from './NeighborhoodMultiSelect';
import Pagination from './Pagination';
import type { PlacesMapProps } from './PlacesMap';
import type { ExplorePlace, NeighborhoodItem } from '../lib/data';
import {
  EMPTY_MANIFEST,
  loadCatalogShard,
  placeDetailHref,
  selectShards,
  type CatalogManifest,
} from '../lib/place-catalog';
import { BADGE_LABELS, CATEGORY_LABELS, MOOD_LABELS, formatPriceLevel } from '../lib/labels';
import { formatFixMenuFrom } from '../lib/offers';
import { readFavorites, toggleFavorite } from '../lib/favorites';
import { formatDistance, type Geo } from '../lib/geo';
import { clampPage, parsePageParam, totalPages } from '../lib/pagination';
import { joinNeighborhoods, matchesNeighborhood, neighborhoodSlugs } from '../lib/semt';
import {
  DEFAULT_FILTERS,
  DISTANCE_OPTIONS,
  countAdvancedFilters,
  filterAndSortPlaces,
  warmPlaceSearchIndex,
  filtersToSearchParams,
  parseFiltersFromSearch,
  pickRandomResult,
  resolveReferenceLocation,
  type PlaceFilters,
  type PriceLevel,
  type SortMode,
} from '../lib/places-filter';

export interface ExploreAppProps {
  /** Derleme zamanında gömülen öne çıkan (kürasyon) kayıtlar. */
  places: readonly ExplorePlace[];
  neighborhoods: readonly NeighborhoodItem[];
  base: string;
  city?: string;
  /** OSM geniş kataloğu manifest'i; shard'lar istemcide tembel yüklenir. */
  catalogManifest?: CatalogManifest;
}

const PAGE_SIZE = 12;
/** Gece hayatı seçilince kategori sırasının altında görünen süzgeçler. */
const NIGHT_TAGS = ['fix-menu', 'canli-muzik', 'dans'] as const;

const BADGE_VARIANT_CLASS: Record<string, string> = {
  accent: 'bg-[var(--color-accent-soft)] text-[var(--color-accent-ink)]',
  gem: 'bg-[var(--color-gem-soft)] text-[var(--color-gem-ink)]',
  new: 'bg-[var(--color-new-soft)] text-[var(--color-new-ink)]',
  free: 'bg-[var(--color-free-soft)] text-[var(--color-free-ink)]',
  neutral: 'bg-[var(--color-surface-alt)] text-[var(--color-muted)]',
};

export default function ExploreApp({
  places: featuredPlaces,
  neighborhoods,
  base,
  city = 'ankara',
  catalogManifest = EMPTY_MANIFEST,
}: ExploreAppProps) {
  const neighborhoodMap = useMemo(
    () => new Map(neighborhoods.map((n) => [n.slug, n])),
    [neighborhoods],
  );
  const [catalogPlaces, setCatalogPlaces] = useState<ExplorePlace[]>([]);
  const [loadedShards, setLoadedShards] = useState<ReadonlySet<string>>(() => new Set());
  const [catalogStatus, setCatalogStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const places = useMemo(() => {
    if (catalogPlaces.length === 0) return featuredPlaces;
    const seen = new Set(featuredPlaces.map((p) => p.slug));
    const merged = [...featuredPlaces];
    for (const p of catalogPlaces) {
      if (!seen.has(p.slug)) {
        seen.add(p.slug);
        merged.push(p);
      }
    }
    return merged;
  }, [featuredPlaces, catalogPlaces]);

  const validNeighborhoods = useMemo(
    () => new Set(neighborhoods.map((n) => n.slug)),
    [neighborhoods],
  );
  const allSubcategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of places) {
      for (const s of p.subcategories) {
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [places]);

  const neighborhoodCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of places) {
      map.set(p.neighborhood, (map.get(p.neighborhood) ?? 0) + 1);
    }
    return map;
  }, [places]);

  const availableMoods = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of places) {
      for (const t of p.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Object.keys(MOOD_LABELS).filter((tag) => (counts.get(tag) ?? 0) > 0);
  }, [places]);

  const [filters, setFilters] = useState<PlaceFilters>(DEFAULT_FILTERS);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date('2026-12-08T12:00:00+03:00'));

  const [gpsGeo, setGpsGeo] = useState<Geo | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [gpsMessage, setGpsMessage] = useState('');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [MapComponent, setMapComponent] = useState<ComponentType<PlacesMapProps> | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState('');

  const [favorites, setFavorites] = useState<string[]>([]);
  const [pickedSlug, setPickedSlug] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const spotlightRef = useRef<HTMLElement | null>(null);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNow(new Date());
    setFavorites(readFavorites());
    const parsed = parseFiltersFromSearch(
      window.location.search,
      validNeighborhoods,
      allSubcategories,
    );
    setFilters(parsed);
    setPage(parsePageParam(window.location.search));
    setHydrated(true);

    // Geri/ileri tuşu: sayfa ve filtreleri URL'den yeniden oku
    function onPopState() {
      setFilters(
        parseFiltersFromSearch(window.location.search, validNeighborhoods, allSubcategories),
      );
      setPage(parsePageParam(window.location.search));
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // Katalog yüklenince alt tür listesi genişler; ilk yüklemeyi yeniden tetiklememek için
    // bu etki yalnız semt listesine bağlıdır. Alt tür parametresi aşağıda ayrıca çözülür.
  }, [validNeighborhoods]);

  // URL'deki alt tür (alttur) yalnız katalogda varsa, katalog geldikten sonra uygula.
  useEffect(() => {
    if (!hydrated || filters.subcategory) return;
    const wanted = new URLSearchParams(window.location.search).get('alttur');
    if (!wanted) return;
    const parsed = parseFiltersFromSearch(
      window.location.search,
      validNeighborhoods,
      allSubcategories,
    );
    if (parsed.subcategory) {
      setFilters((prev) => ({ ...prev, subcategory: parsed.subcategory }));
    }
  }, [allSubcategories, hydrated]);

  // Katalog shard'larını etkin süzgece göre tembel yükle (kategori ve semt seçimi daraltır).
  useEffect(() => {
    if (!hydrated || catalogManifest.shards.length === 0) return;
    const categoryOpt = filters.category !== 'tumu' ? { categories: [filters.category] } : {};
    const picked = neighborhoodSlugs(filters.neighborhood);
    const candidates =
      picked.length === 0
        ? selectShards(catalogManifest, categoryOpt)
        : picked.flatMap((slug) =>
            selectShards(catalogManifest, { ...categoryOpt, neighborhood: slug }),
          );
    const wanted = [...new Map(candidates.map((s) => [s.file, s])).values()].filter(
      (s) => !loadedShards.has(s.file),
    );
    if (wanted.length === 0) return;
    let cancelled = false;
    setCatalogStatus('loading');
    const load = () =>
      Promise.all(
        wanted.map((s) =>
          loadCatalogShard(base, city, s, catalogManifest.version, neighborhoodMap),
        ),
      )
        .then((lists) => {
          if (cancelled) return;
          setCatalogPlaces((prev) => {
            const next = [...prev];
            for (const list of lists) next.push(...list);
            return next;
          });
          setLoadedShards((prev) => {
            const next = new Set(prev);
            for (const s of wanted) next.add(s.file);
            return next;
          });
          setCatalogStatus('idle');
        })
        .catch(() => {
          if (!cancelled) setCatalogStatus('error');
        });
    // İlk boyamayı bekletmemek için boşta kalınca başlat.
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof w.requestIdleCallback === 'function') {
      w.requestIdleCallback(() => void load(), { timeout: 1200 });
    } else {
      window.setTimeout(() => void load(), 50);
    }
    return () => {
      cancelled = true;
    };
  }, [hydrated, filters.category, filters.neighborhood, catalogManifest, loadedShards]);

  function buildUrl(nextFilters: PlaceFilters, nextPage: number): string {
    const params = filtersToSearchParams(nextFilters);
    if (nextPage > 1) params.set('s', String(nextPage));
    const qs = params.toString();
    return qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  }

  useEffect(() => {
    if (!hydrated) return;
    const nextUrl = buildUrl(filters, page);
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [filters, page, hydrated]);

  const refLocation = useMemo(
    () => resolveReferenceLocation(filters.neighborhood, gpsGeo, neighborhoods),
    [filters.neighborhood, gpsGeo, neighborhoods],
  );

  // Yeni katalog parçaları gelince arama indeksini boşta önceden kur.
  useEffect(() => warmPlaceSearchIndex(places), [places]);

  const results = useMemo(
    () => filterAndSortPlaces(places, filters, refLocation, now),
    [places, filters, refLocation, now],
  );

  // Contextual subcategories based on active category & neighborhood
  const contextualSubcategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of places) {
      if (filters.category !== 'tumu' && p.category !== filters.category) continue;
      if (!matchesNeighborhood(filters.neighborhood, p.neighborhood)) continue;
      for (const s of p.subcategories) {
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [places, filters.category, filters.neighborhood]);

  const pickedResult = useMemo(
    () => (pickedSlug ? (results.find((r) => r.place.slug === pickedSlug) ?? null) : null),
    [results, pickedSlug],
  );

  function updateFilters(updater: (prev: PlaceFilters) => PlaceFilters) {
    setFilters((prev) => updater(prev));
    setPage(1);
    setPickedSlug(null);
  }

  function resetAllFilters() {
    setFilters(DEFAULT_FILTERS);
    setPage(1);
    setPickedSlug(null);
  }

  function goToPage(next: number) {
    const target = clampPage(next, totalPages(results.length, PAGE_SIZE));
    if (target === page) return;
    window.history.pushState(null, '', buildUrl(filters, target));
    setPage(target);
    listTopRef.current?.scrollIntoView({ block: 'start' });
  }

  function handleRequestGps() {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('error');
      setGpsMessage('Tarayıcın konum özelliğini desteklemiyor. Semt seçerek devam edebilirsin.');
      return;
    }

    setGpsStatus('loading');
    setGpsMessage('');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsGeo({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setGpsStatus('ready');
        setGpsMessage('Konum alındı (cihazından çıkmaz)');
        updateFilters((prev) => ({
          ...prev,
          sort: prev.sort === 'yeni' ? 'yeni' : 'mesafe',
        }));
      },
      () => {
        setGpsStatus('error');
        setGpsMessage('Konum izni alınamadı. Yukarıdan semt seçerek mesafe hesaplayabilirsin.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120_000 },
    );
  }

  function handleClearGps() {
    setGpsGeo(null);
    setGpsStatus('idle');
    setGpsMessage('');
  }

  function handleTogglePrice(level: PriceLevel) {
    updateFilters((prev) => {
      const exists = prev.priceLevels.includes(level);
      const next = exists
        ? prev.priceLevels.filter((p) => p !== level)
        : [...prev.priceLevels, level].sort((a, b) => a - b);
      return { ...prev, priceLevels: next };
    });
  }

  function handleToggleMoodTag(tag: string) {
    updateFilters((prev) => {
      const exists = prev.tags.includes(tag);
      const next = exists ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag];
      return { ...prev, tags: next };
    });
  }

  function handlePickForMe() {
    const choice = pickRandomResult(results, pickedSlug ?? undefined);
    if (!choice) return;
    setPickedSlug(choice.place.slug);
    window.setTimeout(() => {
      spotlightRef.current?.focus({ preventScroll: true });
    }, 20);
  }

  function handleSwitchToMap() {
    setViewMode('map');
    if (!MapComponent && !mapLoading) {
      setMapLoading(true);
      setMapError('');
      import('./PlacesMap')
        .then((mod) => {
          setMapComponent(() => mod.default);
        })
        .catch(() => {
          setMapError('Harita yüklenemedi. Liste görünümünü kullanabilirsiniz.');
        })
        .finally(() => {
          setMapLoading(false);
        });
    }
  }

  function handleToggleFav(slug: string) {
    setFavorites(toggleFavorite(slug));
  }

  const advancedCount = countAdvancedFilters(filters);

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (filters.query.trim()) {
    activeChips.push({
      key: 'query',
      label: `Arama: "${filters.query.trim()}"`,
      onRemove: () => updateFilters((p) => ({ ...p, query: '' })),
    });
  }
  for (const slug of neighborhoodSlugs(filters.neighborhood)) {
    const nName = neighborhoods.find((n) => n.slug === slug)?.name ?? slug;
    activeChips.push({
      key: `neighborhood-${slug}`,
      label: `Semt: ${nName}`,
      onRemove: () =>
        updateFilters((p) => ({
          ...p,
          neighborhood: joinNeighborhoods(
            neighborhoodSlugs(p.neighborhood).filter((s) => s !== slug),
          ),
        })),
    });
  }
  if (filters.category !== 'tumu') {
    activeChips.push({
      key: 'category',
      label: `Kategori: ${CATEGORY_LABELS[filters.category] ?? filters.category}`,
      onRemove: () => updateFilters((p) => ({ ...p, category: 'tumu' })),
    });
  }
  if (filters.subcategory) {
    activeChips.push({
      key: 'subcategory',
      label: `Tür: ${filters.subcategory}`,
      onRemove: () => updateFilters((p) => ({ ...p, subcategory: '' })),
    });
  }
  if (filters.openNow) {
    activeChips.push({
      key: 'openNow',
      label: 'Şimdi açık',
      onRemove: () => updateFilters((p) => ({ ...p, openNow: false })),
    });
  }
  for (const level of filters.priceLevels) {
    activeChips.push({
      key: `price-${level}`,
      label: `Fiyat: ${formatPriceLevel(level)}`,
      onRemove: () => handleTogglePrice(level),
    });
  }
  if (filters.maxDistanceKm !== null) {
    activeChips.push({
      key: 'distance',
      label: `Mesafe: ≤ ${filters.maxDistanceKm} km`,
      onRemove: () => updateFilters((p) => ({ ...p, maxDistanceKm: null })),
    });
  }
  for (const tag of filters.tags) {
    activeChips.push({
      key: `tag-${tag}`,
      label: MOOD_LABELS[tag] ?? tag,
      onRemove: () => handleToggleMoodTag(tag),
    });
  }
  if (filters.badge) {
    activeChips.push({
      key: 'badge',
      label: BADGE_LABELS[filters.badge]?.label ?? filters.badge,
      onRemove: () => updateFilters((p) => ({ ...p, badge: '' })),
    });
  }

  const pages = totalPages(results.length, PAGE_SIZE);
  const currentPage = clampPage(page, pages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const visibleResults = results.slice(pageStart, pageStart + PAGE_SIZE);

  const chipActive = 'bg-[var(--color-ink)] text-[var(--color-canvas)]';
  const toolBtn =
    'inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors';
  const toolIdle =
    'border-[var(--color-border)] text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]';

  return (
    <div class="space-y-5">
      {/* Arama + semt + konum */}
      <section aria-label="Arama ve konum kontrolleri" class="space-y-2">
        <div class="flex flex-col gap-2 sm:flex-row">
          <div class="relative flex-1" role="search">
            <label for="mekan-ara" class="sr-only">
              Mekan, mutfak, semt veya özellik ara
            </label>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              class="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-[var(--color-muted)]"
            >
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4" stroke-linecap="round" />
            </svg>
            <input
              id="mekan-ara"
              type="search"
              value={filters.query}
              onInput={(e) => {
                const value = (e.currentTarget as HTMLInputElement).value.slice(0, 80);
                updateFilters((prev) => ({ ...prev, query: value }));
              }}
              placeholder="Mekan, lezzet veya özellik ara"
              class="h-12 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] pr-3.5 pl-10 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-ink)] focus:outline-none"
            />
          </div>

          <div class="flex gap-2">
            <NeighborhoodMultiSelect
              id="semt-secici"
              neighborhoods={neighborhoods}
              value={filters.neighborhood}
              onChange={(value) => updateFilters((prev) => ({ ...prev, neighborhood: value }))}
              counts={neighborhoodCounts}
              class="min-w-0 flex-1 sm:w-56 sm:flex-none"
            />

            <button
              type="button"
              onClick={gpsGeo ? handleClearGps : handleRequestGps}
              disabled={gpsStatus === 'loading'}
              aria-pressed={gpsGeo !== null}
              aria-label={gpsGeo ? 'GPS konumunu temizle' : 'Konumum (GPS)'}
              title={gpsGeo ? 'Konumu kapat' : 'Konumumu kullan'}
              class={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                gpsGeo
                  ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                  : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]'
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                class={`h-5 w-5 ${gpsStatus === 'loading' ? 'animate-pulse' : ''}`}
              >
                <circle cx="10" cy="10" r="3" />
                <path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </div>

        {gpsMessage && (
          <p
            role="status"
            aria-live="polite"
            class={`text-xs ${gpsStatus === 'error' ? 'text-[var(--color-accent-ink)]' : 'text-[var(--color-muted)]'}`}
          >
            {gpsMessage}
          </p>
        )}
      </section>

      <section aria-label="Kategori filtreleri">
        <FilterRail label="Kategoriler">
          <FilterChip
            active={filters.category === 'tumu'}
            onClick={() => updateFilters((p) => ({ ...p, category: 'tumu', subcategory: '' }))}
          >
            Tümü
          </FilterChip>
          {Object.entries(CATEGORY_LABELS).map(([id, label]) => (
            <FilterChip
              key={id}
              active={filters.category === id}
              onClick={() =>
                updateFilters((p) => ({
                  ...p,
                  category: p.category === id ? 'tumu' : id,
                  subcategory: '',
                }))
              }
            >
              {label}
            </FilterChip>
          ))}
        </FilterRail>
        {filters.category === 'gece-hayati' && (
          <div class="mt-2">
            <FilterRail label="Gece hayatı türü">
              <FilterChip
                active={filters.subcategory === 'Meyhane'}
                onClick={() =>
                  updateFilters((p) => ({
                    ...p,
                    subcategory: p.subcategory === 'Meyhane' ? '' : 'Meyhane',
                  }))
                }
              >
                Meyhane
              </FilterChip>
              {NIGHT_TAGS.map((tag) => (
                <FilterChip
                  key={tag}
                  active={filters.tags.includes(tag)}
                  onClick={() => handleToggleMoodTag(tag)}
                >
                  {MOOD_LABELS[tag] ?? tag}
                </FilterChip>
              ))}
            </FilterRail>
          </div>
        )}
      </section>

      {/* Araç çubuğu */}
      <section
        aria-label="Hızlı filtreler ve görünüm ayarları"
        class="flex flex-wrap items-center justify-between gap-2 border-y border-[var(--color-border)] py-3"
      >
        <p role="status" aria-live="polite" class="text-sm text-[var(--color-muted)]">
          <strong class="font-semibold text-[var(--color-ink)]">{results.length}</strong> mekan
          {catalogStatus === 'loading' && <span> · tüm Ankara kataloğu yükleniyor…</span>}
          {catalogStatus === 'error' && (
            <span> · geniş katalog yüklenemedi, öne çıkanlar gösteriliyor</span>
          )}
        </p>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={filters.openNow}
            onClick={() => updateFilters((p) => ({ ...p, openNow: !p.openNow }))}
            class={`${toolBtn} ${
              filters.openNow
                ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                : toolIdle
            }`}
          >
            Şimdi açık
          </button>

          <button type="button" onClick={() => setSheetOpen(true)} class={`${toolBtn} ${toolIdle}`}>
            <span>Filtreler</span>
            {advancedCount > 0 && (
              <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-ink)] px-1.5 text-xs font-semibold text-[var(--color-canvas)]">
                {advancedCount}
              </span>
            )}
          </button>

          <label for="siralama-secici" class="sr-only">
            Sıralama ölçütü
          </label>
          <select
            id="siralama-secici"
            value={filters.sort}
            onChange={(e) => {
              const value = (e.currentTarget as HTMLSelectElement).value as SortMode;
              updateFilters((p) => ({ ...p, sort: value }));
            }}
            class="h-10 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 text-sm text-[var(--color-ink)]"
          >
            <option value="akilli">Önerilen</option>
            <option value="mesafe">En yakın</option>
            <option value="yeni">En yeni</option>
          </select>

          <button
            type="button"
            disabled={results.length === 0}
            onClick={handlePickForMe}
            aria-label="Bana seç"
            title="Benim yerime seç"
            class={`${toolBtn} ${toolIdle} disabled:opacity-40`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              class="h-4 w-4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
            >
              <rect x="3" y="3" width="14" height="14" rx="3" />
              <circle cx="7" cy="7" r="1" fill="currentColor" />
              <circle cx="13" cy="13" r="1" fill="currentColor" />
              <circle cx="10" cy="10" r="1" fill="currentColor" />
            </svg>
            <span class="hidden sm:inline">Bana seç</span>
          </button>

          <div
            role="group"
            aria-label="Görünüm seçimi"
            class="inline-flex h-10 rounded-full border border-[var(--color-border)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              class={`rounded-full px-3.5 text-sm font-medium ${
                viewMode === 'list'
                  ? chipActive
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              Liste
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'map'}
              onClick={handleSwitchToMap}
              class={`rounded-full px-3.5 text-sm font-medium ${
                viewMode === 'map'
                  ? chipActive
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              Harita
            </button>
          </div>
        </div>
      </section>

      {/* Aktif filtreler */}
      {activeChips.length > 0 && (
        <section aria-label="Aktif filtreler" class="flex flex-wrap items-center gap-1.5">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`${chip.label} filtresini kaldır`}
              class="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--color-surface-alt)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-border)]"
            >
              <span>{chip.label}</span>
              <span aria-hidden="true" class="text-[var(--color-muted)]">
                ×
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={resetAllFilters}
            class="inline-flex h-8 items-center px-2 text-xs font-medium text-[var(--color-muted)] underline-offset-2 hover:text-[var(--color-ink)] hover:underline"
          >
            Filtreleri temizle
          </button>
        </section>
      )}

      {/* Benim yerime seç */}
      {pickedResult && (
        <section
          ref={spotlightRef}
          tabIndex={-1}
          aria-live="polite"
          aria-label="Senin için seçilen mekan"
          class="rounded-2xl border border-[var(--color-ink)] bg-[var(--color-surface)] p-5"
        >
          <p class="text-xs font-medium text-[var(--color-muted)]">Senin için seçtim</p>
          <h2 class="mt-1 text-xl font-semibold text-[var(--color-ink)]">
            <a href={placeDetailHref(base, city, pickedResult.place)} class="hover:underline">
              {pickedResult.place.name}
            </a>
          </h2>
          <p class="mt-1 text-sm text-[var(--color-muted)]">
            {CATEGORY_LABELS[pickedResult.place.category] ?? pickedResult.place.category} ·{' '}
            {pickedResult.place.neighborhoodLabel} · {formatDistance(pickedResult.distanceKm)} ·{' '}
            {formatPriceLevel(pickedResult.place.priceLevel)}
          </p>
          <div class="mt-4 flex flex-wrap gap-2">
            <a
              href={placeDetailHref(base, city, pickedResult.place)}
              class="inline-flex h-9 items-center rounded-lg bg-[var(--color-ink)] px-4 text-sm font-medium text-[var(--color-canvas)]"
            >
              Mekan Detayı
            </a>
            <button
              type="button"
              onClick={handlePickForMe}
              disabled={results.length <= 1}
              class={`${toolBtn} ${toolIdle} disabled:opacity-40`}
            >
              Başka seç
            </button>
            <button
              type="button"
              onClick={() => setPickedSlug(null)}
              class="inline-flex h-9 items-center px-2 text-sm text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            >
              Kapat
            </button>
          </div>
        </section>
      )}

      {/* Liste ya da harita */}
      {viewMode === 'map' ? (
        <div>
          {mapLoading && (
            <div class="rounded-2xl border border-[var(--color-border)] p-10 text-center text-sm text-[var(--color-muted)]">
              Harita yükleniyor...
            </div>
          )}
          {mapError && (
            <div class="rounded-2xl border border-[var(--color-border)] p-6 text-sm text-[var(--color-ink)]">
              {mapError}
            </div>
          )}
          {MapComponent && (
            <MapComponent
              results={results}
              refLocation={refLocation}
              maxDistanceKm={filters.maxDistanceKm}
              favorites={favorites}
              onToggleFavorite={handleToggleFav}
              base={base}
            />
          )}
        </div>
      ) : results.length === 0 ? (
        <div class="py-16 text-center">
          <h2 class="text-lg font-semibold text-[var(--color-ink)]">Sonuç bulunamadı</h2>
          <p class="mt-1 text-sm text-[var(--color-muted)]">
            Arama kelimesini değiştir ya da bazı filtreleri kaldır.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            class="mt-4 inline-flex h-10 items-center rounded-lg bg-[var(--color-ink)] px-4 text-sm font-medium text-[var(--color-canvas)]"
          >
            Tüm filtreleri temizle
          </button>
        </div>
      ) : (
        <div ref={listTopRef} class="scroll-mt-24 space-y-8">
          <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleResults.map(({ place, distanceKm, openStatus, isNew }) => {
              const isFav = favorites.includes(place.slug);
              const detailUrl = placeDetailHref(base, city, place);
              const gem = place.badges.includes('gizli-cevher');

              return (
                <li
                  key={place.slug}
                  class="group relative flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 transition-colors hover:border-[var(--color-muted)]"
                >
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <p class="truncate text-xs text-[var(--color-muted)]">
                        {CATEGORY_LABELS[place.category] ?? place.category} ·{' '}
                        {place.neighborhoodLabel}
                      </p>
                      <h3 class="mt-1 text-base leading-snug font-semibold text-[var(--color-ink)]">
                        <a href={detailUrl} class="after:absolute after:inset-0 after:rounded-2xl">
                          {place.name}
                        </a>
                      </h3>
                    </div>
                    <button
                      type="button"
                      aria-pressed={isFav}
                      aria-label={
                        isFav ? `Favoride: ${place.name} (çıkar)` : `Kaydet: ${place.name}`
                      }
                      onClick={() => handleToggleFav(place.slug)}
                      class={`relative z-10 -mt-1 -mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--color-surface-alt)] ${
                        isFav ? 'text-[var(--color-accent)]' : 'text-[var(--color-muted)]'
                      }`}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 20 20"
                        class="h-5 w-5"
                        fill={isFav ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        stroke-width="1.6"
                      >
                        <path
                          d="M10 17s-6.5-3.9-6.5-8.6A3.6 3.6 0 0 1 10 6.1a3.6 3.6 0 0 1 6.5 2.3C16.5 13.1 10 17 10 17Z"
                          stroke-linejoin="round"
                        />
                      </svg>
                    </button>
                  </div>

                  <p class="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--color-muted)]">
                    {place.summary}
                  </p>

                  <div class="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-xs text-[var(--color-muted)]">
                    <span class="font-medium text-[var(--color-ink)]">
                      {formatDistance(distanceKm)}
                    </span>
                    <span>
                      {place.fixMenuFrom === undefined
                        ? formatPriceLevel(place.priceLevel)
                        : formatFixMenuFrom(place.fixMenuFrom)}
                    </span>
                    {openStatus.status !== 'unknown' && (
                      <span
                        class={
                          openStatus.status === 'open'
                            ? 'font-medium text-[var(--color-free-ink)]'
                            : ''
                        }
                      >
                        {openStatus.label}
                      </span>
                    )}
                    {(isNew || place.badges.includes('yeni')) && (
                      <span class={`rounded px-1.5 py-0.5 font-medium ${BADGE_VARIANT_CLASS.new}`}>
                        Yeni
                      </span>
                    )}
                    {gem && (
                      <span class={`rounded px-1.5 py-0.5 font-medium ${BADGE_VARIANT_CLASS.gem}`}>
                        {BADGE_LABELS['gizli-cevher']?.label ?? 'Gizli cevher'}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div class="space-y-2">
            <Pagination
              page={currentPage}
              pages={pages}
              onChange={goToPage}
              label="Mekan sayfaları"
            />
            {pages > 1 && (
              <p class="text-center text-xs text-[var(--color-muted)]">
                {pageStart + 1}–{pageStart + visibleResults.length} / {results.length}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Filter BottomSheet */}
      <BottomSheet open={sheetOpen} title="Detaylı Filtreler" onClose={() => setSheetOpen(false)}>
        <div class="space-y-6">
          {/* Price Filter */}
          <fieldset class="space-y-2">
            <legend class="text-sm font-medium text-[var(--color-muted)]">Fiyat Aralığı</legend>
            <div class="flex flex-wrap gap-2">
              {([1, 2, 3, 4] as const).map((level) => {
                const active = filters.priceLevels.includes(level);
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleTogglePrice(level)}
                    class={`inline-flex min-h-10 items-center rounded-xl border px-4 text-sm font-bold transition-colors ${
                      active
                        ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                        : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-muted)]'
                    }`}
                  >
                    {formatPriceLevel(level)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Max Distance Filter */}
          <fieldset class="space-y-2">
            <legend class="text-sm font-medium text-[var(--color-muted)]">
              En Fazla Mesafe ({refLocation.label})
            </legend>
            <div class="flex flex-wrap gap-2">
              {DISTANCE_OPTIONS.map((opt) => {
                const active = filters.maxDistanceKm === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateFilters((p) => ({ ...p, maxDistanceKm: opt.value }))}
                    class={`inline-flex min-h-10 items-center rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
                      active
                        ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                        : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-muted)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Subcategory Picker */}
          <div class="space-y-2">
            <label for="alttur-secici" class="block text-sm font-medium text-[var(--color-muted)]">
              Mutfak / Alt Tür
            </label>
            <select
              id="alttur-secici"
              value={filters.subcategory}
              onChange={(e) => {
                const value = (e.currentTarget as HTMLSelectElement).value;
                updateFilters((p) => ({ ...p, subcategory: value }));
              }}
              class="min-h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-3 text-sm font-medium text-[var(--color-ink)]"
            >
              <option value="">Tüm alt türler</option>
              {contextualSubcategories.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>

          {/* Mood Tags */}
          <fieldset class="space-y-2">
            <legend class="text-sm font-medium text-[var(--color-muted)]">
              Ruh Hali &amp; Özellikler
            </legend>
            <div class="flex flex-wrap gap-2">
              {availableMoods.map((tag) => {
                const active = filters.tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleToggleMoodTag(tag)}
                    class={`inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                        : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-muted)]'
                    }`}
                  >
                    {MOOD_LABELS[tag] ?? tag}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Badges */}
          <fieldset class="space-y-2">
            <legend class="text-sm font-medium text-[var(--color-muted)]">Rozet</legend>
            <div class="flex flex-wrap gap-2">
              {Object.entries(BADGE_LABELS)
                .filter(([key]) => key !== 'topluluk-onerisi')
                .map(([key, info]) => {
                  const active = filters.badge === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        updateFilters((p) => ({
                          ...p,
                          badge: p.badge === key ? '' : key,
                        }))
                      }
                      class={`inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                          : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-muted)]'
                      }`}
                    >
                      {info.label}
                    </button>
                  );
                })}
            </div>
          </fieldset>

          <div class="flex items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4">
            <button
              type="button"
              onClick={resetAllFilters}
              class="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border)] px-4 text-sm font-semibold text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            >
              Temizle
            </button>
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              class="inline-flex min-h-10 items-center rounded-xl bg-[var(--color-ink)] px-5 text-sm font-semibold text-[var(--color-canvas)]"
            >
              {results.length} Sonucu Gör
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
