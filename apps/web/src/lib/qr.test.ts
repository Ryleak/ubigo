import { describe, expect, it } from 'vitest';
import { generateQrCode, gfMultiply } from './qr';

function hasFinderAt(modules: readonly (readonly boolean[])[], top: number, left: number): boolean {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const dist = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      const expected = dist !== 2;
      if (modules[top + r]?.[left + c] !== expected) return false;
    }
  }
  return true;
}

function readFormatBits(modules: readonly (readonly boolean[])[]): number {
  let bits = 0;
  for (let i = 0; i < 15; i += 1) {
    const val =
      i < 6
        ? (modules[i]?.[8] ?? false)
        : i < 8
          ? (modules[i + 1]?.[8] ?? false)
          : (modules[8]?.[14 - i] ?? false);
    if (val) bits |= 1 << i;
  }
  return bits ^ 0x5412;
}

function isFunctionCell(
  size: number,
  version: number,
  r: number,
  c: number,
  alignmentCoords: readonly number[],
): boolean {
  // Finder + separator
  if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) return true;
  // Timing
  if (r === 6 || c === 6) return true;
  // Version info
  if (version >= 7 && ((r < 6 && c >= size - 11) || (c < 6 && r >= size - 11))) return true;
  // Alignment patterns
  for (const ar of alignmentCoords) {
    for (const ac of alignmentCoords) {
      const overlapsFinder =
        (ar <= 8 && ac <= 8) || (ar <= 8 && ac >= size - 9) || (ar >= size - 9 && ac <= 8);
      if (!overlapsFinder && Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2) {
        return true;
      }
    }
  }
  return false;
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

/** Verifies BCH(15,5) check bits and decodes unmasked UTF-8 byte mode payload directly from matrix. */
function decodeBytePayloadFromMatrix(
  modules: readonly (readonly boolean[])[],
  version: number,
  alignmentCoords: readonly number[],
  totalCodewords: number,
): string {
  const size = modules.length;
  const unmaskedFormat = readFormatBits(modules);
  const data5 = unmaskedFormat >>> 10;
  let rem = data5;
  for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  expect(((data5 << 10) | rem) === unmaskedFormat).toBe(true);

  const mask = data5 & 0b111;
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (isFunctionCell(size, version, r, c, alignmentCoords)) continue;
        const raw = modules[r]?.[c] ?? false;
        const val = maskBit(mask, r, c) ? !raw : raw;
        bits.push(val ? 1 : 0);
      }
    }
  }

  expect(bits.length).toBeGreaterThanOrEqual(totalCodewords * 8);
  const readInt = (offset: number, width: number): number => {
    let out = 0;
    for (let i = 0; i < width; i += 1) {
      out = (out << 1) | (bits[offset + i] ?? 0);
    }
    return out;
  };

  const mode = readInt(0, 4);
  expect(mode).toBe(0b0100);
  const countWidth = version >= 10 ? 16 : 8;
  const byteLen = readInt(4, countWidth);
  const out = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i += 1) {
    out[i] = readInt(4 + countWidth + i * 8, 8);
  }
  return new TextDecoder().decode(out);
}

describe('generateQrCode — pure local SVG QR encoder', () => {
  it('satisfies GF(256) identity, commutativity & 0x11d polynomial properties', () => {
    expect(gfMultiply(0, 99)).toBe(0);
    expect(gfMultiply(1, 173)).toBe(173);
    expect(gfMultiply(2, 0x80)).toBe(0x1d); // 0x100 mod 0x11d == 0x1d
    expect(gfMultiply(0x53, 0xca)).toBe(gfMultiply(0xca, 0x53));
  });

  it('produces valid finder, timing, dark module, and SVG path for short route URLs', () => {
    const url = 'https://ubigo.github.io/ankara/rota/ankara-muze-rotasi/';
    const qr = generateQrCode(url);

    expect(qr.version).toBe(4);
    expect(qr.ecLevel).toBe('M');
    expect(qr.size).toBe(33);
    expect(qr.viewBoxSize).toBe(41);

    // Finder patterns at 3 corners + fixed dark module
    expect(hasFinderAt(qr.modules, 0, 0)).toBe(true);
    expect(hasFinderAt(qr.modules, 0, qr.size - 7)).toBe(true);
    expect(hasFinderAt(qr.modules, qr.size - 7, 0)).toBe(true);
    expect(qr.modules[qr.size - 8]?.[8]).toBe(true);

    // Alternating timing pattern
    for (let i = 8; i < qr.size - 8; i += 1) {
      expect(qr.modules[6]?.[i]).toBe(i % 2 === 0);
      expect(qr.modules[i]?.[6]).toBe(i % 2 === 0);
    }

    // SVG path contains strictly safe geometric commands
    expect(qr.pathD).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
  });

  it('round-trip decodes single-block (V1–V3) payloads directly from the generated QR matrix', () => {
    const sample1 = 'https://ubigo.tr/r/1'; // fits V2-M (1 block)
    const qr1 = generateQrCode(sample1);
    expect(qr1.version).toBe(2);
    expect(decodeBytePayloadFromMatrix(qr1.modules, 2, [6, 18], 44)).toBe(sample1);

    const sample2 = 'https://ubigo.github.io/ankara/rota/123'; // fits V3-M (1 block)
    const qr2 = generateQrCode(sample2);
    expect(qr2.version).toBe(3);
    expect(decodeBytePayloadFromMatrix(qr2.modules, 3, [6, 22], 70)).toBe(sample2);
  });

  it('supports UTF-8 Turkish URLs and long multi-segment URLs up to Version 10-L', () => {
    const turkish = 'https://ubigo.github.io/ankara/rota/kizilcahamam-soğuksu/?not=ğüşıöç';
    const qrTr = generateQrCode(turkish);
    expect(qrTr.size).toBe(17 + 4 * qrTr.version);
    expect(qrTr.pathD.length).toBeGreaterThan(100);

    const longUrl = `https://ubigo.github.io/ankara/rota/${'a'.repeat(210)}`;
    const qrLong = generateQrCode(longUrl);
    expect(qrLong.version).toBe(10);
    expect(qrLong.ecLevel).toBe('L');

    expect(() => generateQrCode('x'.repeat(280))).toThrow();
  });

  it('never produces HTML or script tokens in pathD regardless of input text', () => {
    const evil = '<script>alert(1)</script>';
    const qr = generateQrCode(evil);
    expect(qr.pathD).not.toContain('<');
    expect(qr.pathD).not.toContain('script');
    expect(qr.pathD).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
  });
});
