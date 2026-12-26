import { useEffect, useMemo, useState } from 'preact/hooks';
import type { NeighborhoodItem } from '../lib/data';
import {
  EVENT_TYPE_LABELS,
  NIGHT_EVENT_FILTER,
  buildBiletixAnkaraUrl,
  buildPassoAnkaraUrl,
  buildDayStrip,
  calendarDayCount,
  eventDays,
  eventTypeIds,
  filterAndSortEvents,
  formatCardSessionTimesTr,
  formatEventCountdownTr,
  formatEventDateParts,
  formatEventUntilTr,
  formatPriceRange,
  getIstanbulDateKey,
  isEventNew,
  isNightEvent,
  isEventNewlyAnnounced,
  parseEventTypeParam,
  timeWindowDateKeys,
  toggleEventType,
  type EventItem,
  type TimeWindowFilter,
} from '../lib/events';
import { formatDistance, type Geo } from '../lib/geo';
import { liveEvents, useNow } from '../lib/live';
import { eventsToMapItems } from '../lib/map-items';
import { downloadIcsFile } from '../lib/ics';
import { isSafeHttpsUrl } from '../lib/site';
import { getWeatherForEventHour, type WeatherForecastData } from '../lib/weather';
import { usePagination } from '../lib/use-pagination';
import { neighborhoodSlugs, parseNeighborhoodParam } from '../lib/semt';
import EventCalendar from './EventCalendar';
import EventPosterShare from './EventPosterShare';
import { FilterChip, FilterPanel, FilterRail, FilterSelect, ResultBar } from './FilterControls';
import LazyMap from './LazyMap';
import NeighborhoodMultiSelect from './NeighborhoodMultiSelect';
import Pagination from './Pagination';
import ViewToggle, { readViewParam, type ListView } from './ViewToggle';

export interface EventsAppProps {
  events: readonly EventItem[];
  weather: WeatherForecastData | null;
  neighborhoods: readonly NeighborhoodItem[];
  base: string;
  builtAt: string;
  /** Rehberde yalnız liste görünür; afiş ve dış arama bölümleri gizlenir. */
  compact?: boolean;
}

