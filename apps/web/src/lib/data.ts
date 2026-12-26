import citiesRaw from '../../../../data/cities.json';
import { haversineKm, type Geo } from './geo';
import type { EventItem } from './events';
import { freshHighlights, type PlaceHighlights } from './highlights';
import { FIX_MENU_TAG, lowestFixMenuPrice, type PlaceOffer } from './offers';
import {
  getCinemaHallInfo,
  type CinemaHallInfo,
  type MovieItem,
  type MovieShowtime,
} from './movies';
import { EMPTY_MANIFEST, type CatalogManifest } from './place-catalog';
import { buildRouteMapsLegs, type RouteTheme, type RouteTravelMode } from './routes';
import type { WeatherForecastData } from './weather';

export type { Geo } from './geo';
export type { EventItem, EventSession, EventTicketLink, EventType } from './events';
export type {
  CinemaFormat,
  CinemaHallInfo,
  CinemaLanguage,
  MovieItem,
  MovieShowtime,
} from './movies';
export type { RouteMapsLeg, RouteTheme, RouteTravelMode } from './routes';
export type { WeatherForecastData, HourlyWeatherPoint } from './weather';

export interface CityMapDecorations {
  waterBodies: Array<{ id: string; points: Array<[number, number]> }>;
  arterials: Array<{ id: string; points: Array<[number, number]> }>;
}

export interface CityConfig {
  slug: string;
  name: string;
  tagline: string;
  heroLead: string;
  center: Geo;
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  biletixRegion: string;
  routesFile?: string;
  cinemaHalls: CinemaHallInfo[];
  mapDecorations?: CityMapDecorations;
  enabled: boolean;
}

export interface CityMetaData {
  city: string;
  displayName: string;
  updatedAt: string;
  counts: {
    places: number;
    activities: number;
    totalVenues: number;
    hiddenGems: number;
    events: number;
    movies: number;
    routes: number;
    daytrips: number;
  };
  sources: Array<{
    name: string;
    status: string;
    lastFetchedAt: string;
    itemCount: number;
  }>;
}

export interface CitySummary {
  slug: string;
  name: string;
  tagline: string;
  totalVenues: number;
  events: number;
  movies: number;
  routes: number;
}

export interface NeighborhoodItem {
  slug: string;
  name: string;
  district: string;
  geo: Geo;
  neighbors: string[];
  vibe: string;
}

export interface PlaceFeatures {
  outdoor?: boolean;
  parking?: boolean;
  kids?: boolean;
  pets?: boolean;
  alcohol?: boolean;
  lateNight?: boolean;
  wifi?: boolean;
  workFriendly?: boolean;
}

export interface PlaceSourceRef {
  source: string;
  externalId: string;
  url: string;
  fetchedAt: string;
}

export interface PlaceItem {
  id: string;
  city: string;
  kind: 'place' | 'activity' | 'sight';
  name: string;
  slug: string;
  category: string;
  subcategories: string[];
  summary: string;
  district: string;
  neighborhood: string;
  neighborhoodLabel: string;
  address: string;
  geo: Geo;
  priceLevel: 1 | 2 | 3 | 4;
  openingHours?: string;
  editorNote?: string;
  score: number;
  badges: string[];
  tags: string[];
  features?: PlaceFeatures;
  firstSeen: string;
  updatedAt?: string;
  verified?: boolean;
  sources?: PlaceSourceRef[];
  links: {
    googleMaps: string;
    website?: string;
    instagram?: string;
    menu?: string;
  };
  offers?: PlaceOffer[];
  highlights?: PlaceHighlights;
}

