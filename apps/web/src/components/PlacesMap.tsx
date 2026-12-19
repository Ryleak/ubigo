import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  AttributionControl,
  FullscreenControl,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import mapCssUrl from 'maplibre-gl/dist/maplibre-gl.css?url';
import MapCard from './MapCard';
import { ANKARA_CENTER, haversineKm, type Geo } from '../lib/geo';
import { MAP_KIND_LABELS, type MapItem } from '../lib/map-items';
import { contains, layoutPins, thinDots, type Box } from '../lib/map-layout';
import { KIND_COLOR_CLASS, createPin, measureLabel, updatePin, type Pin } from '../lib/map-pins';
import type { ReferenceLocation } from '../lib/places-filter';

setWorkerUrl(workerUrl);

// Stil dosyası sayfaya değil, yalnız harita modülü yüklenince eklenir.
const mapCss = document.createElement('link');
mapCss.rel = 'stylesheet';
mapCss.href = mapCssUrl;
document.head.append(mapCss);

export interface PlacesMapProps {
  /** Önemli olan önde: yer darsa adı önce o yazılır. */
  items: readonly MapItem[];
  refLocation?: ReferenceLocation;
  maxDistanceKm?: number | null;
  favorites?: readonly string[];
  onToggleFavorite?: (id: string) => void;
  /** Verilirse harita seçim ekranı gibi çalışır: boş yere dokununca nokta seçilir. */
  picker?: MapPicker;
  /** Rota: duraklar listedeki sırayla kesik çizgiyle bağlanır. */
  connect?: boolean;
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

/** Kalabalık listede tüm il değil, merkeze en yakın bu kadar yer kadraja alınır. */
const FIT_NEAR_REF = 15;
const FIT_NEAR_CENTER = 80;
const FIT_SHARE = 0.85;

const STYLE_BASE = 'https://tiles.openfreemap.org/styles';
const LINES_ID = 'ubigo-cizgiler';
const DOTS_ID = 'ubigo-noktalar';
/** Adlarımızın altına görünmez simgeler konur; altlık kendi semt ve cadde yazısını oradan çeker. */
const BLOCKERS_ID = 'ubigo-yer-tutucu';
const BLOCKER_PX = 24;
const MAX_PINS = 120;
/** Bu yakınlıktan sonra adı sığmayan yer de simgesiyle görünür. */
const BARE_PIN_ZOOM = 16;
/** Bundan uzakta yazı yoktur, yalnız noktalar. Geniş alana yayılan listede ilk kadraj ölçüdür. */
const NAMES_MIN_ZOOM = 12;
const CITY_LABEL_MAX_ZOOM = 12;
const LAYOUT_INTERVAL_MS = 120;
/** Küçük noktaya parmakla da basılabilsin diye dokunuşun çevresine bakılır. */
const TAP_RADIUS_PX = 14;
/** Üstüne ad yazılmayan alanlar: harita düğmeleri, kaynak yazısı, açık kart, başlangıç noktası. */
const RESERVED_SELECTOR = '.maplibregl-ctrl, [data-map-card], [data-map-ref]';
const SAME_SPOT_KM = 0.012;
/** Seçili yerin kartı haritanın altında yaklaşık bu kadar yer kaplar. */
const CARD_HEIGHT_PX = 240;

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function isDarkTheme(): boolean {
  const theme = document.documentElement.dataset.theme;
  if (theme) return theme === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function styleUrl(): string {
  return `${STYLE_BASE}/${isDarkTheme() ? 'fiord' : 'liberty'}`;
}

/** Uzakta adlar seyrek durur, yakınlaştıkça sıklaşır. */
function spacingAt(zoom: number): number {
  if (zoom < 13) return 18;
  return zoom < 15 ? 10 : 4;
}

function dotRadiusAt(zoom: number): number {
  if (zoom <= 10) return 2.5;
  return zoom >= 16 ? 6 : 2.5 + ((zoom - 10) / 6) * 3.5;
}

function reservedBoxes(frame: HTMLElement): Box[] {
  const origin = frame.getBoundingClientRect();
  return [...frame.querySelectorAll(RESERVED_SELECTOR)].map((el) => {
    const r = el.getBoundingClientRect();
    return [
      r.left - origin.left - 4,
      r.top - origin.top - 4,
      r.right - origin.left + 4,
      r.bottom - origin.top + 4,
    ];
  });
}

/** Her alanı yan yana görünmez simgelerle doldurur. */
function blockersData(map: MapLibreMap, boxes: readonly Box[]) {
  const points: [number, number][] = [];
  for (const [left, top, right, bottom] of boxes) {
    const half = BLOCKER_PX / 2;
    for (let x = left + half; ; x += BLOCKER_PX) {
      const { lng, lat } = map.unproject([Math.min(x, right - half), (top + bottom) / 2]);
      points.push([lng, lat]);
      if (x >= right - half) break;
    }
  }
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'MultiPoint' as const, coordinates: points },
  };
}

