/** Adın işarete göre yeri. */
export type LabelSide = 'sag' | 'sol' | 'alt';

export type Box = readonly [left: number, top: number, right: number, bottom: number];

export interface PinPoint {
  /** İşaretin ekrandaki merkezi (piksel). */
  x: number;
  y: number;
  /** Adın piksel genişliği. */
  labelWidth: number;
}

export interface PlacedPin {
  index: number;
  /** Ad sığmadıysa boştur; işaret yalnız simgesiyle görünür. */
  side: LabelSide | null;
}

export interface LayoutOptions {
  /** Adı sığmayan yer de simgesiyle gösterilsin mi; değilse küçük nokta kalır. */
  allowBare: boolean;
  /** İki işaret ya da ad arasında kalacak en az boşluk (piksel). */
  spacing: number;
  maxPins: number;
  /** Harita genişliği; kenardan taşıp kesilecek ad yazılmaz. */
  width: number;
  /** Harita düğmeleri ve açık kart gibi dolu alanlar. */
  reserved?: readonly Box[];
}

export interface PinLayout {
  placed: PlacedPin[];
  /** Yerleşenlerin kapladığı alanlar; altlarında kalan noktalar gizlenir. */
  taken: Box[];
}

const PIN_HALF = 14;
const LABEL_HEIGHT = 18;
const GAP = 4;
const SIDES: readonly LabelSide[] = ['sag', 'sol', 'alt'];

function overlaps(a: Box, b: Box, spacing: number): boolean {
  return (
    a[0] < b[2] + spacing && b[0] < a[2] + spacing && a[1] < b[3] + spacing && b[1] < a[3] + spacing
  );
}

export function contains(box: Box, x: number, y: number, margin = 0): boolean {
  return x > box[0] - margin && x < box[2] + margin && y > box[1] - margin && y < box[3] + margin;
}

/** Üst üste binen noktalardan listede önde olanı bırakır; ötekiler yakınlaştıkça ayrışır. */
export function thinDots<T extends { x: number; y: number }>(
  points: readonly T[],
  minDistance: number,
): T[] {
  const grid = new Map<string, T[]>();
  return points.filter((p) => {
    const cx = Math.floor(p.x / minDistance);
    const cy = Math.floor(p.y / minDistance);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const near = grid.get(`${cx + dx}:${cy + dy}`) ?? [];
        if (near.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < minDistance)) return false;
      }
    }
    const key = `${cx}:${cy}`;
    grid.set(key, [...(grid.get(key) ?? []), p]);
    return true;
  });
}

function labelBox({ x, y, labelWidth }: PinPoint, side: LabelSide): Box {
  if (side === 'alt') {
    const top = y + PIN_HALF;
    return [x - labelWidth / 2, top, x + labelWidth / 2, top + LABEL_HEIGHT];
  }
  const near = PIN_HALF + GAP;
  const half = LABEL_HEIGHT / 2;
  return side === 'sag'
    ? [x + near, y - half, x + near + labelWidth, y + half]
    : [x - near - labelWidth, y - half, x - near, y + half];
}

/**
 * Hangi yerlerin simge ve adla yazılacağını seçer: listede önde olan önce yerleşir,
 * hiçbir işaret ya da ad ötekinin üstüne binmez. Yakınlaştıkça yer açılır, daha çok ad sığar.
 */
export function layoutPins(points: readonly PinPoint[], options: LayoutOptions): PinLayout {
  const { allowBare, spacing, maxPins, width, reserved = [] } = options;
  const taken: Box[] = [];
  const placed: PlacedPin[] = [];
  const isFree = (box: Box) =>
    box[0] >= 0 &&
    box[2] <= width &&
    !reserved.some((other) => overlaps(box, other, 0)) &&
    !taken.some((other) => overlaps(box, other, spacing));

  for (const [index, point] of points.entries()) {
    if (placed.length >= maxPins) break;
    const { x, y } = point;
    const pin: Box = [x - PIN_HALF, y - PIN_HALF, x + PIN_HALF, y + PIN_HALF];
    if (!isFree(pin)) continue;
    const side = SIDES.find((s) => isFree(labelBox(point, s))) ?? null;
    if (side === null && !allowBare) continue;
    taken.push(pin);
    if (side) taken.push(labelBox(point, side));
    placed.push({ index, side });
  }
  return { placed, taken };
}
