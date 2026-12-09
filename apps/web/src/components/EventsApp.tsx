import { useEffect, useMemo, useState } from 'preact/hooks';
import type { NeighborhoodItem } from '../lib/data';
import {
  EVENT_TYPE_LABELS,
  buildBiletixAnkaraUrl,
  buildPassoAnkaraUrl,
  buildSevenDayStrip,
  filterAndSortEvents,
  formatEventCountdownTr,
  formatEventDateParts,
  formatEventDateRangeTr,
  formatPriceRange,
  isEventNew,
  isEventNewlyAnnounced,
  type EventItem,
  type TimeWindowFilter,
} from '../lib/events';
import { formatDistance, type Geo } from '../lib/geo';
import { downloadIcsFile } from '../lib/ics';
import { isSafeHttpsUrl } from '../lib/site';
import { getWeatherForEventHour, type WeatherForecastData } from '../lib/weather';
import { neighborhoodSlugs, parseNeighborhoodParam } from '../lib/semt';
import EventPosterShare from './EventPosterShare';
import NeighborhoodMultiSelect from './NeighborhoodMultiSelect';

export interface EventsAppProps {
  events: readonly EventItem[];
  weather: WeatherForecastData | null;
  neighborhoods: readonly NeighborhoodItem[];
  base: string;
}

