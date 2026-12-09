import { useEffect, useMemo, useState } from 'preact/hooks';
import type { DaytripItem, DaytripSeason } from '../lib/data';
import { SEASON_LABELS } from '../lib/labels';
import { buildDirectionsLinks } from '../lib/geo';
import { matchesQuery } from '../lib/search';
import { isSafeHttpsUrl } from '../lib/site';
import SearchField from './SearchField';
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

const CHIP_BASE =
  'inline-flex min-h-10 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium transition-colors';
const CHIP_ON = 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]';
const CHIP_OFF =
  'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]';

function officialLinkLabel(url: string): string {
  return new URL(url).hostname.endsWith('wikipedia.org') ? 'Bilgi ↗' : 'Resmî sayfa ↗';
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
  const [hydrated, setHydrated] = useState(false);

  const update = (patch: Partial<DaytripFilterState>) => setFilter((f) => ({ ...f, ...patch }));

  useEffect(() => {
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
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams(buildDaytripQuery(filter, sortBy));
    if (query.trim()) params.set('q', query.trim());
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [filter, sortBy, query, hydrated]);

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
          placeholder="Yer, ilçe ya da etkinlik ara (göl, kamp, termal…)"
        />
        <div class="rail -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0">
          <span class="mr-1 text-sm font-medium text-[var(--color-muted)]">Tür:</span>
          <button
            type="button"
            aria-pressed={!isCamp}
            onClick={() => update({ mode: 'tumu', campType: 'tumu', freeOnly: false })}
            class={`${CHIP_BASE} ${!isCamp ? CHIP_ON : CHIP_OFF}`}
          >
            Tüm kaçamaklar
          </button>
          <button
            type="button"
            aria-pressed={isCamp}
            onClick={() =>
              isCamp
                ? update({ mode: 'tumu', campType: 'tumu', freeOnly: false })
                : update({ mode: 'kamp' })
            }
            class={`${CHIP_BASE} ${isCamp ? CHIP_ON : CHIP_OFF}`}
          >
            Kamp ({campTrips.length})
          </button>
        </div>

        {isCamp && (
          <div class="rail -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0">
            <span class="mr-1 text-sm font-medium text-[var(--color-muted)]">Kamp türü:</span>
            <button
              type="button"
              aria-pressed={filter.campType === 'tumu'}
              onClick={() => update({ campType: 'tumu' })}
              class={`${CHIP_BASE} ${filter.campType === 'tumu' ? CHIP_ON : CHIP_OFF}`}
            >
              Hepsi
            </button>
            {campTypeCounts.map(([type, count]) => {
              const active = filter.campType === type;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ campType: active ? 'tumu' : type })}
                  class={`${CHIP_BASE} ${active ? CHIP_ON : CHIP_OFF}`}
                >
                  {CAMP_TYPE_LABELS[type]} ({count})
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={filter.freeOnly}
              onClick={() => update({ freeOnly: !filter.freeOnly })}
              class={`${CHIP_BASE} ${filter.freeOnly ? CHIP_ON : CHIP_OFF}`}
            >
              Ücretsiz ({freeCampCount})
            </button>
          </div>
        )}

        <div class="rail -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0">
          <span class="mr-1 text-sm font-medium text-[var(--color-muted)]">Mevsim:</span>
          <button
            type="button"
            aria-pressed={filter.season === 'tumu'}
            onClick={() => update({ season: 'tumu' })}
            class={`${CHIP_BASE} ${
              filter.season === 'tumu'
                ? CHIP_ON
                : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
            }`}
          >
            Tümü ({daytrips.length})
          </button>

          {(Object.keys(SEASON_LABELS) as DaytripSeason[]).map((key) => {
            const count = daytrips.filter((t) => t.bestSeasons.includes(key)).length;
            const active = filter.season === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => update({ season: active ? 'tumu' : key })}
                class={`${CHIP_BASE} ${active ? CHIP_ON : CHIP_OFF}`}
              >
                {SEASON_LABELS[key]} ({count})
              </button>
            );
          })}
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--color-border)] py-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="mr-1 text-sm font-medium text-[var(--color-muted)]">Mesafe:</span>
            {(
              [
                ['tumu', 'Tümü'],
                ['60', '≤ 60 km (Yakın)'],
                ['100', '≤ 100 km'],
                ['101', '100+ km (Tam Gün)'],
              ] as [DaytripDistanceBucket, string][]
            ).map(([val, label]) => {
              const active = filter.distance === val;
              return (
                <button
                  key={val}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ distance: val })}
                  class={`inline-flex min-h-10 shrink-0 items-center rounded-xl border px-3 text-sm font-medium transition-colors ${
                    active
                      ? CHIP_ON
                      : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div class="flex flex-wrap items-center gap-3 text-xs">
            <label class="flex items-center gap-2 text-[var(--color-muted)]">
              <span>Sırala:</span>
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy((e.currentTarget as HTMLSelectElement).value as DaytripSort)
                }
                class="min-h-10 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 text-sm font-medium text-[var(--color-ink)]"
              >
                <option value="distance">Mesafe (km)</option>
                <option value="drive">Sürüş süresi (dk)</option>
              </select>
            </label>

            <span role="status" aria-live="polite" class="text-[var(--color-muted)]">
              <strong class="font-semibold text-[var(--color-ink)]">{filtered.length}</strong>{' '}
              {isCamp ? 'kamp yeri' : 'kaçamak'}
            </span>

            {hasFilter && (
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
      ) : (
        <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
          {filtered.map((trip) => {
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
                    <dd class="text-[var(--color-ink)]">{trip.whatToEat.slice(0, 3).join(', ')}</dd>
                  </div>
                  <div class="flex gap-2">
                    <dt class="w-20 shrink-0 text-[var(--color-muted)]">Ne yapılır</dt>
                    <dd class="text-[var(--color-ink)]">{trip.whatToDo.slice(0, 3).join(', ')}</dd>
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
                          {CAMP_RESERVATION_LABELS[camp.reservation]} · {CAMP_DOG_LABELS[camp.dogs]}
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
      )}
    </div>
  );
}
