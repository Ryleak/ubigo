import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  AttributionControl,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import mapCssUrl from 'maplibre-gl/dist/maplibre-gl.css?url';
import type { ExplorePlace } from '../lib/data';
import { CATEGORY_LABELS, formatPriceLevel } from '../lib/labels';
import { buildDirectionsLinks, formatDistance, type Geo } from '../lib/geo';
import type { FilteredPlaceResult, ReferenceLocation } from '../lib/places-filter';
import { clusterPoints } from '../lib/map-cluster';
import { placeDetailHref } from '../lib/place-catalog';

setWorkerUrl(workerUrl);

// Stil dosyası sayfaya değil, yalnız harita modülü yüklenince eklenir.
const mapCss = document.createElement('link');
mapCss.rel = 'stylesheet';
mapCss.href = mapCssUrl;
document.head.append(mapCss);

export interface PlacesMapProps {
  results: readonly FilteredPlaceResult[];
  refLocation: ReferenceLocation;
  maxDistanceKm: number | null;
  favorites: readonly string[];
  onToggleFavorite: (slug: string) => void;
  base: string;
  /** Verilirse harita seçim ekranı gibi çalışır: boş yere dokununca nokta seçilir. */
  picker?: MapPicker;
}

export interface MapBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface MapPicker {
  onPickPoint: (geo: Geo) => void;
  /** Haritada görünen alan değiştikçe çağrılır. */
  onViewChange: (bounds: MapBounds) => void;
  /** Görünüm yalnız bu değer değişince yeniden ortalanır; gezinirken harita yerinden oynamaz. */
  fitKey: string;
}

/** Seçim ekranı tüm ili değil, referansa en yakın bu kadar yeri kadraja alır. */
const PICKER_FIT_NEAR = 15;
const PICKER_FIT_CITY = 80;

const STYLE_BASE = 'https://tiles.openfreemap.org/styles';
const RING_ID = 'mesafe-halkasi';
const CLUSTER_RADIUS_PX = 36;
/** Bu yakınlıktan sonra mekanlar tek tek gösterilir. */
const CLUSTER_MAX_ZOOM = 16;

const LEGEND: ReadonlyArray<{ label: string; dot: string }> = [
  { label: 'Yeme', dot: 'bg-[var(--color-accent)]' },
  { label: 'Kahve', dot: 'bg-amber-600' },
  { label: 'Gece', dot: 'bg-violet-600' },
  { label: 'Aktivite', dot: 'bg-emerald-600' },
  { label: 'Diğer', dot: 'bg-sky-600' },
];

function pinColorClass(category: string): string {
  switch (category) {
    case 'yemek':
      return 'bg-[var(--color-accent)]';
    case 'kahve':
      return 'bg-amber-600';
    case 'gece-hayati':
      return 'bg-violet-600';
    case 'aktivite':
      return 'bg-emerald-600';
    default:
      return 'bg-sky-600';
  }
}

function markSelected(el: HTMLElement, active: boolean): void {
  el.setAttribute('aria-pressed', String(active));
  el.classList.toggle('ring-2', active);
  el.classList.toggle('ring-[var(--color-ink)]', active);
  el.style.zIndex = active ? '1' : '';
}

function isDarkTheme(): boolean {
  const theme = document.documentElement.dataset.theme;
  if (theme) return theme === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function styleUrl(): string {
  return `${STYLE_BASE}/${isDarkTheme() ? 'fiord' : 'liberty'}`;
}

/** Referans noktası çevresinde `km` yarıçaplı kapalı çokgen. */
function ringData(center: Geo, km: number | null) {
  const coords: [number, number][] = [];
  if (km !== null) {
    const dLat = km / 111.32;
    const dLng = km / (111.32 * Math.cos((center.lat * Math.PI) / 180));
    for (let i = 0; i <= 64; i += 1) {
      const a = (i / 64) * 2 * Math.PI;
      coords.push([center.lng + dLng * Math.cos(a), center.lat + dLat * Math.sin(a)]);
    }
  }
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: coords },
  };
}