export default function EventsApp({
  events: allEvents,
  weather,
  neighborhoods,
  base,
  builtAt,
  compact = false,
}: EventsAppProps) {
  const now = useNow(builtAt);
  const events = useMemo(() => liveEvents(allEvents, now), [allEvents, now]);
  // Listede her gün ayrı karttır; filtrelerdeki sayılar da kartları sayar.
  const dayCards = useMemo(() => events.flatMap((ev) => eventDays(ev, 'all', now)), [events, now]);
  const [timeWindow, setTimeWindow] = useState<TimeWindowFilter>('all');
  const [eventType, setEventType] = useState('tumu');
  const [freeOnly, setFreeOnly] = useState(false);
  const [newlyAnnouncedOnly, setNewlyAnnouncedOnly] = useState(false);
  const [neighborhood, setNeighborhood] = useState('tumu');
  const neighborhoodCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of dayCards) {
      const slug = ev.venue.neighborhood;
      if (slug) map.set(slug, (map.get(slug) ?? 0) + 1);
    }
    return map;
  }, [dayCards]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'date' | 'distance' | 'price'>('date');
  const [gpsGeo, setGpsGeo] = useState<Geo | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [icsFeedback, setIcsFeedback] = useState('');
  const [view, setView] = useState<ListView>('liste');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const zaman = params.get('zaman');
    if (zaman === 'today' || zaman === 'tonight' || zaman === 'tomorrow' || zaman === 'weekend') {
      setTimeWindow(zaman);
    } else if (zaman && /^day:\d{4}-\d{2}-\d{2}$/.test(zaman)) {
      setTimeWindow(zaman as `day:${string}`);
    }
    setEventType(parseEventTypeParam(params.get('tur') ?? ''));
    if (params.get('ucretsiz') === '1') setFreeOnly(true);
    if (params.get('yeni') === '1') setNewlyAnnouncedOnly(true);
    setNeighborhood(
      parseNeighborhoodParam(params.get('semt') ?? '', new Set(neighborhoods.map((n) => n.slug))),
    );
    const q = params.get('q');
    if (q) setQuery(q.slice(0, 80));
    setView(readViewParam(params));
    setHydrated(true);
  }, [neighborhoods]);

  const userGeo = useMemo<Geo | null>(() => {
    if (gpsGeo) return gpsGeo;
    const picked = neighborhoodSlugs(neighborhood);
    if (picked.length === 1) {
      return neighborhoods.find((n) => n.slug === picked[0])?.geo ?? null;
    }
    return null;
  }, [gpsGeo, neighborhood, neighborhoods]);

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of dayCards) {
      counts.set(ev.eventType, (counts.get(ev.eventType) ?? 0) + 1);
    }
    counts.set(NIGHT_EVENT_FILTER, dayCards.filter(isNightEvent).length);
    return Object.entries({ [NIGHT_EVENT_FILTER]: 'Gece hayatı', ...EVENT_TYPE_LABELS })
      .map(([id, label]) => ({ id, label, count: counts.get(id) ?? 0 }))
      .filter((t) => t.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [dayCards]);
  const pickedTypes = eventTypeIds(eventType);

  const results = useMemo(
    () =>
      filterAndSortEvents(
        events,
        {
          timeWindow,
          eventType,
          freeOnly,
          newlyAnnouncedOnly,
          neighborhood,
          query,
          sort,
        },
        userGeo,
        now,
      ),
    [
      events,
      timeWindow,
      eventType,
      freeOnly,
      newlyAnnouncedOnly,
      neighborhood,
      query,
      sort,
      userGeo,
      now,
    ],
  );

  // Takvimdeki sayılar diğer filtrelere uyar; gün sayısı uymaz ki şerit filtreyle kısalmasın.
  const calendarDays = useMemo(() => {
    const matching = filterAndSortEvents(
      events,
      {
        timeWindow: 'all',
        eventType,
        freeOnly,
        newlyAnnouncedOnly,
        neighborhood,
        query,
        sort: 'date',
      },
      null,
      now,
    ).map((r) => r.event);
    return buildDayStrip(matching, now, calendarDayCount(events, now));
  }, [events, eventType, freeOnly, newlyAnnouncedOnly, neighborhood, query, now]);
  const selectedDays = useMemo(() => timeWindowDateKeys(timeWindow, now), [timeWindow, now]);

  const { page, rawPage, pages, visible, topRef, goToPage } = usePagination(
    results,
    JSON.stringify([
      timeWindow,
      eventType,
      freeOnly,
      newlyAnnouncedOnly,
      neighborhood,
      query,
      sort,
    ]),
    hydrated,
  );

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    if (timeWindow !== 'all') params.set('zaman', timeWindow);
    if (eventType !== 'tumu') params.set('tur', eventType);
    if (freeOnly) params.set('ucretsiz', '1');
    if (newlyAnnouncedOnly) params.set('yeni', '1');
    if (neighborhood !== 'tumu') params.set('semt', neighborhood);
    if (query.trim()) params.set('q', query.trim().slice(0, 80));
    if (view === 'harita') params.set('gorunum', 'harita');
    if (rawPage > 1) params.set('s', String(rawPage));
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [
    timeWindow,
    eventType,
    freeOnly,
    newlyAnnouncedOnly,
    neighborhood,
    query,
    view,
    rawPage,
    hydrated,
  ]);

  const mapItems = useMemo(
    () =>
      view === 'harita'
        ? eventsToMapItems(
            results.map((r) => r.event),
            base,
          )
        : [],
    [view, results, base],
  );
  const unmappedCount = results.filter((r) => !r.event.venue.geo).length;

  function requestGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('Tarayıcı konum özelliği desteklemiyor.');
      return;
    }
    setGpsStatus('Konum alınıyor...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsGeo({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSort('distance');
        setGpsStatus('Konumun (GPS)');
      },
      () => {
        setGpsStatus('Konum izni verilmedi — semt seçebilirsin.');
      },
      { timeout: 6000, maximumAge: 300_000 },
    );
  }

  function resetAll() {
    setTimeWindow('all');
    setEventType('tumu');
    setFreeOnly(false);
    setNewlyAnnouncedOnly(false);
    setNeighborhood('tumu');
    setQuery('');
    setSort('date');
  }

  const hasFilters =
    timeWindow !== 'all' ||
    eventType !== 'tumu' ||
    freeOnly ||
    newlyAnnouncedOnly ||
    neighborhood !== 'tumu' ||
    query.trim().length > 0;

  const [showAllTypes, setShowAllTypes] = useState(false);

  return (
    <div class="space-y-4">
      {/* Arama + semt + konum */}
      <section aria-label="Etkinlik arama" class="flex flex-col gap-2 sm:flex-row">
        <div class="relative flex-1">
          <label for="etkinlik-ara" class="sr-only">
            Etkinlik, atölye, sanatçı veya mekan ara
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
            id="etkinlik-ara"
            type="search"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            placeholder="Etkinlik, workshop, sanatçı ya da mekan ara"
            class="h-12 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] pr-3.5 pl-10 text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-ink)] focus:outline-none"
          />
        </div>
        <div class="flex gap-2">
          <NeighborhoodMultiSelect
            id="etkinlik-semt"
            neighborhoods={neighborhoods}
            value={neighborhood}
            onChange={setNeighborhood}
            counts={neighborhoodCounts}
            class="min-w-0 flex-1 sm:w-56 sm:flex-none"
          />
          <button
            type="button"
            onClick={requestGps}
            aria-label="Konumum (GPS)"
            title="Konumumu kullan"
            class="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              class="h-5 w-5"
            >
              <circle cx="10" cy="10" r="3" />
              <path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      </section>
      {gpsStatus && <p class="-mt-2 text-sm text-[var(--color-muted)]">{gpsStatus}</p>}

      {/* Filtreler: önce ne zaman, sonra ne tür */}
      <section aria-label="Etkinlik filtreleri" class="space-y-3">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <FilterRail label="Hızlı tarih seçimi">
            {(
              [
                { id: 'all', label: 'Tüm tarihler', aria: 'Tüm tarihler' },
                { id: 'today', label: 'Bugün', aria: 'Bugün' },
                { id: 'tonight', label: 'Bu akşam', aria: 'Bu akşam (18:00+)' },
                { id: 'tomorrow', label: 'Yarın', aria: 'Yarın' },
                { id: 'weekend', label: 'Hafta sonu', aria: 'Bu hafta sonu' },
              ] as const
            ).map((pill) => (
              <FilterChip
                key={pill.id}
                active={timeWindow === pill.id}
                ariaLabel={pill.aria}
                onClick={() =>
                  setTimeWindow(timeWindow === pill.id && pill.id !== 'all' ? 'all' : pill.id)
                }
              >
                {pill.label}
              </FilterChip>
            ))}
          </FilterRail>
        </div>

        <EventCalendar
          days={calendarDays}
          selected={selectedDays}
          onSelect={(key) =>
            setTimeWindow(selectedDays.size === 1 && selectedDays.has(key) ? 'all' : `day:${key}`)
          }
        />

        <FilterRail label="Etkinlik türü">
          <FilterChip active={pickedTypes.length === 0} onClick={() => setEventType('tumu')}>
            Tüm türler
          </FilterChip>
          {(showAllTypes
            ? typeCounts
            : typeCounts.filter((t, i) => i < 6 || pickedTypes.includes(t.id))
          ).map((t) => (
            <FilterChip
              key={t.id}
              active={pickedTypes.includes(t.id)}
              count={t.count}
              onClick={() => setEventType((v) => toggleEventType(v, t.id))}
            >
              {t.label}
            </FilterChip>
          ))}
          {!showAllTypes && typeCounts.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllTypes(true)}
              class="inline-flex h-10 shrink-0 items-center rounded-full border border-dashed border-[var(--color-border)] px-3.5 text-sm font-medium whitespace-nowrap text-[var(--color-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)]"
            >
              +{typeCounts.length - 6} tür daha
            </button>
          )}
        </FilterRail>

        <FilterPanel
          activeCount={[freeOnly, newlyAnnouncedOnly].filter(Boolean).length}
          primary={
            <FilterSelect
              id="etkinlik-sirala"
              label="Sırala"
              value={sort}
              defaultValue="date"
              onChange={(v) => setSort(v as 'date' | 'distance' | 'price')}
              options={[
                { value: 'date', label: 'Tarihe göre' },
                { value: 'price', label: 'En uygun' },
                { value: 'distance', label: 'En yakın' },
              ]}
              class="sm:w-44"
            />
          }
        >
          <div class="col-span-2 flex gap-2">
            <FilterChip active={freeOnly} onClick={() => setFreeOnly((v) => !v)}>
              Ücretsiz
            </FilterChip>
            <FilterChip
              active={newlyAnnouncedOnly}
              ariaLabel="Yeni duyurulan (48 sa)"
              onClick={() => setNewlyAnnouncedOnly((v) => !v)}
            >
              Yeni duyurulan
            </FilterChip>
          </div>
        </FilterPanel>

        <ResultBar
          count={results.length}
          noun="etkinlik listeleniyor"
          hasFilter={hasFilters}
          onReset={resetAll}
        >
          {icsFeedback && <span class="text-sm text-[var(--color-free-ink)]">{icsFeedback}</span>}
          <ViewToggle view={view} onChange={setView} />
        </ResultBar>
      </section>

      {/* Results list */}
      {results.length === 0 ? (
        <div class="space-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
          <p class="text-base font-semibold text-[var(--color-ink)]">
            Bu filtrelerle eşleşen etkinlik bulunamadı.
          </p>
          <p class="text-sm text-[var(--color-muted)]">
            Tarih penceresini genişletebilir veya tüm türlere dönebilirsin.
          </p>
          <button
            type="button"
            onClick={resetAll}
            class="inline-flex min-h-10 items-center rounded-xl bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-on-accent)]"
          >
            Tüm etkinlikleri göster
          </button>
        </div>
      ) : view === 'harita' ? (
        <div class="space-y-2">
          <LazyMap items={mapItems} />
          {unmappedCount > 0 && (
            <p class="text-sm text-[var(--color-muted)]">
              Adresi kesin olmayan {unmappedCount} etkinlik haritada yok, listede duruyor.
            </p>
          )}
        </div>
      ) : (
        <div ref={topRef} class="scroll-mt-24 space-y-8">
          <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visible.map(({ event: ev, distanceKm, displayDayKey }) => {
              const wx = getWeatherForEventHour(weather, ev.startsAt);
              const countdown = ev.allDay ? null : formatEventCountdownTr(ev.startsAt, now);
              const isNewlyAnn = isEventNewlyAnnounced(ev, now);
              const isNew = isEventNew(ev, now);
              const priceLabel = formatPriceRange(ev);
              const dp = formatEventDateParts(
                displayDayKey ? `${displayDayKey}T12:00:00+03:00` : ev.startsAt,
                ev.allDay,
              );
              const cardTimes = formatCardSessionTimesTr(ev.sessions);
              const primaryTicket = ev.tickets[0];
              const cardKey = `${ev.id}-${getIstanbulDateKey(ev.startsAt)}`;
              const calItem = {
                id: cardKey,
                name: ev.name,
                ...(ev.summary ? { summary: ev.summary } : {}),
                startsAt: ev.startsAt,
                ...(ev.endsAt ? { endsAt: ev.endsAt } : {}),
                venueName: ev.venue.name,
                district: ev.venue.district,
                ...(primaryTicket && isSafeHttpsUrl(primaryTicket.url)
                  ? { ticketUrl: primaryTicket.url }
                  : {}),
              };

              return (
                <article
                  key={cardKey}
                  class="flex h-full flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
                >
                  <div class="flex items-start gap-3">
                    <div class="flex w-14 shrink-0 flex-col items-center rounded-xl bg-[var(--color-accent-soft)] py-2 text-[var(--color-accent-ink)]">
                      <span class="text-[1.75rem] leading-none font-bold">{dp.day}</span>
                      <span class="mt-0.5 text-xs font-medium">{dp.month}</span>
                    </div>
                    <div class="min-w-0 flex-1">
                      <p
                        class="flex items-center gap-1.5 text-sm text-[var(--color-muted)]"
                        title={
                          !ev.allDay && cardTimes.extraCount > 0
                            ? `Seans saatleri: ${cardTimes.full}`
                            : undefined
                        }
                      >
                        {ev.allDay ? (
                          <span class="shrink-0 font-medium text-[var(--color-ink)]">Gün boyu</span>
                        ) : (
                          <span class="shrink-0 font-semibold text-[var(--color-ink)] tabular-nums">
                            {cardTimes.short}
                            {cardTimes.extraCount > 0 && (
                              <span class="font-medium text-[var(--color-accent-ink)]">
                                {' '}
                                +{cardTimes.extraCount}
                              </span>
                            )}
                          </span>
                        )}
                        <span aria-hidden="true" class="shrink-0">
                          ·
                        </span>
                        <span class="min-w-0 truncate">
                          {ev.allDay
                            ? `${formatEventUntilTr(ev.endsAt)}, ${EVENT_TYPE_LABELS[ev.eventType]}`
                            : `${dp.weekday}, ${EVENT_TYPE_LABELS[ev.eventType]}`}
                          {countdown ? (
                            <span class="text-[var(--color-accent-ink)]"> · {countdown}</span>
                          ) : null}
                        </span>
                      </p>
                      <h3 class="mt-0.5 line-clamp-2 min-h-[3.375rem] text-lg leading-snug font-semibold text-[var(--color-ink)]">
                        <a
                          href={`${base}/ankara/etkinlik/${ev.slug}/`}
                          class="block py-0.5 hover:underline"
                        >
                          {ev.name}
                        </a>
                      </h3>
                    </div>
                  </div>

                  <p class="mt-3 truncate text-sm text-[var(--color-muted)]">
                    {ev.venue.placeId ? (
                      <a
                        href={`${base}/ankara/mekan/${ev.venue.placeId}/`}
                        class="text-[var(--color-ink)] underline decoration-[var(--color-border)] underline-offset-2 hover:decoration-[var(--color-ink)]"
                      >
                        {ev.venue.name}
                      </a>
                    ) : (
                      <span class="text-[var(--color-ink)]">{ev.venue.name}</span>
                    )}
                    {', '}
                    {ev.venue.district}
                    {distanceKm !== undefined ? `, ${formatDistance(distanceKm)}` : ''}
                  </p>

                  <div class="mt-2 flex h-6 items-center gap-x-3 overflow-hidden text-sm whitespace-nowrap">
                    <span
                      class={
                        ev.isFree
                          ? 'font-medium text-[var(--color-free-ink)]'
                          : 'font-medium text-[var(--color-ink)]'
                      }
                    >
                      {ev.isFree ? 'Ücretsiz' : priceLabel}
                    </span>
                    {wx && (
                      <span
                        title={
                          wx.precipitationProb === undefined
                            ? wx.label
                            : `${wx.label} (%${wx.precipitationProb} yağış olasılığı)`
                        }
                        class={
                          wx.isRainWarning
                            ? 'text-[var(--color-new-ink)]'
                            : 'text-[var(--color-muted)]'
                        }
                      >
                        {wx.shortText}
                      </span>
                    )}
                    {ev.lowStock ? (
                      <span class="rounded-md bg-[var(--color-accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-accent-ink)]">
                        Bilet tükenmek üzere
                      </span>
                    ) : isNewlyAnn || isNew ? (
                      <span class="rounded-md bg-[var(--color-new-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-new-ink)]">
                        {isNewlyAnn ? 'Yeni duyuruldu' : 'Yeni'}
                      </span>
                    ) : null}
                  </div>

                  {/* Tek bilet düğmesi: ikincisi satırı kaydırır; diğerleri detay sayfasında. */}
                  <div class="mt-auto flex items-center gap-2 pt-4">
                    {primaryTicket && isSafeHttpsUrl(primaryTicket.url) && (
                      <a
                        href={primaryTicket.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex h-10 min-w-0 items-center rounded-xl bg-[var(--color-accent)] px-3.5 text-sm font-medium text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)]"
                      >
                        <span class="truncate">{primaryTicket.provider} ↗</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        downloadIcsFile(ev.slug, [calItem]);
                        setIcsFeedback(`${ev.name} (.ics) indirildi`);
                      }}
                      class="ml-auto inline-flex h-10 shrink-0 items-center rounded-xl px-2 text-sm font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                    >
                      .ics Takvim
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} pages={pages} onChange={goToPage} label="Etkinlik sayfaları" />
        </div>
      )}

      {!compact && (
        <section class="border-t border-[var(--color-border)] pt-6">
          <EventPosterShare events={events} weather={weather} base={base} />
        </section>
      )}

      {/* Tier 3 Deep-Link Box (no scraping, direct login-free search links) */}
      {!compact && (
        <aside class="flex flex-col justify-between gap-4 border-t border-[var(--color-border)] pt-6 sm:flex-row sm:items-center">
          <div class="space-y-1">
            <h2 class="text-sm font-semibold text-[var(--color-ink)]">
              Diğer Bilet Platformlarında Ankara Aramaları
            </h2>
            <p class="text-xs text-[var(--color-muted)]">
              Biletix ve Passo otomatik kazınmaz; ToS uyumu gereği doğrudan resmi Ankara arama
              sayfasına yönlendirilirsin (üyelik duvarı yok).
            </p>
          </div>
          <div class="flex shrink-0 flex-wrap gap-2 text-xs font-semibold">
            <a
              href={buildBiletixAnkaraUrl(query)}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-[var(--color-ink)] hover:border-[var(--color-ink)]"
            >
              Biletix Ankara’da Ara ↗
            </a>
            <a
              href={buildPassoAnkaraUrl(query)}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-[var(--color-ink)] hover:border-[var(--color-ink)]"
            >
              Passo Ankara’da Ara ↗
            </a>
          </div>
        </aside>
      )}
    </div>
  );
}