export interface ExplorePlace {
  id: string;
  slug: string;
  name: string;
  category: string;
  subcategories: string[];
  summary: string;
  district: string;
  neighborhood: string;
  neighborhoodLabel: string;
  address: string;
  geo: Geo;
  priceLevel: 1 | 2 | 3 | 4;
  openingHours?: string;
  score: number;
  badges: string[];
  tags: string[];
  firstSeen: string;
  googleMaps: string;
  /** OSM geniş kataloğundan (istemcide tembel yüklenen) kayıt; statik detay sayfası yoktur. */
  catalog?: boolean;
  /** Kaydın bulunduğu katalog shard dosyası (detay sayfası için). */
  shard?: string;
  kind?: 'place' | 'activity' | 'sight';
  website?: string;
  instagram?: string;
  osmId?: string;
  /** En düşük fix menü fiyatı (kişi başı, TL). */
  fixMenuFrom?: number;
  /** Öne çıkan lezzetler; kartta ve aramada kullanılır. */
  dishes?: string[];
  /** Neden gitmeli; varsa kartta özetin yerine yazılır. */
  why?: string;
  /** Bilgisayar/ders çalışmaya uygunluk (arama ve filtreler için). */
  workFriendly?: boolean;
}

export interface RouteStopItem {
  order: number;
  name: string;
  placeId?: string;
  geo: Geo;
  stayMin: number;
  tip: string;
  costNote?: string;
}

export interface RouteItem {
  id: string;
  name: string;
  slug: string;
  subtitle: string;
  theme: RouteTheme;
  durationMin: number;
  mode: RouteTravelMode;
  bestTime: string;
  guestFriendly: boolean;
  tags?: string[];
  stops: RouteStopItem[];
}

export type DaytripSeason = 'ilkbahar' | 'yaz' | 'sonbahar' | 'kis';

export interface DaytripItem {
  id: string;
  name: string;
  slug: string;
  region: string;
  summary: string;
  geo: Geo;
  distanceKm: number;
  driveMin: number;
  bestSeasons: DaytripSeason[];
  whatToEat: string[];
  whatToDo: string[];
  tags?: string[];
  camp?: DaytripCampInfo;
  links: {
    googleMaps: string;
    trailUrl?: string;
    transitUrl?: string;
    officialUrl?: string;
  };
}

export type DaytripCampType = 'resmi-kamp' | 'karavan' | 'dogal-kamp' | 'glamping' | 'bungalov';
export type DaytripCampFee = 'ucretsiz' | 'dusuk' | 'orta' | 'yuksek' | 'bilinmiyor';
export type DaytripAmenityStatus = 'var' | 'yok' | 'bilinmiyor';

export interface DaytripCampInfo {
  types: DaytripCampType[];
  fee: DaytripCampFee;
  amenities: {
    water: DaytripAmenityStatus;
    electricity: DaytripAmenityStatus;
    shower: DaytripAmenityStatus;
    wc: DaytripAmenityStatus;
  };
  reservation: 'gerekmez' | 'onerilir' | 'zorunlu' | 'izin-gerekli' | 'bilinmiyor';
  dogs: 'uygun' | 'tasmali' | 'uygun-degil' | 'bilinmiyor';
  operator?: string;
  notes?: string[];
}

export interface ArchivedEventMonth {
  monthKey: string;
  events: EventItem[];
}

export interface CityBundle {
  config: CityConfig;
  neighborhoods: NeighborhoodItem[];
  places: PlaceItem[];
  routes: RouteItem[];
  daytrips: DaytripItem[];
  events: EventItem[];
  archivedEvents: ArchivedEventMonth[];
  movies: MovieItem[];
  weather: WeatherForecastData;
  meta: CityMetaData;
  catalogManifest: CatalogManifest;
}