export default function PlacesMap({
  results,
  refLocation,
  maxDistanceKm,
  favorites,
  onToggleFavorite,
  base,
  picker,
}: PlacesMapProps) {
  const [selectedSlug, setSelectedSlug] = useState<string | null>(
    picker ? null : (results[0]?.place.slug ?? null),
  );
  const [failed, setFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef(new globalThis.Map<string, HTMLButtonElement>());
  const ringRef = useRef(ringData(refLocation.geo, maxDistanceKm));

  const selectedSlugRef = useRef<string | null>(null);
  const pickerRef = useRef(picker);
  pickerRef.current = picker;
  const lastFitKey = useRef<string | null>(null);

  const selectedResult = useMemo(() => {
    if (results.length === 0) return null;
    const found = results.find((r) => r.place.slug === selectedSlug);
    return found ?? (picker ? null : (results[0] ?? null));
  }, [results, selectedSlug, picker === undefined]);

  // Harita bir kez kurulur; tema değişince yalnız stil değiştirilir.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: styleUrl(),
        center: [refLocation.geo.lng, refLocation.geo.lat],
        zoom: 12,
        cooperativeGestures: !picker,
        // Seçim ekranında alt kenarda seçili yerin kartı açılır; kaynak yazısı üste alınır.
        ...(picker ? { attributionControl: false as const } : {}),
        dragRotate: false,
        pitchWithRotate: false,
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': 'Yakınlaştırmak için Ctrl + fare tekerleği',
          'CooperativeGesturesHandler.MacHelpText': 'Yakınlaştırmak için ⌘ + kaydırma',
          'CooperativeGesturesHandler.MobileHelpText': 'Haritayı iki parmakla kaydır',
          'NavigationControl.ZoomIn': 'Yakınlaştır',
          'NavigationControl.ZoomOut': 'Uzaklaştır',
          'AttributionControl.ToggleAttribution': 'Harita kaynakları',
          'Map.Title': 'Ankara mekanları haritası',
        },
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    if (picker) map.addControl(new AttributionControl({ compact: true }), 'top-left');
    else map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');

    if (picker) {
      map.on('click', (e) => {
        // İşaretçiye basınca olay haritaya da ulaşır; o zaman nokta seçilmez.
        const target = e.originalEvent.target as Element | null;
        if (target?.closest('[data-map-pin], [data-map-cluster]')) return;
        setSelectedSlug(null);
        pickerRef.current?.onPickPoint({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      });
      map.on('moveend', () => {
        const b = map.getBounds();
        pickerRef.current?.onViewChange({
          west: b.getWest(),
          south: b.getSouth(),
          east: b.getEast(),
          north: b.getNorth(),
        });
      });
    }

    map.on('style.load', () => {
      map.addSource(RING_ID, { type: 'geojson', data: ringRef.current });
      map.addLayer({
        id: RING_ID,
        type: 'line',
        source: RING_ID,
        paint: { 'line-color': '#c81e2b', 'line-width': 2, 'line-dasharray': [3, 2] },
      });
    });

    const observer = new MutationObserver(() => map.setStyle(styleUrl(), { diff: false }));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // İşaretçiler ve görünüm, sonuçlar ya da referans noktası değişince yenilenir.
  useEffect(() => {
    const current = mapRef.current;
    if (!current) return;
    const map: MapLibreMap = current;
    const bounds = new LngLatBounds();
    let markers: Marker[] = [];

    function placeMarker(item: FilteredPlaceResult) {
      const { place } = item;
      const el = document.createElement('button');
      el.type = 'button';
      el.dataset.mapPin = 'true';
      el.title = place.name;
      el.setAttribute(
        'aria-label',
        `${place.name}, ${place.neighborhoodLabel}, ${formatDistance(item.distanceKm)}`,
      );
      el.className = 'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full';
      const dot = document.createElement('span');
      dot.className = `block h-4 w-4 rounded-full border-2 border-white shadow ${pinColorClass(place.category)}`;
      el.append(dot);
      el.addEventListener('click', () => handleSelectPlace(place));
      markersRef.current.set(place.slug, el);
      markSelected(el, place.slug === selectedSlugRef.current);
      return new Marker({ element: el }).setLngLat([place.geo.lng, place.geo.lat]);
    }

    function clusterMarker(group: FilteredPlaceResult[]) {
      const area = new LngLatBounds();
      for (const { place } of group) {
        area.extend([place.geo.lng, place.geo.lat]);
      }
      const el = document.createElement('button');
      el.type = 'button';
      el.dataset.mapCluster = 'true';
      el.setAttribute('aria-label', `${group.length} mekan, yakınlaştır`);
      el.className =
        'flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-slate-900 text-sm font-semibold text-white shadow';
      el.textContent = String(group.length);
      el.addEventListener('click', () => {
        const camera = map.cameraForBounds(area, { padding: 64 });
        const zoom = Math.min(CLUSTER_MAX_ZOOM, Math.max(camera?.zoom ?? 0, map.getZoom() + 1));
        map.easeTo({ center: area.getCenter(), zoom });
      });
      // İlk noktaya konur: gruplar böylece birbirinin üstüne binmez.
      const anchor = group[0]?.place.geo ?? refLocation.geo;
      return new Marker({ element: el }).setLngLat([anchor.lng, anchor.lat]);
    }

    function render() {
      markers.forEach((m) => m.remove());
      markersRef.current.clear();
      const points = results.map((item) => ({
        ...map.project([item.place.geo.lng, item.place.geo.lat]),
        item,
      }));
      const radius = map.getZoom() >= CLUSTER_MAX_ZOOM ? 0 : CLUSTER_RADIUS_PX;
      markers = clusterPoints(
        points.map(({ x, y, item }) => ({ x, y, item })),
        radius,
      ).map((group) => {
        const [only, ...rest] = group;
        return (only && rest.length === 0 ? placeMarker(only) : clusterMarker(group)).addTo(map);
      });
    }

    const hasRef = refLocation.isGps || refLocation.isNeighborhood;
    const framed = picker
      ? [...results]
          .sort((a, b) => a.distanceKm - b.distanceKm)
          .slice(0, hasRef ? PICKER_FIT_NEAR : PICKER_FIT_CITY)
      : results;
    for (const { place } of framed) bounds.extend([place.geo.lng, place.geo.lat]);

    let refMarker: Marker | null = null;
    if (hasRef) {
      const el = document.createElement('div');
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', `Referans: ${refLocation.label}`);
      el.className =
        'h-5 w-5 rounded-full border-4 border-white bg-blue-600 shadow-[0_0_0_6px_rgb(37_99_235/0.25)]';
      const point: [number, number] = [refLocation.geo.lng, refLocation.geo.lat];
      refMarker = new Marker({ element: el }).setLngLat(point).addTo(map);
      bounds.extend(point);
    }

    const shouldFit = !picker || lastFitKey.current !== picker.fitKey;
    if (shouldFit && !bounds.isEmpty()) {
      lastFitKey.current = picker?.fitKey ?? null;
      map.fitBounds(bounds, { padding: 48, maxZoom: 15, animate: false });
    }

    render();
    map.on('zoomend', render);

    return () => {
      map.off('zoomend', render);
      markers.forEach((m) => m.remove());
      refMarker?.remove();
    };
  }, [results, refLocation.geo.lat, refLocation.geo.lng, refLocation.isGps, picker?.fitKey]);

  useEffect(() => {
    selectedSlugRef.current = selectedResult?.place.slug ?? null;
    for (const [slug, el] of markersRef.current) {
      markSelected(el, slug === selectedSlugRef.current);
    }
  }, [results, selectedResult]);

  useEffect(() => {
    ringRef.current = ringData(refLocation.geo, maxDistanceKm);
    const source = mapRef.current?.getSource(RING_ID) as GeoJSONSource | undefined;
    source?.setData(ringRef.current);
  }, [refLocation.geo.lat, refLocation.geo.lng, maxDistanceKm]);

  function handleSelectPlace(place: ExplorePlace) {
    setSelectedSlug(place.slug);
  }

  const isSelectedFavorite = selectedResult ? favorites.includes(selectedResult.place.slug) : false;
  const selectedDirections = selectedResult
    ? buildDirectionsLinks(selectedResult.place.geo, selectedResult.place.name)
    : null;

  return (
    <section aria-label="Etkileşimli Ankara mekan haritası" class="space-y-4">
      <div class="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-alt)]">
        <div class="flex flex-wrap items-center gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2.5 text-xs text-[var(--color-muted)]">
          <span class="font-semibold text-[var(--color-ink)]">{results.length} nokta haritada</span>
          {picker && <span>Bir yere dokun, en yakındakiler sıralansın.</span>}
          {(picker ? [] : LEGEND).map((l) => (
            <span key={l.label} class="inline-flex items-center gap-1.5">
              <span class={`inline-block h-2.5 w-2.5 rounded-full ${l.dot}`} aria-hidden="true" />
              {l.label}
            </span>
          ))}
        </div>

        {failed && (
          <p class="p-6 text-sm text-[var(--color-ink)]">
            Bu tarayıcıda harita açılamıyor. Liste görünümünü kullanabilirsiniz.
          </p>
        )}
        <div class="relative">
          <div
            ref={containerRef}
            class={
              failed
                ? 'hidden'
                : `${picker ? 'h-[55vh] min-h-80' : 'h-[420px]'} w-full sm:h-[520px]`
            }
          />
          {picker && selectedResult && selectedDirections && (
            <article
              aria-live="polite"
              class="absolute inset-x-2 bottom-2 z-10 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:right-auto sm:w-96"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="truncate text-sm text-[var(--color-muted)]">
                    {selectedResult.place.subcategories[0]} ·{' '}
                    {selectedResult.place.neighborhoodLabel} ·{' '}
                    {formatDistance(selectedResult.distanceKm)}
                  </p>
                  <h3 class="line-clamp-2 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                    {selectedResult.place.name}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Seçili yeri kapat"
                  onClick={() => setSelectedSlug(null)}
                  class="-mt-2 -mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl text-[var(--color-muted)] hover:bg-[var(--color-surface-alt)]"
                >
                  ×
                </button>
              </div>
              <div class="mt-3 flex gap-2">
                <a
                  href={placeDetailHref(base, 'ankara', selectedResult.place)}
                  class="inline-flex h-10 items-center rounded-xl bg-[var(--color-ink)] px-4 text-sm font-medium text-[var(--color-canvas)]"
                >
                  Mekan Detayı
                </a>
                <a
                  href={selectedDirections.google}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex h-10 items-center rounded-xl border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
                >
                  Yol Tarifi ↗
                </a>
              </div>
            </article>
          )}
        </div>
      </div>

      {!picker && selectedResult && selectedDirections && (
        <article
          aria-live="polite"
          class="rounded-2xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-5 shadow-sm"
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--color-muted)]">
                <span>
                  {CATEGORY_LABELS[selectedResult.place.category] ?? selectedResult.place.category}{' '}
                  · {selectedResult.place.neighborhoodLabel}
                </span>
                <span>· {formatDistance(selectedResult.distanceKm)}</span>
                {selectedResult.openStatus.status !== 'unknown' && (
                  <span
                    class={
                      selectedResult.openStatus.status === 'open'
                        ? 'rounded-md bg-[var(--color-free-soft)] px-2 py-0.5 text-[var(--color-free-ink)]'
                        : 'rounded-md bg-[var(--color-surface-alt)] px-2 py-0.5 text-[var(--color-muted)]'
                    }
                  >
                    {selectedResult.openStatus.label}
                  </span>
                )}
              </div>
              <h3 class="text-lg font-semibold text-[var(--color-ink)]">
                <a
                  href={placeDetailHref(base, 'ankara', selectedResult.place)}
                  class="hover:text-[var(--color-accent)]"
                >
                  {selectedResult.place.name}
                </a>
              </h3>
              <p class="text-sm text-[var(--color-muted)]">{selectedResult.place.summary}</p>
            </div>

            <div class="flex items-center gap-2">
              <span class="rounded-lg bg-[var(--color-surface-alt)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)]">
                {selectedResult.place.score}/100 ·{' '}
                {formatPriceLevel(selectedResult.place.priceLevel)}
              </span>
              <button
                type="button"
                aria-pressed={isSelectedFavorite}
                onClick={() => onToggleFavorite(selectedResult.place.slug)}
                class={`inline-flex min-h-10 items-center rounded-lg border px-3 text-sm font-medium transition-colors ${
                  isSelectedFavorite
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                    : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
                }`}
              >
                {isSelectedFavorite ? 'Favoride' : 'Favorile'}
              </button>
            </div>
          </div>

          <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3 text-xs font-semibold">
            <a
              href={placeDetailHref(base, 'ankara', selectedResult.place)}
              class="inline-flex min-h-10 items-center rounded-lg bg-[var(--color-accent)] px-3.5 py-2 text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)]"
            >
              Mekan Detayı
            </a>
            <a
              href={selectedDirections.google}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-10 items-center rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-3.5 py-2 text-[var(--color-ink)] hover:border-[var(--color-ink)]"
            >
              Yol Tarifi ↗
            </a>
            <a
              href={selectedResult.place.googleMaps}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-10 items-center rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2 text-[var(--color-ink)] hover:border-[var(--color-ink)]"
            >
              Google’da Gör ↗
            </a>
          </div>
        </article>
      )}
    </section>
  );
}
