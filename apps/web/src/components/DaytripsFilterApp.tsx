import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { DaytripItem, DaytripSeason } from '../lib/data';
import { SEASON_LABELS } from '../lib/labels';
import { buildDirectionsLinks } from '../lib/geo';
import { LIST_PAGE_SIZE, usePagination } from '../lib/use-pagination';
import { daytripToMapItem } from '../lib/map-items';
import { matchesQuery } from '../lib/search';
import { isSafeHttpsUrl } from '../lib/site';
import { FilterChip, FilterPanel, FilterRail, FilterSelect, ResultBar } from './FilterControls';
import LazyMap from './LazyMap';
import Pagination from './Pagination';
import SearchField from './SearchField';
import ViewToggle, { readViewParam, type ListView } from './ViewToggle';
import {
  CAMP_DOG_LABELS,
  CAMP_FEE_LABELS,
  CAMP_RESERVATION_LABELS,
  CAMP_TYPE_LABELS,
  DEFAULT_DAYTRIP_FILTER,
  buildDaytripQuery,
  countCampTypes,
  filterDaytrips,
  formatAmenities,
  parseDaytripQuery,
  type DaytripDistanceBucket,
  type DaytripFilterState,
} from '../lib/daytrips';

export interface DaytripsFilterAppProps {
  daytrips: readonly DaytripItem[];
  base: string;
  city?: string;
  linkedRouteByTripSlug?: Record<string, string>;
}

type DaytripSort = 'distance' | 'drive';

const VALID_SEASONS = new Set<string>(Object.keys(SEASON_LABELS));

const DEFAULT_ANKARA_ROUTE_LINKS: Record<string, string> = {
  'kizilcahamam-soguksu': 'kizilcahamam-doga-termal-rotasi',
  beypazari: 'beypazari-gunubirlik-rotasi',
  'golbasi-eymir-mogan': 'golbasi-mogan-eymir-rotasi',
};

function officialLinkLabel(url: string): string {
  return new URL(url).hostname.endsWith('wikipedia.org') ? 'Bilgi ↗' : 'Resmî sayfa ↗';
}

function decodeHash(hash: string): string {
  const slug = hash.slice(1);
  return /^[a-z0-9-]{1,120}$/.test(slug) ? slug : '';
}

