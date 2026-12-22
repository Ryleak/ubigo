import type { DaytripItem, ExplorePlace } from './data';
import {
  EVENT_TYPE_LABELS,
  formatEventDateParts,
  formatEventUntilTr,
  type EventItem,
} from './events';
import { formatDistance, type Geo } from './geo';
import { CATEGORY_LABELS } from './labels';
import { placeDetailHref } from './place-catalog';
import type { FilteredPlaceResult } from './places-filter';

export const MAP_KIND_LABELS = {
  yemek: 'Yemek',
  kahve: 'Kahve',
  gece: 'Gece',
  aktivite: 'Aktivite',
  gezi: 'Gezi',
  doga: 'Doğa',
  etkinlik: 'Etkinlik',
  sinema: 'Sinema',
} as const;

export type MapKind = keyof typeof MAP_KIND_LABELS;

/** Haritada gösterilen tek nokta; her sayfa kendi kaydını buna çevirir. */
export interface MapItem {
  /** Mekanlarda slug; favoriler bununla tutulur. */
  id: string;
  name: string;
  kind: MapKind;
  geo: Geo;
  /** Yol tarifi mekanın adıyla açılsın diye; bilinmiyorsa koordinat kullanılır. */
  address?: string;
  /** Kartın üst satırı: tür, semt, uzaklık. */
  meta: string;
  note?: string;
  href?: string;
  /** Noktada birden çok kayıt varsa (salondaki etkinlikler) tek tek bağlantılar. */
  links?: readonly { label: string; href: string }[];
  /** Rota durağında simge yerine sıra numarası yazılır. */
  order?: number;
}

const CATEGORY_KINDS: Record<string, MapKind> = {
  yemek: 'yemek',
  kahve: 'kahve',
  'gece-hayati': 'gece',
  aktivite: 'aktivite',
  etkinlik: 'etkinlik',
  sinema: 'sinema',
};

export function placeToMapItem(
  place: ExplorePlace,
  base: string,
  city: string,
  extras: readonly string[] = [],
): MapItem {
  return {
    id: place.slug,
    name: place.name,
    kind: CATEGORY_KINDS[place.category] ?? 'gezi',
    geo: place.geo,
    address: place.address,
    meta: [
      place.subcategories[0] ?? CATEGORY_LABELS[place.category] ?? place.category,
      place.neighborhoodLabel,
      ...extras,
    ].join(' · '),
    note: place.why ?? place.summary,
    href: placeDetailHref(base, city, place),
  };
}

export function resultToMapItem(
  { place, distanceKm, openStatus }: FilteredPlaceResult,
  base: string,
  city: string,
): MapItem {
  return placeToMapItem(place, base, city, [
    formatDistance(distanceKm),
    ...(openStatus.status === 'unknown' ? [] : [openStatus.label]),
  ]);
}

/** Aynı yerdeki etkinlikler tek noktada toplanır; kart günleri sırayla listeler. */
export function eventsToMapItems(events: readonly EventItem[], base: string): MapItem[] {
  const venues = new Map<string, { geo: Geo; list: EventItem[] }>();
  for (const ev of events) {
    const { geo, placeId } = ev.venue;
    if (!geo) continue;
    const key = placeId ?? `${geo.lat.toFixed(4)},${geo.lng.toFixed(4)}`;
    const venue = venues.get(key);
    if (venue) venue.list.push(ev);
    else venues.set(key, { geo, list: [ev] });
  }
  return [...venues].map(([key, { geo, list }]) => {
    const types = [...new Set(list.map((ev) => EVENT_TYPE_LABELS[ev.eventType]))].slice(0, 2);
    return {
      id: `etkinlik-${key}`,
      name: list[0]?.venue.name ?? '',
      kind: 'etkinlik',
      geo,
      meta: `${list.length} etkinlik · ${types.join(', ')}`,
      links: list.map((ev) => {
        const { day, month, time } = formatEventDateParts(ev.startsAt, ev.allDay);
        return {
          // Süren sergide başlangıç geçmişte kalır; bitişi yazılır.
          label: `${ev.allDay && ev.endsAt ? formatEventUntilTr(ev.endsAt) : [day, month, time].filter(Boolean).join(' ')} · ${ev.name}`,
          href: `${base}/ankara/etkinlik/${ev.slug}/`,
        };
      }),
    };
  });
}

export function daytripToMapItem(trip: DaytripItem): MapItem {
  return {
    id: trip.slug,
    name: trip.name,
    kind: 'doga',
    geo: trip.geo,
    meta: `${trip.region} · ${trip.distanceKm} km · yaklaşık ${trip.driveMin} dk`,
    note: trip.summary,
  };
}