function dotsData(items: readonly MapItem[]) {
  return {
    type: 'FeatureCollection' as const,
    features: items.map(({ id, name, kind, geo }) => ({
      type: 'Feature' as const,
      properties: { id, name, color: token(`--color-map-${kind}`) },
      geometry: { type: 'Point' as const, coordinates: [geo.lng, geo.lat] },
    })),
  };
}

/** Rota çizgisi ya da referans çevresinde `km` yarıçaplı halka. */
function linesData(center: Geo, km: number | null, route: readonly Geo[]) {
  const coords: [number, number][] = route.map((g) => [g.lng, g.lat]);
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
  items,
  refLocation,
  maxDistanceKm = null,
  favorites = [],
  onToggleFavorite,
  picker,
  connect = false,
}: PlacesMapProps) {
  const center = refLocation?.geo ?? ANKARA_CENTER;
  const hasRef = Boolean(refLocation?.isGps || refLocation?.isNeighborhood);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  const selected = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );
  const sameSpot = useMemo(
    () =>
      selected
        ? items.filter((i) => i !== selected && haversineKm(i.geo, selected.geo) < SAME_SPOT_KM)
        : [],
    [items, selected],
  );
  const kinds = useMemo(() => [...new Set(items.map((i) => i.kind))], [items]);

  const dots = useMemo(() => dotsData(items), [items]);
  const lines = useMemo(
    () => linesData(center, maxDistanceKm, connect ? items.map((i) => i.geo) : []),
    [center.lat, center.lng, maxDistanceKm, connect, items],
  );
  // Harita olayları bir kez bağlanır; güncel değerleri buradan okur.
  const live = useRef({ items, selected, picker, dots, lines });
  live.current = { items, selected, picker, dots, lines };
  const layoutRef = useRef<() => void>(() => undefined);
  const namesMinZoom = useRef(NAMES_MIN_ZOOM);
  /** Bir adın ya da başka noktanın altında kaldığı için çizilmeyen noktalar. */
  const hiddenDots = useRef(new Set<string>());

  // Harita bir kez kurulur; tema değişince yalnız stil değiştirilir.
  useEffect(() => {
    const container = containerRef.current;
    const frame = frameRef.current;
    if (!container || !frame) return;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: styleUrl(),
        center: [center.lng, center.lat],
        zoom: 12,
        // Alt kenarda seçili yerin kartı açılır; kaynak yazısı üste alınır.
        attributionControl: false,
        // Rota haritası sayfanın içindedir; kaydırırken parmak ya da tekerlek haritaya takılmaz.
        cooperativeGestures: connect,
        dragRotate: false,
        pitchWithRotate: false,
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': 'Yakınlaştırmak için Ctrl + fare tekerleği',
          'CooperativeGesturesHandler.MacHelpText': 'Yakınlaştırmak için ⌘ + kaydırma',
          'CooperativeGesturesHandler.MobileHelpText': 'Haritayı iki parmakla kaydır',
          'NavigationControl.ZoomIn': 'Yakınlaştır',
          'NavigationControl.ZoomOut': 'Uzaklaştır',
          'FullscreenControl.Enter': 'Tam ekran',
          'FullscreenControl.Exit': 'Tam ekrandan çık',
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
    const fullscreenControl = new FullscreenControl({ container: frame });
    fullscreenControl.on('fullscreenstart', () => setFullscreen(true));
    fullscreenControl.on('fullscreenend', () => setFullscreen(false));
    map.addControl(fullscreenControl, 'top-right');
    map.addControl(new AttributionControl({ compact: true }), 'top-left');

    map.on('click', (e) => {
      // İşaretçiye basınca olay haritaya da ulaşır; onu kendi düğmesi karşılar.
      const target = e.originalEvent.target as Element | null;
      if (target?.closest('[data-map-pin]')) return;
      let nearestId: string | null = null;
      let best = TAP_RADIUS_PX;
      for (const item of live.current.items) {
        if (hiddenDots.current.has(item.id)) continue;
        const p = map.project([item.geo.lng, item.geo.lat]);
        const d = Math.hypot(p.x - e.point.x, p.y - e.point.y);
        if (d < best) {
          best = d;
          nearestId = item.id;
        }
      }
      setSelectedId(nearestId);
      if (nearestId === null) {
        live.current.picker?.onPickPoint({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      }
    });

    map.on('moveend', () => {
      const b = map.getBounds();
      live.current.picker?.onViewChange({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
      });
    });

    // Fareyle küçük noktanın üstüne gelince adı görünür.
    const tip = document.createElement('div');
    tip.className =
      'map-label pointer-events-none z-10 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1';
    const tipMarker = new Marker({ element: tip, anchor: 'bottom', offset: [0, -8] });
    map.on('mousemove', DOTS_ID, (e) => {
      const feature = e.features?.[0];
      if (feature?.geometry.type !== 'Point' || feature.state['hidden']) return;
      const [lng, lat] = feature.geometry.coordinates;
      if (lng === undefined || lat === undefined) return;
      map.getCanvas().style.cursor = 'pointer';
      tip.textContent = String(feature.properties['name']);
      tipMarker.setLngLat([lng, lat]).addTo(map);
    });
    map.on('mouseleave', DOTS_ID, () => {
      map.getCanvas().style.cursor = '';
      tipMarker.remove();
    });

    map.on('style.load', () => {
      // Altlığın kendi dükkan simgeleri bizim yerlerle karışmasın; duraklar kalır.
      for (const layer of map.getStyle().layers) {
        if (
          'source-layer' in layer &&
          layer['source-layer'] === 'poi' &&
          layer.id !== 'poi_transit'
        ) {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
        }
        // Şehir adı sokak düzeyinde mekan adlarının üstüne binmesin.
        if (/^(label|place)_city/.test(layer.id)) {
          map.setLayerZoomRange(layer.id, layer.minzoom ?? 0, CITY_LABEL_MAX_ZOOM);
        }
      }
      map.addSource(LINES_ID, { type: 'geojson', data: live.current.lines });
      map.addLayer({
        id: LINES_ID,
        type: 'line',
        source: LINES_ID,
        paint: {
          'line-color': token('--color-accent'),
          'line-width': 2.5,
          'line-dasharray': [2, 1.5],
        },
      });
      map.addSource(DOTS_ID, { type: 'geojson', data: live.current.dots, promoteId: 'id' });
      // Semt ve cadde adları noktaların üstünde kalır, okunur.
      const firstLabelLayer = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      map.addLayer(
        {
          id: DOTS_ID,
          type: 'circle',
          source: DOTS_ID,
          paint: {
            'circle-color': ['get', 'color'],
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 16, 6],
            'circle-opacity': ['case', ['boolean', ['feature-state', 'hidden'], false], 0, 1],
            'circle-stroke-opacity': [
              'case',
              ['boolean', ['feature-state', 'hidden'], false],
              0,
              1,
            ],
            'circle-stroke-color': 'white',
            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 14, 1.5],
          },
        },
        firstLabelLayer,
      );
      map.addImage(BLOCKERS_ID, {
        width: BLOCKER_PX,
        height: BLOCKER_PX,
        data: new Uint8Array(BLOCKER_PX * BLOCKER_PX * 4),
      });
      map.addSource(BLOCKERS_ID, { type: 'geojson', data: blockersData(map, []) });
      map.addLayer({
        id: BLOCKERS_ID,
        type: 'symbol',
        source: BLOCKERS_ID,
        layout: { 'icon-image': BLOCKERS_ID, 'icon-allow-overlap': true, 'icon-padding': 4 },
      });
      // Yeni stilde nokta durumları sıfırdan başlar.
      hiddenDots.current.clear();
      layoutRef.current();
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

  // Simge ve adlar: harita oynadıkça yeniden yerleşir, yakınlaştıkça kendiliğinden açılır.
  useEffect(() => {
    const current = mapRef.current;
    if (!current) return;
    const map: MapLibreMap = current;
    const pins = new globalThis.Map<string, Pin>();
    const widths = new globalThis.Map<string, number>();

    function widthOf({ id, name }: MapItem): number {
      const known = widths.get(id);
      if (known !== undefined) return known;
      const width = measureLabel(name);
      widths.set(id, width);
      return width;
    }

    function hideDots(next: ReadonlySet<string>, seen: readonly MapItem[]) {
      const hasSource = map.getSource(DOTS_ID) !== undefined;
      for (const { id } of seen) {
        const hidden = next.has(id);
        if (hidden === hiddenDots.current.has(id)) continue;
        if (hidden) hiddenDots.current.add(id);
        else hiddenDots.current.delete(id);
        if (hasSource) map.setFeatureState({ source: DOTS_ID, id }, { hidden });
      }
    }

    function layout(settled = true) {
      const { clientWidth, clientHeight } = map.getContainer();
      const chosen = live.current.selected;
      const ordered = chosen ? [chosen, ...items.filter((i) => i.id !== chosen.id)] : items;
      const inView = ordered.flatMap((item) => {
        const { x, y } = map.project([item.geo.lng, item.geo.lat]);
        const outside = x < -10 || y < -10 || x > clientWidth + 10 || y > clientHeight + 10;
        return outside ? [] : [{ x, y, item }];
      });
      const zoom = map.getZoom();
      // Uzakta yalnız seçili yer adıyla kalır.
      const named = zoom >= namesMinZoom.current ? inView : inView.filter((p) => p.item === chosen);
      const { placed, taken } = layoutPins(
        named.map(({ x, y, item }) => ({ x, y, labelWidth: widthOf(item) })),
        {
          // Rota durağının numarası, adı sığmasa da görünür.
          allowBare: connect || zoom >= BARE_PIN_ZOOM,
          spacing: connect ? 4 : spacingAt(zoom),
          maxPins: MAX_PINS,
          width: clientWidth,
          reserved: frameRef.current ? reservedBoxes(frameRef.current) : [],
        },
      );

      const keep = new Set<string>();
      for (const { index, side } of placed) {
        const item = named[index]?.item;
        if (!item) continue;
        keep.add(item.id);
        let pin = pins.get(item.id);
        if (!pin) {
          pin = createPin(item, setSelectedId);
          pin.marker.addTo(map);
          pins.set(item.id, pin);
        }
        updatePin(pin, side, item.id === chosen?.id);
      }
      for (const [id, pin] of pins) {
        if (keep.has(id)) continue;
        pin.marker.remove();
        pins.delete(id);
      }

      const radius = dotRadiusAt(zoom);
      const visible = thinDots(
        inView.filter(({ x, y }) => !taken.some((box) => contains(box, x, y, radius + 2))),
        2 * radius + 2,
      );
      const shown = new Set(visible.map((p) => p.item.id));
      // Simgesi duran yerin noktası da gizlidir ama seçilebilir kalır: düğmesi vardır.
      hideDots(
        new Set(inView.filter((p) => !shown.has(p.item.id)).map((p) => p.item.id)),
        inView.map((p) => p.item),
      );
      if (settled) {
        const blockers = map.getSource(BLOCKERS_ID) as GeoJSONSource | undefined;
        blockers?.setData(blockersData(map, taken));
      }
    }
    const settle = () => layout();

    let timer = 0;
    function scheduleLayout() {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        layout(false);
      }, LAYOUT_INTERVAL_MS);
    }

    layoutRef.current = layout;
    layout();
    map.on('move', scheduleLayout);
    map.on('moveend', settle);
    map.on('resize', settle);

    return () => {
      window.clearTimeout(timer);
      map.off('move', scheduleLayout);
      map.off('moveend', settle);
      map.off('resize', settle);
      for (const pin of pins.values()) pin.marker.remove();
    };
  }, [items, connect]);

  // Kadraj: sonuçlar gerçekten değişince; seçim ekranında yalnız semt ya da konum değişince.
  const fitKey = picker?.fitKey ?? `${center.lat},${center.lng}|${items.map((i) => i.id).join()}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // Uzaktaki birkaç yer bütün haritayı küçültmesin; rotada her durak kadrajdadır.
    const limit = hasRef
      ? FIT_NEAR_REF
      : Math.min(FIT_NEAR_CENTER, Math.ceil(items.length * FIT_SHARE));
    const framed = connect
      ? items
      : [...items]
          .sort((a, b) => haversineKm(center, a.geo) - haversineKm(center, b.geo))
          .slice(0, limit);
    const bounds = new LngLatBounds();
    for (const { geo } of framed) bounds.extend([geo.lng, geo.lat]);
    if (hasRef) bounds.extend([center.lng, center.lat]);
    if (bounds.isEmpty()) return;
    const view = { padding: { top: 64, right: 56, bottom: 40, left: 40 }, maxZoom: 15 };
    const zoom = map.cameraForBounds(bounds, view)?.zoom ?? NAMES_MIN_ZOOM;
    namesMinZoom.current = Math.min(NAMES_MIN_ZOOM, zoom - 0.3);
    map.fitBounds(bounds, { ...view, animate: false });
  }, [fitKey, hasRef]);

  // Başlangıç noktası: semt, cihaz konumu ya da haritada dokunulan yer.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasRef) return;
    const el = document.createElement('div');
    el.setAttribute('role', 'img');
    el.dataset.mapRef = 'true';
    el.setAttribute('aria-label', `Referans: ${refLocation?.label ?? ''}`);
    el.className =
      'h-5 w-5 rounded-full border-4 border-white bg-blue-600 shadow-[0_0_0_6px_rgb(37_99_235/0.25)]';
    const marker = new Marker({ element: el }).setLngLat([center.lng, center.lat]).addTo(map);
    layoutRef.current();
    return () => {
      marker.remove();
    };
  }, [hasRef, center.lat, center.lng, refLocation?.label]);

  useEffect(() => {
    layoutRef.current();
    const map = mapRef.current;
    if (!map || !selected) return;
    // Seçilen yer alttaki kartın arkasında kalacaksa harita yukarı kayar.
    const point: [number, number] = [selected.geo.lng, selected.geo.lat];
    if (map.project(point).y > map.getContainer().clientHeight - CARD_HEIGHT_PX) {
      map.easeTo({ center: point, offset: [0, -CARD_HEIGHT_PX / 3] });
    }
  }, [selected?.id]);

  useEffect(() => {
    const map = mapRef.current;
    (map?.getSource(DOTS_ID) as GeoJSONSource | undefined)?.setData(dots);
    (map?.getSource(LINES_ID) as GeoJSONSource | undefined)?.setData(lines);
  }, [dots, lines]);

  return (
    <section
      aria-label="Etkileşimli Ankara mekan haritası"
      class="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-alt)]"
    >
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2.5 text-xs text-[var(--color-muted)]">
        <span class="font-semibold text-[var(--color-ink)]">
          {items.length.toLocaleString('tr-TR')} nokta haritada
        </span>
        <span>
          {picker
            ? 'Yakınlaştırdıkça adlar açılır. Boş bir yere dokun, en yakındakiler sıralansın.'
            : 'Yakınlaştırdıkça adlar açılır.'}
        </span>
        {kinds.length > 1 &&
          kinds.map((k) => (
            <span key={k} class="inline-flex items-center gap-1.5">
              <span
                class={`inline-block h-2.5 w-2.5 rounded-full ${KIND_COLOR_CLASS[k]}`}
                aria-hidden="true"
              />
              {MAP_KIND_LABELS[k]}
            </span>
          ))}
      </div>

      {failed && (
        <p class="p-6 text-sm text-[var(--color-ink)]">
          Bu tarayıcıda harita açılamıyor. Liste görünümünü kullanabilirsin.
        </p>
      )}
      <div ref={frameRef} class={failed ? 'hidden' : 'relative'}>
        <div
          ref={containerRef}
          class={fullscreen ? 'h-dvh w-full' : 'h-[60vh] min-h-80 w-full sm:h-[560px]'}
        />
        {selected && (
          <MapCard
            item={selected}
            sameSpot={sameSpot}
            isFavorite={favorites.includes(selected.id)}
            onToggleFavorite={onToggleFavorite}
            onSelect={setSelectedId}
          />
        )}
      </div>
    </section>
  );
}