export default function DaytripsFilterApp({
  daytrips,
  base,
  city = 'ankara',
  linkedRouteByTripSlug = city === 'ankara' ? DEFAULT_ANKARA_ROUTE_LINKS : {},
}: DaytripsFilterAppProps) {
  const [filter, setFilter] = useState<DaytripFilterState>(DEFAULT_DAYTRIP_FILTER);
  const [sortBy, setSortBy] = useState<DaytripSort>('distance');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ListView>('liste');
  const [hydrated, setHydrated] = useState(false);

  const update = (patch: Partial<DaytripFilterState>) => setFilter((f) => ({ ...f, ...patch }));

  // Başka sayfadan gelen #yer-adi bağlantısı; kart ilk sayfada olmayabilir.
  const hashSlug = useRef('');
  useEffect(() => {
    hashSlug.current = decodeHash(window.location.hash);
    const { state, sortBy: s } = parseDaytripQuery(
      new URLSearchParams(window.location.search),
      VALID_SEASONS,
    );
    setFilter(state);
    setSortBy(s);
    setQuery(
      (new URLSearchParams(window.location.search).get('q') ?? '')
        .replace(/[<>]/g, '')
        .slice(0, 80),
    );
    setView(readViewParam(new URLSearchParams(window.location.search)));
    setHydrated(true);
  }, []);

  const campTrips = useMemo(() => daytrips.filter((t) => t.camp), [daytrips]);
  const campTypeCounts = useMemo(() => countCampTypes(campTrips), [campTrips]);
  const freeCampCount = useMemo(
    () => campTrips.filter((t) => t.camp?.fee === 'ucretsiz').length,
    [campTrips],
  );
  const filtered = useMemo(
    () =>
      filterDaytrips(daytrips, filter, sortBy).filter((t) =>
        matchesQuery(query, [
          t.name,
          t.region,
          t.summary,
          ...t.whatToDo,
          ...t.whatToEat,
          ...(t.tags ?? []),
        ]),
      ),
    [daytrips, filter, sortBy, query],
  );

  const { page, rawPage, pages, visible, topRef, goToPage, setPage } = usePagination(
    filtered,
    JSON.stringify([filter, sortBy, query]),
    hydrated,
  );

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams(buildDaytripQuery(filter, sortBy));
    if (query.trim()) params.set('q', query.trim());
    if (view === 'harita') params.set('gorunum', 'harita');
    if (rawPage > 1) params.set('s', String(rawPage));
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [filter, sortBy, query, view, rawPage, hydrated]);

  const mapItems = useMemo(() => filtered.map(daytripToMapItem), [filtered]);

  useEffect(() => {
    if (!hydrated || !hashSlug.current) return;
    const index = filtered.findIndex((t) => t.slug === hashSlug.current);
    if (index < 0) {
      hashSlug.current = '';
      return;
    }
    const target = Math.floor(index / LIST_PAGE_SIZE) + 1;
    if (page !== target) {
      setPage(target);
      return;
    }
    document.getElementById(hashSlug.current)?.scrollIntoView({ block: 'start' });
    hashSlug.current = '';
  }, [hydrated, filtered, page]);

  function resetFilters() {
    setFilter(DEFAULT_DAYTRIP_FILTER);
    setSortBy('distance');
    setQuery('');
  }

  const hasFilter =
    filter.season !== 'tumu' ||
    filter.distance !== 'tumu' ||
    filter.mode !== 'tumu' ||
    query.trim().length > 0;
  const isCamp = filter.mode === 'kamp';

  return (
    <div class="space-y-6">
      <section aria-label="Günübirlik filtreleri" class="space-y-3">
        <SearchField
          id="gunubirlik-ara"
          label="Günübirlik yerlerde ara"
          value={query}
          onInput={setQuery}
          placeholder="Göl, kamp, termal ya da ilçe ara"
        />
        <FilterPanel
          activeCount={[filter.season !== 'tumu', sortBy !== 'distance'].filter(Boolean).length}
          primary={
            <FilterSelect
              id="gunubirlik-mesafe"
              class="sm:w-48"
              label="Mesafe"
              value={filter.distance}
              onChange={(v) => update({ distance: v as DaytripDistanceBucket })}
              options={[
                { value: 'tumu', label: 'Hepsi' },
                { value: '60', label: 'En fazla 60 km' },
                { value: '100', label: 'En fazla 100 km' },
                { value: '101', label: '100 km’den uzak' },
              ]}
            />
          }
        >
          <FilterSelect
            id="gunubirlik-mevsim"
            class="sm:w-48"
            label="Mevsim"
            value={filter.season}
            onChange={(v) => update({ season: v as 'tumu' | DaytripSeason })}
            options={[
              { value: 'tumu', label: 'Hepsi' },
              ...(Object.keys(SEASON_LABELS) as DaytripSeason[]).map((key) => ({
                value: key,
                label: `${SEASON_LABELS[key]} (${daytrips.filter((t) => t.bestSeasons.includes(key)).length})`,
              })),
            ]}
          />
          <FilterSelect
            id="gunubirlik-sirala"
            label="Sırala"
            value={sortBy}
            defaultValue="distance"
            onChange={(v) => setSortBy(v as DaytripSort)}
            options={[
              { value: 'distance', label: 'En yakın' },
              { value: 'drive', label: 'En kısa yol' },
            ]}
            class="sm:w-48"
          />
        </FilterPanel>
        <FilterRail label="Tür">
          <FilterChip
            active={!isCamp}
            onClick={() => update({ mode: 'tumu', campType: 'tumu', freeOnly: false })}
          >
            Tüm kaçamaklar
          </FilterChip>
          <FilterChip
            active={isCamp}
            count={campTrips.length}
            onClick={() =>
              isCamp
                ? update({ mode: 'tumu', campType: 'tumu', freeOnly: false })
                : update({ mode: 'kamp' })
            }
          >
            Kamp
          </FilterChip>
        </FilterRail>
        {isCamp && (
          <FilterRail label="Kamp türü">
            <FilterChip
              active={filter.freeOnly}
              count={freeCampCount}
              onClick={() => update({ freeOnly: !filter.freeOnly })}
            >
              Ücretsiz
            </FilterChip>
            {campTypeCounts.map(([type, count]) => (
              <FilterChip
                key={type}
                active={filter.campType === type}
                count={count}
                onClick={() => update({ campType: filter.campType === type ? 'tumu' : type })}
              >
                {CAMP_TYPE_LABELS[type]}
              </FilterChip>
            ))}
          </FilterRail>
        )}
        <ResultBar
          count={filtered.length}
          noun={isCamp ? 'kamp yeri' : 'kaçamak'}
          hasFilter={hasFilter}
          onReset={resetFilters}
        >
          <ViewToggle view={view} onChange={setView} />
        </ResultBar>

        {isCamp && (
          <p class="text-xs leading-relaxed text-[var(--color-muted)]">
            Olanak ve ücret bilgileri açık kaynaklardan derlendi, “?” bilinmiyor demek. Orman
            yangını döneminde valilikler orman girişini ve ateş yakmayı yasaklayabilir; yola
            çıkmadan güncel duyuruyu kontrol et.
          </p>
        )}
      </section>

      {filtered.length === 0 ? (
        <div class="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
          <p class="text-sm font-semibold text-[var(--color-ink)]">
            Seçtiğin filtrelere uygun {isCamp ? 'kamp yeri' : 'kaçamak'} bulunamadı.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            class="mt-3 inline-flex min-h-10 items-center rounded-xl bg-[var(--color-accent)] px-4 text-sm font-semibold text-[var(--color-on-accent)]"
          >
            Tüm Kaçamakları Göster
          </button>
        </div>
      ) : view === 'harita' ? (
        <LazyMap items={mapItems} />
      ) : (
        <div ref={topRef} class="scroll-mt-24 space-y-8">
          <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
            {visible.map((trip) => {
              const dirs = buildDirectionsLinks(trip.geo, trip.name);
              const camp = trip.camp;
              return (
                <article
                  key={trip.slug}
                  id={trip.slug}
                  class="flex h-full scroll-mt-24 flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
                >
                  <p class="text-sm text-[var(--color-muted)]">
                    {trip.region}, {trip.distanceKm} km, yaklaşık {trip.driveMin} dk
                  </p>
                  <h2 class="mt-0.5 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                    {trip.name}
                  </h2>
                  <p class="mt-1 line-clamp-3 text-sm leading-relaxed text-[var(--color-muted)]">
                    {trip.summary}
                  </p>

                  <dl class="mt-3 space-y-1.5 text-sm">
                    <div class="flex gap-2">
                      <dt class="w-20 shrink-0 text-[var(--color-muted)]">Ne yenir</dt>
                      <dd class="text-[var(--color-ink)]">
                        {trip.whatToEat.slice(0, 3).join(', ')}
                      </dd>
                    </div>
                    <div class="flex gap-2">
                      <dt class="w-20 shrink-0 text-[var(--color-muted)]">Ne yapılır</dt>
                      <dd class="text-[var(--color-ink)]">
                        {trip.whatToDo.slice(0, 3).join(', ')}
                      </dd>
                    </div>
                    <div class="flex gap-2">
                      <dt class="w-20 shrink-0 text-[var(--color-muted)]">Mevsim</dt>
                      <dd class="text-[var(--color-ink)]">
                        {trip.bestSeasons.map((x) => SEASON_LABELS[x] ?? x).join(', ')}
                        {trip.tags?.includes('gizli-cevher') && (
                          <span class="ml-2 rounded-md bg-[var(--color-gem-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-gem-ink)]">
                            Gizli cevher
                          </span>
                        )}
                      </dd>
                    </div>
                    {camp && (
                      <div class="flex gap-2">
                        <dt class="w-20 shrink-0 text-[var(--color-muted)]">Kamp</dt>
                        <dd class="space-y-1 text-[var(--color-ink)]">
                          <p class="flex flex-wrap gap-1.5">
                            {camp.types.map((t) => (
                              <span
                                key={t}
                                class="rounded-md border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-2 py-0.5 text-xs font-medium"
                              >
                                {CAMP_TYPE_LABELS[t]}
                              </span>
                            ))}
                            <span class="rounded-md border border-[var(--color-border)] px-2 py-0.5 text-xs font-medium">
                              {CAMP_FEE_LABELS[camp.fee]}
                            </span>
                          </p>
                          <p class="text-xs text-[var(--color-muted)]">
                            {formatAmenities(camp.amenities)}
                          </p>
                          <p class="text-xs text-[var(--color-muted)]">
                            {CAMP_RESERVATION_LABELS[camp.reservation]} ·{' '}
                            {CAMP_DOG_LABELS[camp.dogs]}
                            {camp.operator ? ` · ${camp.operator}` : ''}
                          </p>
                          {camp.notes?.[0] && (
                            <p class="text-xs text-[var(--color-muted)]">{camp.notes[0]}</p>
                          )}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <div class="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 pt-4 text-sm">
                    <a
                      href={dirs.google}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex h-10 items-center rounded-xl bg-[var(--color-accent)] px-3.5 font-medium text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)]"
                    >
                      Yol tarifi ↗
                    </a>
                    {linkedRouteByTripSlug[trip.slug] && (
                      <a
                        href={`${base}/${city}/rota/${linkedRouteByTripSlug[trip.slug]}/`}
                        class="font-medium text-[var(--color-accent-ink)] hover:underline"
                      >
                        Hazır rota
                      </a>
                    )}
                    {isSafeHttpsUrl(trip.links.transitUrl) && (
                      <a
                        href={trip.links.transitUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="font-medium text-[var(--color-accent-ink)] hover:underline"
                      >
                        Toplu taşıma ↗
                      </a>
                    )}
                    {isSafeHttpsUrl(trip.links.trailUrl) && (
                      <a
                        href={trip.links.trailUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="font-medium text-[var(--color-accent-ink)] hover:underline"
                      >
                        Yürüyüş parkuru ↗
                      </a>
                    )}
                    {isSafeHttpsUrl(trip.links.officialUrl) && (
                      <a
                        href={trip.links.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="font-medium text-[var(--color-accent-ink)] hover:underline"
                      >
                        {officialLinkLabel(trip.links.officialUrl)}
                      </a>
                    )}
                    {isSafeHttpsUrl(trip.links.googleMaps) && (
                      <a
                        href={trip.links.googleMaps}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                      >
                        Google’da Gör ↗
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} pages={pages} onChange={goToPage} label="Günübirlik sayfaları" />
        </div>
      )}
    </div>
  );
}
