import { useEffect, useMemo, useState } from 'preact/hooks';
import NeighborhoodMultiSelect from './NeighborhoodMultiSelect';
import { FilterChip, FilterRail, ResultBar } from './FilterControls';
import LazyMap from './LazyMap';
import Pagination from './Pagination';
import SearchField from './SearchField';
import ViewToggle, { readViewParam, type ListView } from './ViewToggle';
import type { ExplorePlace, NeighborhoodItem } from '../lib/data';
import { usePagination } from '../lib/use-pagination';
import {
  loadCatalogShard,
  placeDetailHref,
  selectShards,
  type CatalogManifest,
} from '../lib/place-catalog';
import { BADGE_LABELS, CATEGORY_LABELS, formatPriceLevel } from '../lib/labels';
import { placeToMapItem } from '../lib/map-items';
import { formatFixMenuFrom } from '../lib/offers';
import { searchableForPlace } from '../lib/places-filter';
import { parseNaturalQuery, scoreSearchMatch } from '../lib/search';
import { matchesNeighborhood, parseNeighborhoodParam } from '../lib/semt';

export interface FilterGroupOption {
  key: string;
  label: string;
  count: number;
  keywords?: readonly string[];
}

export interface PlaceGridFilterAppProps {
  places: readonly ExplorePlace[];
  base: string;
  city?: string;
  filterBy: 'category' | 'subcategoryGroup';
  options: readonly FilterGroupOption[];
  showQuickToggles?: boolean;
  showRainyToggle?: boolean;
  /** Arama kutusunun ipucu metni. */
  searchPlaceholder?: string;
  /** Verilirse bu kategorilerin OSM katalog shard'ları istemcide tembel yüklenir. */
  catalogManifest?: CatalogManifest;
  catalogCategories?: readonly string[];
  neighborhoods?: readonly NeighborhoodItem[];
  /** Sonuç satırındaki ad. */
  noun?: string;
  /** Verilen sıra korunur (ör. fiyata göre); yoksa skora göre sıralanır. */
  keepOrder?: boolean;
  /** Öteki sayfaların kartları da gizli basılır; arama motoru tüm bağlantıları görür. */
  renderAll?: boolean;
}

const BADGE_VARIANT_CLASS: Record<string, string> = {
  accent: 'bg-[var(--color-accent-soft)] text-[var(--color-accent-ink)]',
  gem: 'bg-[var(--color-gem-soft)] text-[var(--color-gem-ink)]',
  new: 'bg-[var(--color-new-soft)] text-[var(--color-new-ink)]',
  free: 'bg-[var(--color-free-soft)] text-[var(--color-free-ink)]',
  neutral: 'bg-[var(--color-surface-alt)] text-[var(--color-muted)]',
};

function matchesSubcategoryGroup(
  place: ExplorePlace,
  groupKey: string,
  options: readonly FilterGroupOption[],
): boolean {
  const joined = `${place.subcategories.join(' ')} ${place.category}`.toLocaleLowerCase('tr-TR');
  const opt = options.find((o) => o.key === groupKey);
  if (opt?.keywords && opt.keywords.length > 0) {
    return opt.keywords.some((kw) => joined.includes(kw.toLocaleLowerCase('tr-TR')));
  }
  if (groupKey === 'muze') return joined.includes('müze') || joined.includes('arkeoloji');
  if (groupKey === 'tarih') {
    return (
      joined.includes('tarihi') ||
      joined.includes('anıt') ||
      joined.includes('antik') ||
      joined.includes('unesco')
    );
  }
  if (groupKey === 'park') return joined.includes('park') || joined.includes('manzara');
  if (groupKey === 'kultur') {
    return (
      place.category === 'etkinlik' ||
      place.category === 'sinema' ||
      joined.includes('antika') ||
      joined.includes('sanat')
    );
  }
  return true;
}

