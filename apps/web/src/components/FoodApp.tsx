import type { ComponentType } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FilterChip, FilterRail, ResultBar } from './FilterControls';
import NeighborhoodMultiSelect from './NeighborhoodMultiSelect';
import Pagination from './Pagination';
import PlaceListCard from './PlaceListCard';
import type { MapBounds, PlacesMapProps } from './PlacesMap';
import { CUISINES, cuisinesOf, matchesCuisine, parseCuisineParam } from '../lib/cuisines';
import type { ExplorePlace, NeighborhoodItem } from '../lib/data';
import { readFavorites, toggleFavorite } from '../lib/favorites';
import type { Geo } from '../lib/geo';
import type { CatalogManifest } from '../lib/place-catalog';
import {
  DEFAULT_FILTERS,
  filterAndSortPlaces,
  resolveReferenceLocation,
  type ReferenceLocation,
} from '../lib/places-filter';
import { parseNeighborhoodParam } from '../lib/semt';
import { usePagination } from '../lib/use-pagination';
import { usePlaceCatalog } from '../lib/use-place-catalog';

export interface FoodAppProps {
  /** Derleme zamanında gömülen, elle seçilmiş yemek yerleri. */
  places: readonly ExplorePlace[];
  neighborhoods: readonly NeighborhoodItem[];
  base: string;
  city?: string;
  catalogManifest: CatalogManifest;
}

/** Seçme listede bundan az sonuç kalınca bütün yerlere geçiş önerilir. */
const FEW_RESULTS = 6;

