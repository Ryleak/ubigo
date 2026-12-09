import { encodeRgbaPng } from './png';

function blendChannel(bg: number, fg: number, alpha: number): number {
  return Math.round(bg * (1 - alpha) + fg * alpha);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothCoverage(signedDist: number): number {
  return clamp01(0.5 - signedDist);
}

/** Signed distance to an axis-aligned rounded rectangle centered at (cx, cy). */
function sdRoundedBox(
  px: number,
  py: number,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  radius: number,
): number {
  const qx = Math.abs(px - cx) - halfW + radius;
  const qy = Math.abs(py - cy) - halfH + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

/** Signed distance to a triangle with vertices a, b, c. */
function sdTriangle(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number {
  const e0x = bx - ax;
  const e0y = by - ay;
  const e1x = cx - bx;
  const e1y = cy - by;
  const e2x = ax - cx;
  const e2y = ay - cy;

  const v0x = px - ax;
  const v0y = py - ay;
  const v1x = px - bx;
  const v1y = py - by;
  const v2x = px - cx;
  const v2y = py - cy;

  const t0 = clamp01((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y));
  const t1 = clamp01((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y));
  const t2 = clamp01((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y));

  const pq0x = v0x - e0x * t0;
  const pq0y = v0y - e0y * t0;
  const pq1x = v1x - e1x * t1;
  const pq1y = v1y - e1y * t1;
  const pq2x = v2x - e2x * t2;
  const pq2y = v2y - e2y * t2;

  const s = Math.sign(e0x * e2y - e0y * e2x);
  const d0 = pq0x * pq0x + pq0y * pq0y;
  const d1 = pq1x * pq1x + pq1y * pq1y;
  const d2 = pq2x * pq2x + pq2y * pq2y;

  const s0 = s * (v0x * e0y - v0y * e0x);
  const s1 = s * (v1x * e1y - v1y * e1x);
  const s2 = s * (v2x * e2y - v2y * e2x);

  const minD = Math.min(d0, d1, d2);
  const minS = Math.min(s0, s1, s2);
  return -Math.sqrt(minD) * Math.sign(minS);
}

/**
 * Generates an anti-aliased RGBA PNG of Ubigo's brand pin icon at any square size.
 * `maskable` fills the full square background and keeps the pin within the 66% safe zone.
 */
export function renderUbigoIconPng(size: number, options: { maskable?: boolean } = {}): Uint8Array {
  const maskable = options.maskable ?? false;
  const rgba = new Uint8Array(size * size * 4);

  const bgR = 0xc9;
  const bgG = 0x4e;
  const bgB = 0x1f;
  const fgR = 0xfa;
  const fgG = 0xf8;
  const fgB = 0xf5;

  const scale = maskable ? (size / 64) * 0.72 : size / 64;
  const offset = (size - 64 * scale) / 2;

  const pinCx = 32 * scale + offset;
  const pinCy = 28 * scale + offset;
  const pinOuterR = 15 * scale;
  const pinInnerR = 6 * scale;

  const triAx = (32 - 13.6) * scale + offset;
  const triAy = 34 * scale + offset;
  const triBx = (32 + 13.6) * scale + offset;
  const triBy = 34 * scale + offset;
  const triCx = 32 * scale + offset;
  const triCy = 52.5 * scale + offset;

  const boxRadius = size * 0.25;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const bgCov = maskable
        ? 1
        : smoothCoverage(sdRoundedBox(x, y, size / 2, size / 2, size / 2, size / 2, boxRadius));

      if (bgCov <= 0) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      const dCircle = Math.hypot(x - pinCx, y - pinCy) - pinOuterR;
      const dTri = sdTriangle(x, y, triAx, triAy, triBx, triBy, triCx, triCy);
      const dPinOuter = Math.min(dCircle, dTri);
      const dHole = pinInnerR - Math.hypot(x - pinCx, y - pinCy);
      const dPin = Math.max(dPinOuter, dHole);

      const fgCov = smoothCoverage(dPin);
      rgba[idx] = blendChannel(bgR, fgR, fgCov);
      rgba[idx + 1] = blendChannel(bgG, fgG, fgCov);
      rgba[idx + 2] = blendChannel(bgB, fgB, fgCov);
      rgba[idx + 3] = Math.round(255 * bgCov);
    }
  }

  return encodeRgbaPng(size, size, rgba);
}