const neighborhoodsModules = import.meta.glob('../../../../data/*/neighborhoods.json', {
  eager: true,
}) as Record<string, { default: NeighborhoodItem[] }>;
const placesModules = import.meta.glob('../../../../data/*/places/all.json', {
  eager: true,
}) as Record<string, { default: Array<PlaceItem & { status?: string }> }>;
const catalogManifestModules = import.meta.glob('../../../../data/*/places/explore/manifest.json', {
  eager: true,
}) as Record<string, { default: CatalogManifest }>;
const routesModules = import.meta.glob('../../../../data/*/routes/*.json', {
  eager: true,
}) as Record<string, { default: RouteItem[] }>;
const daytripsModules = import.meta.glob('../../../../data/*/curated/daytrips.json', {
  eager: true,
}) as Record<string, { default: DaytripItem[] }>;
const eventsModules = import.meta.glob('../../../../data/*/events/current.json', {
  eager: true,
}) as Record<string, { default: EventItem[] }>;
const archiveModules = import.meta.glob('../../../../data/*/events/archive/*.json', {
  eager: true,
}) as Record<string, { default: EventItem[] }>;
const moviesModules = import.meta.glob('../../../../data/*/movies/current.json', {
  eager: true,
}) as Record<string, { default: MovieItem[] }>;
const weatherModules = import.meta.glob('../../../../data/*/weather.json', {
  eager: true,
}) as Record<string, { default: WeatherForecastData }>;
const metaModules = import.meta.glob('../../../../data/*/meta.json', {
  eager: true,
}) as Record<string, { default: CityMetaData }>;
function findCityModule<T>(
  modules: Record<string, { default: T }>,
  citySlug: string,
  suffix?: string,
): T | undefined {
  const needle = `/data/${citySlug}/`;
  for (const [key, mod] of Object.entries(modules)) {
    const normalizedKey = key.replace(/\\/g, '/');
    if (!normalizedKey.includes(needle)) continue;
    if (suffix && !normalizedKey.endsWith(suffix)) continue;
    return mod.default;
  }
  return undefined;
}

const cityRegistry = citiesRaw as { defaultCity: string; cities: CityConfig[] };
const enabledCities: CityConfig[] = cityRegistry.cities.filter((c) => c.enabled);

const AUTOMATED_SOURCES = new Set(['osm-overpass', 'foursquare']);

/** Kürasyon/topluluk/forum kaynaklı ya da editör onaylı kayıt mı? (OSM-yalnız değil) */
export function isFeaturedPlaceItem(place: PlaceItem): boolean {
  if (place.verified) return true;
  const sources = place.sources ?? [];
  if (sources.length === 0) return true;
  return sources.some((s) => !AUTOMATED_SOURCES.has(s.source));
}

function loadCityBundle(config: CityConfig): CityBundle {
  const slug = config.slug;
  const routesSuffix = `/routes/${config.routesFile ?? `${slug}-routes.json`}`;
  const neighborhoods = findCityModule(neighborhoodsModules, slug) ?? [];
  const rawPlaces = findCityModule(placesModules, slug) ?? [];
  // Öne çıkan (kürasyon/topluluk) kayıtlar derleme zamanında sayfalara gömülür; OSM geniş
  // kataloğu istemcide shard'lardan tembel yüklenir (bkz. `place-catalog.ts`).
  const places = rawPlaces.filter((p) => p.status !== 'closed' && isFeaturedPlaceItem(p));
  const catalogManifest = findCityModule(catalogManifestModules, slug) ?? EMPTY_MANIFEST;
  const routes =
    findCityModule(routesModules, slug, routesSuffix) ?? findCityModule(routesModules, slug) ?? [];
  const daytrips = findCityModule(daytripsModules, slug) ?? [];
  // Bar ve kulüpteki konser kaynağında yalnız "konser" yazar; mekanından gece etkinliği olduğu anlaşılır.
  const nightVenues = new Set(places.filter((p) => p.category === 'gece-hayati').map((p) => p.id));
  const events = (findCityModule(eventsModules, slug) ?? [])
    .filter((e) => e.status === 'active')
    .map((e) =>
      e.venue.placeId && nightVenues.has(e.venue.placeId) && !e.tags.includes('gece-acik')
        ? { ...e, tags: [...e.tags, 'gece-acik'] }
        : e,
    );
  const movies = (findCityModule(moviesModules, slug) ?? []).filter((m) => m.status === 'active');
  const weather = findCityModule(weatherModules, slug) ?? {
    city: slug,
    fetchedAt: '2026-12-08T00:00:00.000Z',
    source: 'met-norway',
    hourly: [],
  };
  const meta = findCityModule(metaModules, slug) ?? {
    city: slug,
    displayName: config.name,
    updatedAt: '2026-12-08T00:00:00.000Z',
    counts: {
      places: places.length,
      activities: 0,
      totalVenues: places.length,
      hiddenGems: 0,
      events: events.length,
      movies: movies.length,
      routes: routes.length,
      daytrips: daytrips.length,
    },
    sources: [],
  };

  const archivedEvents: ArchivedEventMonth[] = [];
  const archiveNeedle = `/data/${slug}/events/archive/`;
  for (const [filePath, mod] of Object.entries(archiveModules)) {
    const norm = filePath.replace(/\\/g, '/');
    if (!norm.includes(archiveNeedle)) continue;
    const match = /(\d{4}-\d{2})\.json$/.exec(norm);
    const monthKey = match?.[1];
    if (!monthKey) continue;
    // `stale`: kaynağından kaldırılmış (iptal) kayıt; arşiv sayfasında gösterilmez
    const list = (Array.isArray(mod.default) ? mod.default : []).filter(
      (e) => e.status !== 'stale',
    );
    archivedEvents.push({
      monthKey,
      events: [...list].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)),
    });
  }
  archivedEvents.sort((a, b) => b.monthKey.localeCompare(a.monthKey));

  return {
    config,
    neighborhoods,
    places,
    routes,
    daytrips,
    events,
    archivedEvents,
    movies,
    weather,
    meta,
    catalogManifest,
  };
}

