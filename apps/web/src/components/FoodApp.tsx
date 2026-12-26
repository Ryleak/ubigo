import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FilterChip, FilterRail, ResultBar } from './FilterControls';
import LazyMap from './LazyMap';
import NeighborhoodMultiSelect from './NeighborhoodMultiSelect';
import Pagination from './Pagination';
import PlaceListCard from './PlaceListCard';
import type { MapBounds } from './PlacesMap';
import ViewToggle, { readViewParam, type ListView } from './ViewToggle';
import {
  cuisinesOf,
  kindsFor,
  matchesCuisine,
  parseCuisineParam,
  type FoodKind,
} from '../lib/cuisines';
import type { ExplorePlace, NeighborhoodItem } from '../lib/data';
import { readFavorites, toggleFavorite } from '../lib/favorites';
import type { Geo } from '../lib/geo';
import { resultToMapItem } from '../lib/map-items';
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
  /** Derleme zamanında gömülen, elle seçilmiş yemek yerleri ve kahveciler. */
  places: readonly ExplorePlace[];
  neighborhoods: readonly NeighborhoodItem[];
  base: string;
  city?: string;
  catalogManifest: CatalogManifest;
  /** "En iyi" listelerinin bağlantıları; her sekme kendininkini gösterir. */
  rankings: readonly { slug: string; label: string; kind: FoodKind }[];
}

const KINDS: readonly { id: FoodKind; label: string }[] = [
  { id: 'yemek', label: 'Yemek' },
  { id: 'kahve', label: 'Kahve' },
];

const TEXT = {
  yemek: {
    placeholder: 'Ne yemek istersin?',
    types: 'Yemek türü',
    noun: 'yemek yeri',
    nounPlural: 'yemek yerleri',
    all: 'yemek yerlerini',
    allOf: 'yemek yerlerine',
  },
  kahve: {
    placeholder: 'Kahveci, kafe ya da çalışma yeri ara',
    types: 'Kahve türü',
    noun: 'kahveci ve kafe',
    nounPlural: 'kahveciler ve kafeler',
    all: 'kahvecileri',
    allOf: 'kahvecilere',
  },
} as const;

/** Önerilenlerde bundan az sonuç kalınca bütün yerlere geçiş önerilir. */
const FEW_RESULTS = 6;