export default function EventsApp({ events, weather, neighborhoods, base }: EventsAppProps) {
  const [timeWindow, setTimeWindow] = useState<TimeWindowFilter>('all');
  const [eventType, setEventType] = useState('tumu');
  const [freeOnly, setFreeOnly] = useState(false);
  const [newlyAnnouncedOnly, setNewlyAnnouncedOnly] = useState(false);
  const [neighborhood, setNeighborhood] = useState('tumu');
  const neighborhoodCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of events) {
      const slug = ev.venue.neighborhood;
      if (slug) map.set(slug, (map.get(slug) ?? 0) + 1);
    }
    return map;
  }, [events]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'date' | 'distance' | 'price'>('date');
  const [gpsGeo, setGpsGeo] = useState<Geo | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [icsFeedback, setIcsFeedback] = useState('');
  const [hydrated, setHydrated] = useState(false);

  const now = useMemo(() => new Date(), []);
  const sevenDayStrip = useMemo(() => buildSevenDayStrip(events, now), [events, now]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const zaman = params.get('zaman');
    if (zaman === 'today' || zaman === 'tonight' || zaman === 'tomorrow' || zaman === 'weekend') {
      setTimeWindow(zaman);
    } else if (zaman && /^day:\d{4}-\d{2}-\d{2}$/.test(zaman)) {
      setTimeWindow(zaman as `day:${string}`);
    }
    const tur = params.get('tur');
    if (tur && tur in EVENT_TYPE_LABELS) setEventType(tur);
    if (params.get('ucretsiz') === '1') setFreeOnly(true);
    if (params.get('yeni') === '1') setNewlyAnnouncedOnly(true);
    setNeighborhood(
      parseNeighborhoodParam(params.get('semt') ?? '', new Set(neighborhoods.map((n) => n.slug))),
    );
    const q = params.get('q');
    if (q) setQuery(q.slice(0, 80));
    setHydrated(true);
  }, [neighborhoods]);

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    if (timeWindow !== 'all') params.set('zaman', timeWindow);
    if (eventType !== 'tumu') params.set('tur', eventType);
    if (freeOnly) params.set('ucretsiz', '1');
    if (newlyAnnouncedOnly) params.set('yeni', '1');
    if (neighborhood !== 'tumu') params.set('semt', neighborhood);
    if (query.trim()) params.set('q', query.trim().slice(0, 80));
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [timeWindow, eventType, freeOnly, newlyAnnouncedOnly, neighborhood, query, hydrated]);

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
    for (const ev of events) {
      counts.set(ev.eventType, (counts.get(ev.eventType) ?? 0) + 1);
    }
    return Object.entries(EVENT_TYPE_LABELS)
      .map(([id, label]) => ({ id, label, count: counts.get(id) ?? 0 }))
      .filter((t) => t.count > 0);
  }, [events]);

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

  return (
    <div class="space-y-6">
      {/* Arama + semt + konum */}
      <section aria-label="Etkinlik arama" class="flex flex-col gap-2 sm:flex-row">
        <div class="relative flex-1">
          <label for="etkinlik-ara" class="sr-only">
            Etkinlik, sanatçı veya mekan ara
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
            placeholder="Tiyatro, konser, CSO, salsa…"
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
      {gpsStatus && <p class="-mt-3 text-sm text-[var(--color-muted)]">{gpsStatus}</p>}

      {/* Zaman: hızlı seçimler + 7 gün, tek kaydırmalı şerit */}
      <section aria-label="7 günlük etkinlik takvimi" class="rail -mx-4 gap-2 px-4 sm:mx-0 sm:px-0">
        {(
          [
            { id: 'all', label: 'Tümü', aria: 'Tümü' },
            { id: 'today', label: 'Bugün', aria: 'Bugün' },
            { id: 'tonight', label: 'Bu akşam', aria: 'Bu akşam (18:00+)' },
            { id: 'tomorrow', label: 'Yarın', aria: 'Yarın' },
            { id: 'weekend', label: 'Hafta sonu', aria: 'Bu hafta sonu' },
          ] as const
        ).map((pill) => {
          const active = timeWindow === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              aria-pressed={active}
              aria-label={pill.aria}
              onClick={() => setTimeWindow(active && pill.id !== 'all' ? 'all' : pill.id)}
              class={`inline-flex h-10 shrink-0 items-center rounded-full px-4 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[var(--color-ink)] text-[var(--color-canvas)]'
                  : 'border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
        <span aria-hidden="true" class="my-2 w-px shrink-0 bg-[var(--color-border)]" />
        {sevenDayStrip.map((day) => {
          const key: TimeWindowFilter = `day:${day.dateKey}`;
          const active = timeWindow === key;
          return (
            <button
              key={day.dateKey}
              type="button"
              aria-pressed={active}
              onClick={() => setTimeWindow(active ? 'all' : key)}
              class={`flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm transition-colors ${
                active
                  ? 'bg-[var(--color-ink)] text-[var(--color-canvas)]'
                  : 'border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
              }`}
            >
              <span class="font-medium">
                {day.weekdayShort} {day.dayNum}
              </span>
              <span class={active ? 'opacity-70' : 'text-[var(--color-muted)]'}>{day.count}</span>
            </button>
          );
        })}
      </section>

      {/* Türler + ücretsiz/yeni */}
      <section aria-label="Etkinlik türleri" class="rail -mx-4 -mt-2 gap-1 px-4 sm:mx-0 sm:px-0">
        <button
          type="button"
          aria-pressed={eventType === 'tumu'}
          onClick={() => setEventType('tumu')}
          class={`inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-sm font-medium ${
            eventType === 'tumu'
              ? 'bg-[var(--color-surface-alt)] text-[var(--color-ink)]'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          }`}
        >
          Tüm Türler
        </button>
        {typeCounts.map((t) => {
          const active = eventType === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={active}
              onClick={() => setEventType(active ? 'tumu' : t.id)}
              class={`inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-sm font-medium ${
                active
                  ? 'bg-[var(--color-surface-alt)] text-[var(--color-ink)]'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              {t.label} ({t.count})
            </button>
          );
        })}
      </section>

      {/* Araç çubuğu */}
      <section
        aria-label="Sonuçlar ve sıralama"
        class="flex flex-wrap items-center justify-between gap-2 border-y border-[var(--color-border)] py-3"
      >
        <p role="status" aria-live="polite" class="text-sm text-[var(--color-muted)]">
          <strong class="font-semibold text-[var(--color-ink)]">{results.length}</strong> etkinlik
          listeleniyor
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={freeOnly}
            onClick={() => setFreeOnly((v) => !v)}
            class={`inline-flex h-9 items-center rounded-lg border px-3 text-sm font-medium ${
              freeOnly
                ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                : 'border-[var(--color-border)] text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]'
            }`}
          >
            Ücretsiz
          </button>
          <button
            type="button"
            aria-pressed={newlyAnnouncedOnly}
            onClick={() => setNewlyAnnouncedOnly((v) => !v)}
            aria-label="Yeni duyuruldu (48 sa)"
            class={`inline-flex h-9 items-center rounded-lg border px-3 text-sm font-medium ${
              newlyAnnouncedOnly
                ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                : 'border-[var(--color-border)] text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]'
            }`}
          >
            Yeni
          </button>
          <label for="etkinlik-sirala" class="sr-only">
            Sırala
          </label>
          <select
            id="etkinlik-sirala"
            value={sort}
            onChange={(e) =>
              setSort((e.target as HTMLSelectElement).value as 'date' | 'distance' | 'price')
            }
            class="h-9 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 text-sm text-[var(--color-ink)]"
          >
            <option value="date">Tarihe göre</option>
            <option value="price">En uygun</option>
            <option value="distance">En yakın</option>
          </select>
        </div>
        {(icsFeedback || hasFilters) && (
          <div class="flex w-full flex-wrap items-center gap-3 text-sm">
            {icsFeedback && <span class="text-[var(--color-free-ink)]">{icsFeedback}</span>}
            {hasFilters && (
              <button
                type="button"
                onClick={resetAll}
                class="font-medium text-[var(--color-accent-ink)] hover:underline"
              >
                Filtreleri temizle
              </button>
            )}
          </div>
        )}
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
      ) : (
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {results.map(({ event: ev, distanceKm }) => {
            const wx = getWeatherForEventHour(weather, ev.startsAt);
            const countdown = ev.allDay ? null : formatEventCountdownTr(ev.startsAt, now);
            const isNewlyAnn = isEventNewlyAnnounced(ev, now);
            const isNew = isEventNew(ev, now);
            const priceLabel = formatPriceRange(ev);
            const dp = formatEventDateParts(ev.startsAt, ev.allDay);
            const primaryTicket = ev.tickets[0];
            const calItem = {
              id: ev.id,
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
                key={ev.id}
                class="flex h-full flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
              >
                <div class="flex items-start gap-3">
                  <div class="flex w-14 shrink-0 flex-col items-center rounded-xl bg-[var(--color-accent-soft)] py-2 text-[var(--color-accent-ink)]">
                    <span class="text-[1.75rem] leading-none font-bold">{dp.day}</span>
                    <span class="mt-0.5 text-xs font-medium">{dp.month}</span>
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="text-sm text-[var(--color-muted)]">
                      {ev.allDay
                        ? formatEventDateRangeTr(ev.startsAt, ev.endsAt)
                        : `${dp.weekday} ${dp.time}`}
                      , {EVENT_TYPE_LABELS[ev.eventType]}
                      {countdown ? (
                        <span class="text-[var(--color-accent-ink)]"> · {countdown}</span>
                      ) : null}
                    </p>
                    <h3 class="mt-0.5 line-clamp-2 text-lg leading-snug font-semibold text-[var(--color-ink)]">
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

                <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                  <span
                    class={
                      ev.isFree
                        ? 'font-medium text-[var(--color-free-ink)]'
                        : 'font-medium text-[var(--color-ink)]'
                    }
                  >
                    {ev.isFree ? 'Ücretsiz' : priceLabel}
                  </span>
                  {ev.sessions.length > 1 && (
                    <span class="text-[var(--color-muted)]">{ev.sessions.length} seans</span>
                  )}
                  {wx && (
                    <span
                      title={`${wx.label} (${wx.precipitationProb}% yağış olasılığı)`}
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

                <div class="mt-auto flex flex-wrap items-center gap-2 pt-4">
                  {ev.tickets.map((t, idx) =>
                    isSafeHttpsUrl(t.url) ? (
                      <a
                        key={`${t.provider}-${t.url}`}
                        href={t.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        class={`inline-flex h-10 items-center rounded-xl px-3.5 text-sm font-medium ${
                          idx === 0
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)]'
                            : 'border border-[var(--color-border)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
                        }`}
                      >
                        {t.provider} ↗
                      </a>
                    ) : null,
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      downloadIcsFile(ev.slug, [calItem]);
                      setIcsFeedback(`${ev.name} (.ics) indirildi`);
                    }}
                    class="ml-auto inline-flex h-10 items-center rounded-xl px-2 text-sm font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                  >
                    .ics Takvim
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <section class="border-t border-[var(--color-border)] pt-6">
        <EventPosterShare events={events} weather={weather} base={base} />
      </section>

      {/* Tier 3 Deep-Link Box (no scraping, direct login-free search links) */}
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
    </div>
  );
}