const bundleMap = new Map<string, CityBundle>();
for (const cfg of enabledCities) {
  bundleMap.set(cfg.slug, loadCityBundle(cfg));
}

export function getDefaultCitySlug(): string {
  return cityRegistry.defaultCity;
}

export function getEnabledCities(): CityConfig[] {
  return enabledCities;
}

export function getCityBundles(): CityBundle[] {
  return enabledCities.map((c) => getCityBundle(c.slug));
}

export function getCityBundle(citySlug: string): CityBundle {
  const found = bundleMap.get(citySlug);
  if (found) return found;
  const fallback = bundleMap.get(cityRegistry.defaultCity);
  if (!fallback) {
    throw new Error(`Varsayılan şehir verisi yüklenemedi: ${cityRegistry.defaultCity}`);
  }
  return fallback;
}

export function getCitySummaries(): CitySummary[] {
  return getCityBundles().map((b) => ({
    slug: b.config.slug,
    name: b.config.name,
    tagline: b.config.tagline,
    totalVenues: b.meta.counts.totalVenues,
    events: b.events.length,
    movies: b.movies.length,
    routes: b.routes.length,
  }));
}

const defaultAnkara = getCityBundle('ankara');

export const ankaraNeighborhoods = defaultAnkara.neighborhoods;
export const ankaraPlaces = defaultAnkara.places;
export const ankaraRoutes = defaultAnkara.routes;
export const ankaraDaytrips = defaultAnkara.daytrips;
export const ankaraEvents = defaultAnkara.events;
export const ankaraMovies = defaultAnkara.movies;
export const ankaraWeather = defaultAnkara.weather;
export const ankaraMeta = defaultAnkara.meta;
export const ankaraCatalogManifest = defaultAnkara.catalogManifest;

/** Loads archived Ankara events grouped by `YYYY-MM` descending. */
export function getAnkaraArchivedEvents(): ArchivedEventMonth[] {
  return defaultAnkara.archivedEvents;
}

/** Returns chronological upcoming events hosted at a specific `placeId`. */
export function getEventsForVenue(
  placeId: string,
  events: readonly EventItem[] = ankaraEvents,
): EventItem[] {
  return events
    .filter((ev) => ev.venue.placeId === placeId)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

export interface CinemaVenueShowtimeEntry {
  movie: MovieItem;
  showtime: MovieShowtime;
}

/** Returns chronological movie showtimes hosted at a specific cinema `placeId`. */
export function getMoviesForCinemaVenue(
  placeId: string,
  movies: readonly MovieItem[] = ankaraMovies,
): CinemaVenueShowtimeEntry[] {
  const entries: CinemaVenueShowtimeEntry[] = [];
  for (const movie of movies) {
    for (const showtime of movie.showtimes) {
      if (showtime.cinemaId === placeId) {
        entries.push({ movie, showtime });
      }
    }
  }
  return entries.sort((a, b) => Date.parse(a.showtime.startsAt) - Date.parse(b.showtime.startsAt));
}

/** Returns nearest dining/coffee spots near a cinema hall's neighborhood or Ubigo venue location. */
export function getNearbyDiningForCinema(
  cinemaId: string,
  limit = 3,
  places: readonly PlaceItem[] = ankaraPlaces,
  neighborhoods: readonly NeighborhoodItem[] = ankaraNeighborhoods,
  cinemaHalls?: readonly CinemaHallInfo[],
): Array<{ place: PlaceItem; distKm: number }> {
  const matchedPlace = places.find((p) => p.id === cinemaId);
  const hallInfo = getCinemaHallInfo(cinemaId, cinemaHalls);
  const nbGeo = hallInfo
    ? neighborhoods.find((n) => n.slug === hallInfo.neighborhood)?.geo
    : undefined;
  const origin = matchedPlace?.geo ?? nbGeo;
  if (!origin) return [];

  return places
    .filter((p) => (p.category === 'yemek' || p.category === 'kahve') && p.id !== cinemaId)
    .map((place) => ({
      place,
      distKm: haversineKm(origin, place.geo),
    }))
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, limit);
}