export default function FoodApp({
  places: allPicks,
  neighborhoods,
  base,
  city = 'ankara',
  catalogManifest,
  rankings,
}: FoodAppProps) {
  const [kind, setKind] = useState<FoodKind>('yemek');
  const text = TEXT[kind];
  const picks = useMemo(() => allPicks.filter((p) => p.category === kind), [allPicks, kind]);
  const [query, setQuery] = useState('');
  const [neighborhood, setNeighborhood] = useState('tumu');
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [openNow, setOpenNow] = useState(false);
  const [cheap, setCheap] = useState(false);
  const [michelin, setMichelin] = useState(false);
  const [showAll, setShowAll] = useState(true);
  const [view, setView] = useState<ListView>('liste');

  const [gpsGeo, setGpsGeo] = useState<Geo | null>(null);
  const [mapPoint, setMapPoint] = useState<Geo | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [bounds, setBounds] = useState<MapBounds | null>(null);

  const [favorites, setFavorites] = useState<string[]>([]);
  const [showAllCuisines, setShowAllCuisines] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date('2026-12-08T12:00:00+03:00'));

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery((params.get('q') ?? '').replace(/[<>]/g, '').slice(0, 80));
    setNeighborhood(
      parseNeighborhoodParam(params.get('semt') ?? '', new Set(neighborhoods.map((n) => n.slug))),
    );
    const urlKind: FoodKind = params.get('tur') === 'kahve' ? 'kahve' : 'yemek';
    setKind(urlKind);
    setCuisines(parseCuisineParam(params.get('mutfak') ?? '', urlKind));
    setOpenNow(params.get('acik') === '1');
    setCheap(params.get('ekonomik') === '1');
    setMichelin(urlKind === 'yemek' && params.get('michelin') === '1');
    setShowAll(params.get('liste') !== 'onerilen');
    setView(readViewParam(params));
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
    category: kind,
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

  const pickSlugs = useMemo(() => new Set(picks.map((p) => p.slug)), [picks]);

  const beforeCuisine = useMemo(() => {
    const sorted = filterAndSortPlaces(
      places,
      {
        ...DEFAULT_FILTERS,
        category: kind,
        query,
        neighborhood,
        openNow,
        tags: cheap ? ['ekonomik'] : [],
        badge: michelin ? 'michelin' : '',
        sort: nearMode ? 'mesafe' : 'akilli',
      },
      refLocation,
      now,
    );
    // Arama ya da konum sırayı belirlemiyorsa önerilenler, hiç bakılmamış kayıtların önünde durur.
    if (!showAll || nearMode || query.trim() !== '') return sorted;
    return [
      ...sorted.filter((r) => pickSlugs.has(r.place.slug)),
      ...sorted.filter((r) => !pickSlugs.has(r.place.slug)),
    ];
  }, [
    showAll,
    pickSlugs,
    places,
    kind,
    query,
    neighborhood,
    openNow,
    cheap,
    michelin,
    nearMode,
    refLocation,
    now,
  ]);

  const cuisineCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of beforeCuisine) {
      for (const id of cuisinesOf(r.place)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [beforeCuisine]);

  const neighborhoodCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of places) {
      if (p.category === kind) map.set(p.neighborhood, (map.get(p.neighborhood) ?? 0) + 1);
    }
    return map;
  }, [places, kind]);

  const results = useMemo(
    () => beforeCuisine.filter((r) => matchesCuisine(r.place, cuisines)),
    [beforeCuisine, cuisines],
  );

  const mapItems = useMemo(
    () => (view === 'harita' ? results.map((r) => resultToMapItem(r, base, city)) : []),
    [view, results, base, city],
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
      kind,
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
    if (kind !== 'yemek') params.set('tur', kind);
    if (query.trim()) params.set('q', query.trim());
    if (neighborhood !== 'tumu') params.set('semt', neighborhood);
    if (cuisines.length > 0) params.set('mutfak', cuisines.join(','));
    if (openNow) params.set('acik', '1');
    if (cheap) params.set('ekonomik', '1');
    if (michelin) params.set('michelin', '1');
    if (!showAll) params.set('liste', 'onerilen');
    if (view === 'harita') params.set('gorunum', 'harita');
    if (rawPage > 1) params.set('s', String(rawPage));
    const qs = params.toString();
    window.history.replaceState(
      null,
      '',
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname,
    );
  }, [
    hydrated,
    kind,
    query,
    neighborhood,
    cuisines,
    openNow,
    cheap,
    michelin,
    showAll,
    view,
    rawPage,
  ]);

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

  // Tür çipleri sekmeye özeldir; semt, konum ve arama sekme değişince korunur.
  function switchKind(next: FoodKind) {
    if (next === kind) return;
    setKind(next);
    setCuisines([]);
    setMichelin(false);
    setShowAllCuisines(false);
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

  const availableCuisines = kindsFor(kind).filter(
    (c) => cuisineCounts.has(c.id) || cuisines.includes(c.id),
  );
  const visibleCuisines = showAllCuisines
    ? availableCuisines
    : availableCuisines.filter((c, i) => i < 5 || cuisines.includes(c.id));
  const hiddenCuisineCount = availableCuisines.length - visibleCuisines.length;

  return (
    <div class="space-y-4">
      {/* Yemek/Kahve sekmesi + arama + semt + yakınımdakiler tek blokta */}
      <section aria-label="Yemek yeri arama" class="space-y-2.5">
        <div class="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div
            role="group"
            aria-label="Yemek mi kahve mi"
            class="inline-flex h-12 w-full shrink-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 lg:w-auto"
          >
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                aria-pressed={kind === k.id}
                onClick={() => switchKind(k.id)}
                class={`${segment(kind === k.id)} flex-1 rounded-lg lg:min-w-24`}
              >
                {k.label}
              </button>
            ))}
          </div>

          <div class="relative flex-1" role="search">
            <label for="yemek-ara" class="sr-only">
              {kind === 'kahve' ? 'Kahveci ara' : 'Yemek ya da yer adı ara'}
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
              placeholder={text.placeholder}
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
              class="min-w-0 flex-1 lg:w-52 lg:flex-none"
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

      {/* En iyi listeleri: hem mobilde hem masaüstünde tek satır, kalabalık yaratmaz */}
      <nav
        aria-labelledby="en-iyiler-baslik"
        class="flex items-center gap-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <h2
          id="en-iyiler-baslik"
          class="shrink-0 text-xs font-semibold whitespace-nowrap text-[var(--color-muted)]"
        >
          Ankara’nın en iyileri:
        </h2>
        <ul class="flex shrink-0 items-center gap-x-4">
          {rankings
            .filter((l) => l.kind === kind)
            .map((l) => (
              <li key={l.slug} class="shrink-0">
                <a
                  href={`${base}/${city}/rehber/${l.slug}/`}
                  class="inline-flex min-h-10 items-center text-sm font-medium whitespace-nowrap text-[var(--color-accent-ink)] underline-offset-4 hover:underline"
                >
                  {l.label}
                </a>
              </li>
            ))}
        </ul>
      </nav>

      <section aria-label="Yemek filtreleri" class="space-y-2.5">
        <FilterRail label={text.types}>
          <FilterChip active={cuisines.length === 0} onClick={() => setCuisines([])}>
            Hepsi
          </FilterChip>
          {visibleCuisines.map((c) => (
            <FilterChip
              key={c.id}
              active={cuisines.includes(c.id)}
              count={cuisineCounts.get(c.id) ?? 0}
              onClick={() => toggleCuisine(c.id)}
            >
              {c.label}
            </FilterChip>
          ))}
          {hiddenCuisineCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllCuisines(true)}
              class="inline-flex h-10 shrink-0 items-center rounded-full border border-dashed border-[var(--color-border)] px-3.5 text-sm font-medium whitespace-nowrap text-[var(--color-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)]"
            >
              +{hiddenCuisineCount} tür daha
            </button>
          )}
        </FilterRail>

        <div class="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <FilterRail label="Hızlı seçimler">
            <FilterChip active={openNow} onClick={() => setOpenNow((v) => !v)}>
              Şimdi açık
            </FilterChip>
            <FilterChip active={cheap} onClick={() => setCheap((v) => !v)}>
              Ekonomik
            </FilterChip>
            {kind === 'yemek' && (
              <FilterChip active={michelin} onClick={() => setMichelin((v) => !v)}>
                Michelin Rehberi
              </FilterChip>
            )}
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
                Önerilenler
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
            <ViewToggle view={view} onChange={setView} />
          </div>
        </div>
        {!showAll && (
          <p class="text-sm text-[var(--color-muted)] lg:text-right">
            Elle seçtiğimiz, adı ve adresi bir kaynaktan doğrulanmış yerler.
          </p>
        )}
      </section>

      {view === 'harita' && (
        <LazyMap
          items={mapItems}
          refLocation={refLocation}
          favorites={favorites}
          onToggleFavorite={(slug) => setFavorites(toggleFavorite(slug))}
          picker={picker}
        />
      )}

      <div ref={topRef} class="scroll-mt-24 space-y-4">
        <ResultBar
          count={listed.length}
          noun={visibleArea ? 'yer haritada görünen alanda' : text.noun}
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
                kindLabel={result.place.subcategories[0] ?? (kind === 'kahve' ? 'Kahve' : 'Yemek')}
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
                : `Önerilenler bu kadar. Kayıtlı bütün ${text.allOf} de bakabilirsin.`}
            </p>
            {!showAll && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                class="mt-4 inline-flex h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
              >
                Tüm {text.all} göster
              </button>
            )}
          </div>
        )}

        <Pagination page={page} pages={pages} onChange={goToPage} label="Yemek yeri sayfaları" />
      </div>
    </div>
  );
}