export default function FoodApp({
  places: picks,
  neighborhoods,
  base,
  city = 'ankara',
  catalogManifest,
}: FoodAppProps) {
  const [query, setQuery] = useState('');
  const [neighborhood, setNeighborhood] = useState('tumu');
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [openNow, setOpenNow] = useState(false);
  const [cheap, setCheap] = useState(false);
  const [michelin, setMichelin] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [view, setView] = useState<'liste' | 'harita'>('liste');

  const [gpsGeo, setGpsGeo] = useState<Geo | null>(null);
  const [mapPoint, setMapPoint] = useState<Geo | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [bounds, setBounds] = useState<MapBounds | null>(null);

  const [MapComponent, setMapComponent] = useState<ComponentType<PlacesMapProps> | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date('2026-12-08T12:00:00+03:00'));

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery((params.get('q') ?? '').replace(/[<>]/g, '').slice(0, 80));
    setNeighborhood(
      parseNeighborhoodParam(params.get('semt') ?? '', new Set(neighborhoods.map((n) => n.slug))),
    );
    setCuisines(parseCuisineParam(params.get('mutfak') ?? ''));
    setOpenNow(params.get('acik') === '1');
    setCheap(params.get('ekonomik') === '1');
    setMichelin(params.get('michelin') === '1');
    setShowAll(params.get('hepsi') === '1');
    if (params.get('gorunum') === 'harita') setView('harita');
    setNow(new Date());
    setFavorites(readFavorites());
    setHydrated(true);
  }, [neighborhoods]);

  const { places: catalog, status: catalogStatus } = usePlaceCatalog({
    featured: picks,
    manifest: catalogManifest,
    neighborhoods,
    base,
    city,
    category: 'yemek',
    neighborhood,
    enabled: hydrated && showAll,
  });
  const places = showAll ? catalog : picks;

  // Tek başlangıç noktası vardır: haritada seçilen yer, cihazın konumu ya da semt.
  const refLocation = useMemo<ReferenceLocation>(
    () =>
      mapPoint
        ? { geo: mapPoint, label: 'Haritadaki nokta', isGps: true, isNeighborhood: false }
        : resolveReferenceLocation(neighborhood, gpsGeo, neighborhoods),
    [mapPoint, gpsGeo, neighborhood, neighborhoods],
  );
  const nearMode = mapPoint !== null || gpsGeo !== null;

  const beforeCuisine = useMemo(
    () =>
      filterAndSortPlaces(
        places,
        {
          ...DEFAULT_FILTERS,
          category: 'yemek',
          query,
          neighborhood,
          openNow,
          tags: cheap ? ['ekonomik'] : [],
          badge: michelin ? 'michelin' : '',
          sort: nearMode ? 'mesafe' : 'akilli',
        },
        refLocation,
        now,
      ),
    [places, query, neighborhood, openNow, cheap, michelin, nearMode, refLocation, now],
  );

  const cuisineCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of beforeCuisine) {
      for (const id of cuisinesOf(r.place)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [beforeCuisine]);

  const neighborhoodCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of places) map.set(p.neighborhood, (map.get(p.neighborhood) ?? 0) + 1);
    return map;
  }, [places]);

  const results = useMemo(
    () => beforeCuisine.filter((r) => matchesCuisine(r.place, cuisines)),
    [beforeCuisine, cuisines],
  );

  // Harita açıkken liste, haritada görünen alanı izler.
  const visibleArea = view === 'harita' ? bounds : null;
  const listed = useMemo(
    () =>
      visibleArea
        ? results.filter(
            ({ place: { geo } }) =>
              geo.lng >= visibleArea.west &&
              geo.lng <= visibleArea.east &&
              geo.lat >= visibleArea.south &&
              geo.lat <= visibleArea.north,
          )
        : results,
    [results, visibleArea],
  );

  const { page, rawPage, pages, visible, topRef, goToPage } = usePagination(
    listed,
    JSON.stringify([
      query,
      neighborhood,
      cuisines,
      openNow,
      cheap,
      michelin,
      showAll,
      refLocation.geo,
      visibleArea,
    ]),
    hydrated,
  );

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (neighborhood !== 'tumu') params.set('semt', neighborhood);
    if (cuisines.length > 0) params.set('mutfak', cuisines.join(','));
    if (openNow) params.set('acik', '1');
    if (cheap) params.set('ekonomik', '1');
    if (michelin) params.set('michelin', '1');
    if (showAll) params.set('hepsi', '1');
    if (view === 'harita') params.set('gorunum', 'harita');
    if (rawPage > 1) params.set('s', String(rawPage));
    const qs = params.toString();
    window.history.replaceState(
      null,
      '',
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname,
    );
  }, [hydrated, query, neighborhood, cuisines, openNow, cheap, michelin, showAll, view, rawPage]);

  useEffect(() => {
    if (view !== 'harita' || MapComponent) return;
    setMapFailed(false);
    import('./PlacesMap')
      .then((mod) => setMapComponent(() => mod.default))
      .catch(() => setMapFailed(true));
  }, [view, MapComponent]);

  const clearLocation = useCallback(() => {
    setGpsGeo(null);
    setMapPoint(null);
    setGpsError('');
  }, []);

  function findNearby() {
    if (!('geolocation' in navigator)) {
      setGpsError('Tarayıcın konum vermiyor. Semt seç ya da haritada bir yere dokun.');
      return;
    }
    setGpsLoading(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsGeo({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setMapPoint(null);
        setNeighborhood('tumu');
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        setGpsError('Konum izni alınamadı. Semt seç ya da haritada bir yere dokun.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120_000 },
    );
  }

  const pickPoint = useCallback(
    (geo: Geo) => {
      clearLocation();
      setMapPoint(geo);
      setNeighborhood('tumu');
    },
    [clearLocation],
  );

  // Noktaya dokunmak haritayı yerinden oynatmaz; yalnız konum ve semt ortalar.
  const fitKeyRef = useRef('');
  if (!mapPoint) {
    fitKeyRef.current = gpsGeo ? `gps:${gpsGeo.lat},${gpsGeo.lng}` : `semt:${neighborhood}`;
  }
  const picker = {
    onPickPoint: pickPoint,
    onViewChange: setBounds,
    fitKey: fitKeyRef.current,
  };

  function resetAll() {
    setQuery('');
    setNeighborhood('tumu');
    setCuisines([]);
    setOpenNow(false);
    setCheap(false);
    setMichelin(false);
    clearLocation();
  }

  function toggleCuisine(id: string) {
    setCuisines((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const hasFilter =
    query.trim() !== '' ||
    neighborhood !== 'tumu' ||
    cuisines.length > 0 ||
    openNow ||
    cheap ||
    michelin ||
    nearMode;

  const note = [
    nearMode ? ', en yakından uzağa' : '',
    ` · mesafe: ${refLocation.label}`,
    showAll && catalogStatus === 'loading' ? ' · tüm yerler yükleniyor…' : '',
    showAll && catalogStatus === 'error' ? ' · tüm yerler yüklenemedi' : '',
  ].join('');

  const segment = (active: boolean) =>
    `h-full rounded-full px-3.5 text-sm font-medium ${
      active
        ? 'bg-[var(--color-ink)] text-[var(--color-canvas)]'
        : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
    }`;

  return (
    <div class="space-y-5">
      <section aria-label="Yemek yeri arama" class="space-y-2">
        <div class="flex flex-col gap-2 lg:flex-row">
          <div class="relative flex-1" role="search">
            <label for="yemek-ara" class="sr-only">
              Yemek ya da yer adı ara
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
              id="yemek-ara"
              type="search"
              value={query}
              onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value.slice(0, 80))}
              placeholder="Ne yemek istersin?"
              class="h-12 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] pr-3.5 pl-10 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-ink)] focus:outline-none"
            />
          </div>
          <div class="flex gap-2">
            <NeighborhoodMultiSelect
              id="yemek-semt"
              neighborhoods={neighborhoods}
              value={neighborhood}
              onChange={(value) => {
                clearLocation();
                setNeighborhood(value);
              }}
              counts={neighborhoodCounts}
              class="min-w-0 flex-1 lg:w-56 lg:flex-none"
            />
            <button
              type="button"
              onClick={findNearby}
              disabled={gpsLoading}
              class="inline-flex h-12 shrink-0 items-center rounded-xl bg-[var(--color-accent)] px-4 text-sm font-semibold text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)]"
            >
              {gpsLoading ? 'Konum alınıyor…' : 'Yakınımdakiler'}
            </button>
          </div>
        </div>
        {gpsError && (
          <p role="alert" class="text-sm text-[var(--color-accent-ink)]">
            {gpsError}
          </p>
        )}
      </section>

      <section aria-label="Yemek filtreleri" class="space-y-3">
        <FilterRail label="Yemek türü">
          <FilterChip active={cuisines.length === 0} onClick={() => setCuisines([])}>
            Hepsi
          </FilterChip>
          {CUISINES.filter((c) => cuisineCounts.has(c.id) || cuisines.includes(c.id)).map((c) => (
            <FilterChip
              key={c.id}
              active={cuisines.includes(c.id)}
              count={cuisineCounts.get(c.id) ?? 0}
              onClick={() => toggleCuisine(c.id)}
            >
              {c.label}
            </FilterChip>
          ))}
        </FilterRail>

        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <FilterRail label="Hızlı seçimler">
            <FilterChip active={openNow} onClick={() => setOpenNow((v) => !v)}>
              Şimdi açık
            </FilterChip>
            <FilterChip active={cheap} onClick={() => setCheap((v) => !v)}>
              Ekonomik
            </FilterChip>
            <FilterChip active={michelin} onClick={() => setMichelin((v) => !v)}>
              Michelin Rehberi
            </FilterChip>
          </FilterRail>

          <div class="flex items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Hangi yerler"
              class="inline-flex h-11 rounded-full border border-[var(--color-border)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={!showAll}
                onClick={() => setShowAll(false)}
                class={segment(!showAll)}
              >
                Seçmeler
              </button>
              <button
                type="button"
                aria-pressed={showAll}
                onClick={() => setShowAll(true)}
                class={segment(showAll)}
              >
                Tüm yerler
              </button>
            </div>
            <div
              role="group"
              aria-label="Görünüm seçimi"
              class="inline-flex h-11 rounded-full border border-[var(--color-border)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={view === 'liste'}
                onClick={() => setView('liste')}
                class={segment(view === 'liste')}
              >
                Liste
              </button>
              <button
                type="button"
                aria-pressed={view === 'harita'}
                onClick={() => setView('harita')}
                class={segment(view === 'harita')}
              >
                Harita
              </button>
            </div>
          </div>
        </div>
      </section>

      {view === 'harita' &&
        (MapComponent ? (
          <MapComponent
            results={results}
            refLocation={refLocation}
            maxDistanceKm={null}
            favorites={favorites}
            onToggleFavorite={(slug) => setFavorites(toggleFavorite(slug))}
            base={base}
            picker={picker}
          />
        ) : (
          <p class="rounded-2xl border border-[var(--color-border)] p-10 text-center text-sm text-[var(--color-muted)]">
            {mapFailed ? 'Harita yüklenemedi. Liste görünümünü kullan.' : 'Harita yükleniyor…'}
          </p>
        ))}

      <div ref={topRef} class="scroll-mt-24 space-y-4">
        <ResultBar
          count={listed.length}
          noun={visibleArea ? 'yer haritada görünen alanda' : 'yemek yeri'}
          note={note}
          hasFilter={hasFilter}
          onReset={resetAll}
        />

        {listed.length > 0 && (
          <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((result) => (
              <PlaceListCard
                key={result.place.slug}
                result={result}
                isFavorite={favorites.includes(result.place.slug)}
                onToggleFavorite={(slug) => setFavorites(toggleFavorite(slug))}
                base={base}
                city={city}
                kindLabel={result.place.subcategories[0] ?? 'Yemek'}
              />
            ))}
          </ul>
        )}

        {listed.length < FEW_RESULTS && catalogStatus !== 'loading' && (
          <div class="py-6 text-center">
            {listed.length === 0 && (
              <h2 class="text-lg font-semibold text-[var(--color-ink)]">Burada yer bulunamadı</h2>
            )}
            <p class="mt-1 text-sm text-[var(--color-muted)]">
              {showAll
                ? 'Filtreleri azalt ya da haritada alanı genişlet.'
                : 'Seçmeler bu kadar. Kayıtlı bütün yemek yerlerine de bakabilirsin.'}
            </p>
            {!showAll && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                class="mt-4 inline-flex h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
              >
                Tüm yemek yerlerini göster
              </button>
            )}
          </div>
        )}

        <Pagination page={page} pages={pages} onChange={goToPage} label="Yemek yeri sayfaları" />
      </div>
    </div>
  );
}