/** Returns nearest dining/coffee spots (`yemek` or `kahve`) for "Etkinlik öncesi yakında yemek". */
export function getNearbyDiningForEvent(
  event: EventItem,
  limit = 4,
  places: readonly PlaceItem[] = ankaraPlaces,
  neighborhoods: readonly NeighborhoodItem[] = ankaraNeighborhoods,
): Array<{ place: PlaceItem; distKm: number }> {
  const nbFallback = neighborhoods.find((n) => n.slug === event.venue.neighborhood)?.geo;
  const origin = event.venue.geo ?? nbFallback;
  if (!origin) return [];

  return places
    .filter(
      (p) => (p.category === 'yemek' || p.category === 'kahve') && p.id !== event.venue.placeId,
    )
    .map((place) => ({
      place,
      distKm: haversineKm(origin, place.geo),
    }))
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, limit);
}

export interface PlanPlace extends ExplorePlace {
  features?: PlaceFeatures;
  website?: string;
}

/** Converts a full PlaceItem into a lightweight payload for interactive discovery. */
export function toExplorePlace(place: PlaceItem): ExplorePlace {
  const fixMenuFrom = lowestFixMenuPrice(place.offers);
  const highlights = freshHighlights(place.highlights);
  return {
    id: place.id,
    slug: place.slug,
    name: place.name,
    category: place.category,
    subcategories: place.subcategories,
    summary: place.summary,
    district: place.district,
    neighborhood: place.neighborhood,
    neighborhoodLabel: place.neighborhoodLabel,
    address: place.address,
    geo: place.geo,
    priceLevel: place.priceLevel,
    ...(place.openingHours ? { openingHours: place.openingHours } : {}),
    score: place.score,
    badges: place.badges,
    tags: fixMenuFrom === undefined ? place.tags : [...place.tags, FIX_MENU_TAG],
    ...(fixMenuFrom === undefined ? {} : { fixMenuFrom }),
    ...(highlights ? { why: highlights.why } : {}),
    ...(highlights?.dishes.length ? { dishes: highlights.dishes } : {}),
    ...(place.features?.workFriendly ? { workFriendly: true } : {}),
    firstSeen: place.firstSeen,
    googleMaps: place.links.googleMaps,
  };
}

/** Converts a full PlaceItem into a lightweight payload for the Plan Wizard. */
export function toPlanPlace(place: PlaceItem): PlanPlace {
  return {
    ...toExplorePlace(place),
    ...(place.features ? { features: place.features } : {}),
    ...(place.links.website ? { website: place.links.website } : {}),
  };
}

export {
  BADGE_LABELS,
  CATEGORY_LABELS,
  FEATURE_LABELS,
  MOOD_LABELS,
  SEASON_LABELS,
  TRAVEL_MODE_LABELS,
  formatDuration,
  formatPriceLevel,
  isPlaceNew,
} from './labels';

export function buildDirectionsUrl(geo: Geo): string {
  const params = new URLSearchParams({
    api: '1',
    destination: `${geo.lat},${geo.lng}`,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildRouteMapsUrl(route: RouteItem): string {
  const legs = buildRouteMapsLegs(route.stops, route.mode);
  return legs[0]?.googleMapsUrl ?? 'https://www.google.com/maps';
}