export default function PlaceGridFilterApp({
  places: featuredPlaces,
  base,
  city = 'ankara',
  filterBy,
  options,
  showQuickToggles = true,
  showRainyToggle = false,
  catalogManifest,
  catalogCategories,
  neighborhoods = [],
  searchPlaceholder = 'Ad, tür ya da semt ara',
  noun = 'kayıt',
  keepOrder = false,
  renderAll = false,
}: PlaceGridFilterAppProps) {
  const [catalogPlaces, setCatalogPlaces] = useState<ExplorePlace[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  useEffect(() => {
    if (!catalogManifest || !catalogCategories || catalogCategories.length === 0) return;
    const shards = selectShards(catalogManifest, { categories: catalogCategories });
    if (shards.length === 0) return;
    const nbMap = new Map(neighborhoods.map((n) => [n.slug, n]));
    let cancelled = false;
    setCatalogStatus('loading');
    Promise.all(shards.map((s) => loadCatalogShard(base, city, s, catalogManifest.version, nbMap)))
      .then((lists) => {
        if (cancelled) return;
        setCatalogPlaces(lists.flat());
        setCatalogStatus('idle');
      })
      .catch(() => {
        if (!cancelled) setCatalogStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [catalogManifest, catalogCategories, neighborhoods, base, city]);

  const places = useMemo(() => {
    if (catalogPlaces.length === 0) return featuredPlaces;
    const seen = new Set(featuredPlaces.map((p) => p.slug));
    return [...featuredPlaces, ...catalogPlaces.filter((p) => !seen.has(p.slug))];
  }, [featuredPlaces, catalogPlaces]);

  // Seçenek sayıları katalog yüklendikçe istemcide yeniden hesaplanır.
  const liveOptions = useMemo(
    () =>
      options
        .map((o) => ({
          ...o,
          count:
            filterBy === 'category'
              ? places.filter((p) => p.category === o.key).length
              : places.filter((p) => matchesSubcategoryGroup(p, o.key, options)).length,
        }))
        .filter((o) => o.count > 0),
    [options, places, filterBy],
  );
  const validOptionKeys = useMemo(() => new Set(options.map((o) => o.key)), [options]);
  const [selected, setSelected] = useState('tumu');
  const [freeOnly, setFreeOnly] = useState(false);
  const [guestOnly, setGuestOnly] = useState(false);
  const [rainyOnly, setRainyOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [neighborhood, setNeighborhood] = useState('tumu');
  const [view, setView] = useState<ListView>('liste');
  const [hydrated, setHydrated] = useState(false);
  const neighborhoodCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of places) map.set(p.neighborhood, (map.get(p.neighborhood) ?? 0) + 1);
    return map;
  }, [places]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramName = filterBy === 'category' ? 'kategori' : 'tur';
    const raw = params.get(paramName) ?? '';
    if (validOptionKeys.has(raw)) setSelected(raw);
    if (params.get('ucretsiz') === '1') setFreeOnly(true);
    if (params.get('misafir') === '1') setGuestOnly(true);
    if (params.get('yagmurlu') === '1') setRainyOnly(true);
    setQuery((params.get('q') ?? '').replace(/[<>]/g, '').slice(0, 80));
    setNeighborhood(
      parseNeighborhoodParam(params.get('semt') ?? '', new Set(neighborhoods.map((n) => n.slug))),
    );
    setView(readViewParam(params));
    setHydrated(true);
  }, [filterBy, validOptionKeys, neighborhoods]);

  const filtered = useMemo(() => {
    const { tokens } = parseNaturalQuery(query);
    const searchScore = new Map<ExplorePlace, number>();
    return [...places]
      .filter((place) => {
        if (!matchesNeighborhood(neighborhood, place.neighborhood)) return false;
        if (tokens.length > 0) {
          const s = scoreSearchMatch(searchableForPlace(place), tokens);
          if (s === 0) return false;
          searchScore.set(place, s);
        }
        if (selected !== 'tumu') {
          if (filterBy === 'category' && place.category !== selected) return false;
          if (
            filterBy === 'subcategoryGroup' &&
            !matchesSubcategoryGroup(place, selected, options)
          ) {
            return false;
          }
        }
        if (freeOnly && !place.badges.includes('ucretsiz')) return false;
        if (guestOnly && !place.tags.includes('misafir-icin')) return false;
        if (rainyOnly && !place.tags.includes('yagmurlu-gun')) return false;
        return true;
      })
      .sort(
        (a, b) =>
          (searchScore.get(b) ?? 0) - (searchScore.get(a) ?? 0) ||
          (keepOrder ? 0 : b.score - a.score),
      );
  }, [
    places,
    selected,
    freeOnly,
    guestOnly,
    rainyOnly,
    query,
    neighborhood,
    filterBy,
    options,
    keepOrder,
  ]);

  const { page, rawPage, pages, visible, topRef, goToPage } = usePagination(
    filtered,
    JSON.stringify([selected, freeOnly, guestOnly, rainyOnly, query, neighborhood]),
    hydrated,
  );

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    const paramName = filterBy === 'category' ? 'kategori' : 'tur';
    if (selected !== 'tumu') params.set(paramName, selected);
    if (freeOnly) params.set('ucretsiz', '1');
    if (guestOnly) params.set('misafir', '1');
    if (rainyOnly) params.set('yagmurlu', '1');
    if (query.trim()) params.set('q', query.trim());
    if (neighborhood !== 'tumu') params.set('semt', neighborhood);
    if (view === 'harita') params.set('gorunum', 'harita');
    if (rawPage > 1) params.set('s', String(rawPage));
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [
    selected,
    freeOnly,
    guestOnly,
    rainyOnly,
    query,
    neighborhood,
    filterBy,
    view,
    rawPage,
    hydrated,
  ]);

  const mapItems = useMemo(
    () => (view === 'harita' ? filtered.map((p) => placeToMapItem(p, base, city)) : []),
    [view, filtered, base, city],
  );

  function resetFilters() {
    setSelected('tumu');
    setFreeOnly(false);
    setGuestOnly(false);
    setRainyOnly(false);
    setQuery('');
    setNeighborhood('tumu');
  }

  const hasFilter =
    selected !== 'tumu' ||
    freeOnly ||
    guestOnly ||
    rainyOnly ||
    query.trim().length > 0 ||
    neighborhood !== 'tumu';

  return (
    <div class="space-y-6">
      <section aria-label="Liste filtreleri" class="space-y-3">
        <div class="flex flex-col gap-2 sm:flex-row">
          <SearchField
            id="liste-ara"
            label="Bu listede ara"
            value={query}
            onInput={setQuery}
            placeholder={searchPlaceholder}
            class="flex-1"
          />
          {neighborhoods.length > 0 && (
            <NeighborhoodMultiSelect
              id="liste-semt"
              neighborhoods={neighborhoods}
              value={neighborhood}
              onChange={setNeighborhood}
              counts={neighborhoodCounts}
              class="sm:w-56"
            />
          )}
        </div>
        {liveOptions.length > 0 && (
          <FilterRail label="Tür">
            <FilterChip
              active={selected === 'tumu'}
              onClick={() => setSelected('tumu')}
              count={places.length}
            >
              Tümü
            </FilterChip>
            {liveOptions.map((opt) => (
              <FilterChip
                key={opt.key}
                active={selected === opt.key}
                onClick={() => setSelected(selected === opt.key ? 'tumu' : opt.key)}
                count={opt.count}
              >
                {opt.label}
              </FilterChip>
            ))}
          </FilterRail>
        )}
        {showQuickToggles && (
          <FilterRail label="Özellik">
            <FilterChip active={freeOnly} onClick={() => setFreeOnly((v) => !v)}>
              Ücretsiz
            </FilterChip>
            <FilterChip active={guestOnly} onClick={() => setGuestOnly((v) => !v)}>
              Misafir İçin
            </FilterChip>
            {showRainyToggle && (
              <FilterChip active={rainyOnly} onClick={() => setRainyOnly((v) => !v)}>
                Yağmurlu Gün (Kapalı Alan)
              </FilterChip>
            )}
          </FilterRail>
        )}
        <ResultBar
          count={filtered.length}
          noun={noun}
          hasFilter={hasFilter}
          onReset={resetFilters}
          note={
            catalogStatus === 'loading'
              ? ' · tüm Ankara yükleniyor…'
              : catalogStatus === 'error'
                ? ' · geniş katalog yüklenemedi'
                : ''
          }
        >
          <ViewToggle view={view} onChange={setView} />
        </ResultBar>
      </section>

      {filtered.length === 0 ? (
        <div class="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
          <p class="text-sm font-semibold text-[var(--color-ink)]">
            Bu filtre kombinasyonu için kayıt bulunamadı.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            class="mt-3 inline-flex min-h-10 items-center rounded-xl bg-[var(--color-accent)] px-4 text-sm font-semibold text-[var(--color-on-accent)]"
          >
            Filtreleri Sıfırla
          </button>
        </div>
      ) : view === 'harita' ? (
        <LazyMap items={mapItems} />
      ) : (
        <div ref={topRef} class="scroll-mt-24 space-y-8">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(renderAll ? filtered : visible).map((place) => {
              const detailUrl = placeDetailHref(base, city, place);
              const categoryLabel = CATEGORY_LABELS[place.category] ?? place.category;

              return (
                <article
                  key={place.slug}
                  hidden={renderAll && !visible.includes(place)}
                  class="relative flex h-full flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 transition-colors hover:border-[var(--color-ink)]"
                >
                  <p class="truncate text-sm text-[var(--color-muted)]">
                    {categoryLabel}, {place.neighborhoodLabel}
                  </p>
                  <h2 class="mt-1 line-clamp-2 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                    <a href={detailUrl} class="after:absolute after:inset-0 after:rounded-2xl">
                      {place.name}
                    </a>
                  </h2>
                  <p class="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--color-muted)]">
                    {place.why ?? place.summary}
                  </p>
                  {place.dishes && (
                    <p class="mt-auto truncate pt-3 text-sm text-[var(--color-ink)]">
                      <span class="sr-only">Öne çıkan: </span>
                      {place.dishes.join(', ')}
                    </p>
                  )}
                  <div
                    class={`flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm ${
                      place.dishes ? 'pt-2' : 'mt-auto pt-4'
                    }`}
                  >
                    <span class="font-medium text-[var(--color-ink)]">
                      {place.fixMenuFrom === undefined
                        ? formatPriceLevel(place.priceLevel)
                        : formatFixMenuFrom(place.fixMenuFrom)}
                    </span>
                    {place.fixMenuFrom === undefined && place.subcategories[0] && (
                      <span class="text-[var(--color-muted)]">{place.subcategories[0]}</span>
                    )}
                    {place.badges.slice(0, 1).map((b) => {
                      const info = BADGE_LABELS[b];
                      if (!info) return null;
                      return (
                        <span
                          key={b}
                          class={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${BADGE_VARIANT_CLASS[info.variant] ?? BADGE_VARIANT_CLASS.neutral}`}
                        >
                          {info.label}
                        </span>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} pages={pages} onChange={goToPage} />
        </div>
      )}
    </div>
  );
}
