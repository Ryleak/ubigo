import { Marker } from 'maplibre-gl';
import type { MapItem, MapKind } from './map-items';
import type { LabelSide } from './map-layout';

export const KIND_COLOR_CLASS: Record<MapKind, string> = {
  yemek: 'bg-[var(--color-map-yemek)]',
  kahve: 'bg-[var(--color-map-kahve)]',
  gece: 'bg-[var(--color-map-gece)]',
  aktivite: 'bg-[var(--color-map-aktivite)]',
  gezi: 'bg-[var(--color-map-gezi)]',
  doga: 'bg-[var(--color-map-doga)]',
  etkinlik: 'bg-[var(--color-map-etkinlik)]',
  sinema: 'bg-[var(--color-map-sinema)]',
};

/** 20×20 çizgi simgeler: çatal bıçak, fincan, kadeh, ağırlık, müze, dağ, nota, film. */
const KIND_ICON: Record<MapKind, string> = {
  yemek: 'M6 3v5a2 2 0 0 0 4 0V3M8 3v14M14 17V3c-2 1-3 4-3 7h3',
  kahve: 'M4 7h10v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM14 8h1a2 2 0 0 1 0 5h-1M7 3v1.5M11 3v1.5',
  gece: 'M4 4h12l-6 7zM10 11v6M7 17h6',
  aktivite: 'M3 8v4M6 6v8M14 6v8M17 8v4M6 10h8',
  gezi: 'M3 8l7-4 7 4zM5 8v7M10 8v7M15 8v7M3 16h14',
  doga: 'M2 16l5.5-9 3.5 5.5L13 10l5 6zM14.5 6.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  etkinlik: 'M8 15V5l8-2v10M8 15a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM16 13a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  sinema: 'M3 5h14v10H3zM7 5v10M13 5v10M3 10h4M13 10h4',
};

const LABEL_SIDE_CLASS: Record<LabelSide, string> = {
  sag: 'left-full ml-1',
  sol: 'right-full mr-1',
  alt: 'top-full left-1/2 -translate-x-1/2',
};

const SVG_NS = 'http://www.w3.org/2000/svg';
/** `max-w-44` ile aynı; daha uzun ad üç noktayla kısalır. */
const LABEL_MAX_PX = 176;

export interface Pin {
  marker: Marker;
  el: HTMLButtonElement;
  label: HTMLSpanElement;
}

let measureContext: CanvasRenderingContext2D | null = null;

/** `.map-label` yazı stiliyle adın piksel genişliği. */
export function measureLabel(text: string): number {
  measureContext ??= document.createElement('canvas').getContext('2d');
  if (!measureContext) return Math.min(LABEL_MAX_PX, text.length * 7);
  measureContext.font = `600 13px ${getComputedStyle(document.body).fontFamily}`;
  return Math.min(LABEL_MAX_PX, Math.ceil(measureContext.measureText(text).width) + 4);
}

function kindIcon(kind: MapKind): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'h-4 w-4');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', KIND_ICON[kind]);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.8');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

/** Simge ve ad tek düğmedir: ada basmak da yeri açar. */
export function createPin(item: MapItem, onSelect: (id: string) => void): Pin {
  const el = document.createElement('button');
  el.type = 'button';
  el.dataset.mapPin = 'true';
  // Etiket görünen metinle başlar: durak numarası, ad.
  const number = item.order === undefined ? '' : `${item.order} `;
  el.setAttribute('aria-label', `${number}${item.name}, ${item.meta}`);
  el.className = 'group flex h-7 w-7 cursor-pointer items-center justify-center rounded-full';
  const dot = document.createElement('span');
  dot.className = `flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white shadow group-aria-pressed:ring-2 group-aria-pressed:ring-[var(--color-ink)] ${KIND_COLOR_CLASS[item.kind]}`;
  dot.append(item.order === undefined ? kindIcon(item.kind) : String(item.order));
  const label = document.createElement('span');
  label.textContent = item.name;
  el.append(dot, ' ', label);
  el.addEventListener('click', () => onSelect(item.id));
  const marker = new Marker({ element: el }).setLngLat([item.geo.lng, item.geo.lat]);
  return { marker, el, label };
}

export function updatePin({ el, label }: Pin, side: LabelSide | null, selected: boolean): void {
  label.className = side
    ? `map-label absolute max-w-44 truncate ${LABEL_SIDE_CLASS[side]}`
    : 'hidden';
  el.setAttribute('aria-pressed', String(selected));
  el.style.zIndex = selected ? '1' : '';
}
