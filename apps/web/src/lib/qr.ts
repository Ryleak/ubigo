/**
 * Pure TypeScript ISO/IEC 18004 QR Code generator (Versions 1–10, Byte mode).
 * Zero network requests, zero third-party APIs, zero HTML injection.
 */

export type QrErrorCorrection = 'M' | 'L';

interface QrVersionSpec {
  version: number;
  ecLevel: QrErrorCorrection;
  totalDataCodewords: number;
  ecCodewordsPerBlock: number;
  group1Blocks: number;
  group1DataCW: number;
  group2Blocks: number;
  group2DataCW: number;
  alignment: readonly number[];
}

// ISO/IEC 18004 Table 9 specs for Versions 1–10 (prefer M; fallback L for long URLs up to 271 bytes)
const QR_SPECS: readonly QrVersionSpec[] = [
  {
    version: 1,
    ecLevel: 'M',
    totalDataCodewords: 16,
    ecCodewordsPerBlock: 10,
    group1Blocks: 1,
    group1DataCW: 16,
    group2Blocks: 0,
    group2DataCW: 0,
    alignment: [],
  },
  {
    version: 2,
    ecLevel: 'M',
    totalDataCodewords: 28,
    ecCodewordsPerBlock: 16,
    group1Blocks: 1,
    group1DataCW: 28,
    group2Blocks: 0,
    group2DataCW: 0,
    alignment: [6, 18],
  },
  {
    version: 3,
    ecLevel: 'M',
    totalDataCodewords: 44,
    ecCodewordsPerBlock: 26,
    group1Blocks: 1,
    group1DataCW: 44,
    group2Blocks: 0,
    group2DataCW: 0,
    alignment: [6, 22],
  },
  {
    version: 4,
    ecLevel: 'M',
    totalDataCodewords: 64,
    ecCodewordsPerBlock: 18,
    group1Blocks: 2,
    group1DataCW: 32,
    group2Blocks: 0,
    group2DataCW: 0,
    alignment: [6, 26],
  },
  {
    version: 5,
    ecLevel: 'M',
    totalDataCodewords: 86,
    ecCodewordsPerBlock: 24,
    group1Blocks: 2,
    group1DataCW: 43,
    group2Blocks: 0,
    group2DataCW: 0,
    alignment: [6, 30],
  },
  {
    version: 6,
    ecLevel: 'M',
    totalDataCodewords: 108,
    ecCodewordsPerBlock: 16,
    group1Blocks: 4,
    group1DataCW: 27,
    group2Blocks: 0,
    group2DataCW: 0,
    alignment: [6, 34],
  },
  {
    version: 7,
    ecLevel: 'M',
    totalDataCodewords: 124,
    ecCodewordsPerBlock: 18,
    group1Blocks: 4,
    group1DataCW: 31,
    group2Blocks: 0,
    group2DataCW: 0,
    alignment: [6, 22, 38],
  },
  {
    version: 8,
    ecLevel: 'M',
    totalDataCodewords: 154,
    ecCodewordsPerBlock: 22,
    group1Blocks: 2,
    group1DataCW: 38,
    group2Blocks: 2,
    group2DataCW: 39,
    alignment: [6, 24, 42],
  },
  {
    version: 9,
    ecLevel: 'M',
    totalDataCodewords: 182,
    ecCodewordsPerBlock: 22,
    group1Blocks: 3,
    group1DataCW: 36,
    group2Blocks: 2,
    group2DataCW: 37,
    alignment: [6, 26, 46],
  },
  {
    version: 10,
    ecLevel: 'M',
    totalDataCodewords: 216,
    ecCodewordsPerBlock: 26,
    group1Blocks: 4,
    group1DataCW: 43,
    group2Blocks: 1,
    group2DataCW: 44,
    alignment: [6, 28, 50],
  },
  // Level L fallback for unusually long strings (214–271 bytes)
  {
    version: 9,
    ecLevel: 'L',
    totalDataCodewords: 232,
    ecCodewordsPerBlock: 30,
    group1Blocks: 2,
    group1DataCW: 116,
    group2Blocks: 0,
    group2DataCW: 0,
    alignment: [6, 26, 46],
  },
  {
    version: 10,
    ecLevel: 'L',
    totalDataCodewords: 274,
    ecCodewordsPerBlock: 18,
    group1Blocks: 2,
    group1DataCW: 68,
    group2Blocks: 2,
    group2DataCW: 69,
    alignment: [6, 28, 50],
  },
];

// GF(256) lookup tables using primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_EXP[i + 255] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x >= 256) x ^= 0x11d;
  }
}

export function gfMultiply(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  const sum = (GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0);
  return GF_EXP[sum] ?? 0;
}

function buildRsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j += 1) {
      const coeff = poly[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ coeff;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMultiply(coeff, root);
    }
    poly = next;
  }
  return poly;
}

function computeRsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = buildRsGeneratorPoly(ecCount);
  const work = new Uint8Array(data.length + ecCount);
  work.set(data, 0);

  for (let i = 0; i < data.length; i += 1) {
    const factor = work[i] ?? 0;
    if (factor !== 0) {
      for (let j = 1; j < gen.length; j += 1) {
        work[i + j] = (work[i + j] ?? 0) ^ gfMultiply(gen[j] ?? 0, factor);
      }
    }
  }

  return work.slice(data.length);
}

function selectSpec(byteLength: number): QrVersionSpec {
  for (const spec of QR_SPECS) {
    const countBits = spec.version >= 10 ? 16 : 8;
    const overheadBits = 4 + countBits;
    const capacityBytes = Math.floor((spec.totalDataCodewords * 8 - overheadBits) / 8);
    if (byteLength <= capacityBytes) {
      return spec;
    }
  }
  throw new Error('QR içeriği en fazla 271 bayt olabilir.');
}

function pushBits(bits: number[], value: number, width: number): void {
  for (let i = width - 1; i >= 0; i -= 1) {
    bits.push((value >>> i) & 1);
  }
}

function buildDataCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const bits: number[] = [];
  const totalBits = spec.totalDataCodewords * 8;
  const countBits = spec.version >= 10 ? 16 : 8;

  // Byte mode (0100) + byte length + payload
  pushBits(bits, 0b0100, 4);
  pushBits(bits, bytes.length, countBits);
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bits, bytes[i] ?? 0, 8);
  }

  // Up to 4 terminator zero bits
  const terminator = Math.min(4, totalBits - bits.length);
  for (let i = 0; i < terminator; i += 1) bits.push(0);

  // Align to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(spec.totalDataCodewords);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i += 1) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | (bits[i * 8 + b] ?? 0);
    }
    codewords[i] = val;
  }

  // Pad remaining capacity with alternating 0xEC, 0x11
  let padIdx = 0;
  for (let i = byteCount; i < spec.totalDataCodewords; i += 1) {
    codewords[i] = padIdx % 2 === 0 ? 0xec : 0x11;
    padIdx += 1;
  }

  return codewords;
}

function interleaveCodewords(dataCodewords: Uint8Array, spec: QrVersionSpec): number[] {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < spec.group1Blocks; i += 1) {
    const block = dataCodewords.slice(offset, offset + spec.group1DataCW);
    offset += spec.group1DataCW;
    dataBlocks.push(block);
    ecBlocks.push(computeRsRemainder(block, spec.ecCodewordsPerBlock));
  }

  for (let i = 0; i < spec.group2Blocks; i += 1) {
    const block = dataCodewords.slice(offset, offset + spec.group2DataCW);
    offset += spec.group2DataCW;
    dataBlocks.push(block);
    ecBlocks.push(computeRsRemainder(block, spec.ecCodewordsPerBlock));
  }

  const maxDataLen = Math.max(spec.group1DataCW, spec.group2DataCW);
  const interleaved: number[] = [];

  for (let col = 0; col < maxDataLen; col += 1) {
    for (const block of dataBlocks) {
      const byteVal = block[col];
      if (byteVal !== undefined) interleaved.push(byteVal);
    }
  }

  for (let col = 0; col < spec.ecCodewordsPerBlock; col += 1) {
    for (const block of ecBlocks) {
      const byteVal = block[col];
      if (byteVal !== undefined) interleaved.push(byteVal);
    }
  }

  return interleaved;
}

function createMatrix(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array<boolean>(size).fill(false));
}

function setFunctionModule(
  modules: boolean[][],
  isFunction: boolean[][],
  r: number,
  c: number,
  dark: boolean,
): void {
  const row = modules[r];
  const fnRow = isFunction[r];
  if (row && fnRow) {
    row[c] = dark;
    fnRow[c] = true;
  }
}

function drawFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  topRow: number,
  leftCol: number,
): void {
  for (let dr = -1; dr <= 7; dr += 1) {
    const r = topRow + dr;
    if (r < 0 || r >= size) continue;
    for (let dc = -1; dc <= 7; dc += 1) {
      const c = leftCol + dc;
      if (c < 0 || c >= size) continue;
      const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
      const dark = dist !== 2 && dist !== 4;
      setFunctionModule(modules, isFunction, r, c, dark);
    }
  }
}

function drawAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerR: number,
  centerC: number,
): void {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFunctionModule(modules, isFunction, centerR + dr, centerC + dc, dist !== 1);
    }
  }
}

function reserveFunctionAreas(
  modules: boolean[][],
  isFunction: boolean[][],
  spec: QrVersionSpec,
): void {
  const size = 17 + 4 * spec.version;

  // 3 Finder patterns + 1px separators
  drawFinderPattern(modules, isFunction, size, 0, 0);
  drawFinderPattern(modules, isFunction, size, 0, size - 7);
  drawFinderPattern(modules, isFunction, size, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    setFunctionModule(modules, isFunction, 6, i, dark);
    setFunctionModule(modules, isFunction, i, 6, dark);
  }

  // Alignment patterns (skipping overlaps with 3 finder areas)
  const coords = spec.alignment;
  for (const r of coords) {
    for (const c of coords) {
      const overlapsFinder =
        (r <= 8 && c <= 8) || (r <= 8 && c >= size - 9) || (r >= size - 9 && c <= 8);
      if (!overlapsFinder) {
        drawAlignmentPattern(modules, isFunction, r, c);
      }
    }
  }

  // Format information placeholders (populated after choosing best mask)
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFunctionModule(modules, isFunction, 8, i, false);
      setFunctionModule(modules, isFunction, i, 8, false);
    }
  }
  for (let i = size - 8; i < size; i += 1) {
    setFunctionModule(modules, isFunction, 8, i, false);
  }
  for (let i = size - 7; i < size; i += 1) {
    setFunctionModule(modules, isFunction, i, 8, false);
  }

  // Dark module
  setFunctionModule(modules, isFunction, size - 8, 8, true);

  // Version information (versions 7–10)
  if (spec.version >= 7) {
    let rem = spec.version;
    for (let i = 0; i < 12; i += 1) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    const versionBits = (spec.version << 12) | rem;
    for (let i = 0; i < 18; i += 1) {
      const dark = ((versionBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunctionModule(modules, isFunction, b, a, dark);
      setFunctionModule(modules, isFunction, a, b, dark);
    }
  }
}

function drawCodewords(
  modules: boolean[][],
  isFunction: boolean[][],
  codewords: readonly number[],
): void {
  const size = modules.length;
  let bitIdx = 0;
  const totalBits = codewords.length * 8;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (isFunction[r]?.[c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const byteVal = codewords[bitIdx >>> 3] ?? 0;
          dark = ((byteVal >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
        const row = modules[r];
        if (row) row[c] = dark;
      }
    }
  }
}

function isMaskMatch(mask: number, r: number, c: number): boolean {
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

function applyMask(modules: boolean[][], isFunction: boolean[][], mask: number): void {
  const size = modules.length;
  for (let r = 0; r < size; r += 1) {
    const row = modules[r];
    const fnRow = isFunction[r];
    if (!row || !fnRow) continue;
    for (let c = 0; c < size; c += 1) {
      if (!fnRow[c] && isMaskMatch(mask, r, c)) {
        row[c] = !row[c];
      }
    }
  }
}

function writeFormatInfo(modules: boolean[][], ecLevel: QrErrorCorrection, mask: number): void {
  const size = modules.length;
  const ecIndicator = ecLevel === 'L' ? 1 : 0; // L = 01, M = 00
  const data = (ecIndicator << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i < 15; i += 1) {
    const dark = ((bits >>> i) & 1) === 1;
    // First copy (around top-left finder)
    if (i < 6) {
      const row = modules[i];
      if (row) row[8] = dark;
    } else if (i < 8) {
      const row = modules[i + 1];
      if (row) row[8] = dark;
    } else {
      const row = modules[8];
      if (row) row[14 - i] = dark;
    }

    // Second copy (top-right and bottom-left)
    if (i < 8) {
      const row = modules[8];
      if (row) row[size - 1 - i] = dark;
    } else {
      const row = modules[size - 15 + i];
      if (row) row[8] = dark;
    }
  }
}

function countFinderPatternsInLine(line: readonly boolean[]): number {
  let hits = 0;
  const n = line.length;
  for (let i = 0; i <= n - 11; i += 1) {
    // 10111010000
    const forward =
      line[i] &&
      !line[i + 1] &&
      line[i + 2] &&
      line[i + 3] &&
      line[i + 4] &&
      !line[i + 5] &&
      line[i + 6] &&
      !line[i + 7] &&
      !line[i + 8] &&
      !line[i + 9] &&
      !line[i + 10];
    // 00001011101
    const backward =
      !line[i] &&
      !line[i + 1] &&
      !line[i + 2] &&
      !line[i + 3] &&
      line[i + 4] &&
      !line[i + 5] &&
      line[i + 6] &&
      line[i + 7] &&
      line[i + 8] &&
      !line[i + 9] &&
      line[i + 10];
    if (forward || backward) hits += 40;
  }
  return hits;
}

function evaluatePenalty(modules: readonly (readonly boolean[])[]): number {
  const size = modules.length;
  let penalty = 0;
  let darkCount = 0;

  // Rule 1 + Rule 3 (rows) + dark count
  for (let r = 0; r < size; r += 1) {
    const row = modules[r];
    if (!row) continue;
    let runColor = row[0] ?? false;
    let runLen = 0;
    for (let c = 0; c < size; c += 1) {
      const cell = row[c] ?? false;
      if (cell) darkCount += 1;
      if (cell === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = cell;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
    penalty += countFinderPatternsInLine(row);
  }

  // Rule 1 + Rule 3 (cols)
  for (let c = 0; c < size; c += 1) {
    const col: boolean[] = [];
    let runColor = modules[0]?.[c] ?? false;
    let runLen = 0;
    for (let r = 0; r < size; r += 1) {
      const cell = modules[r]?.[c] ?? false;
      col.push(cell);
      if (cell === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = cell;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
    penalty += countFinderPatternsInLine(col);
  }

  // Rule 2: 2x2 same-color blocks
  for (let r = 0; r < size - 1; r += 1) {
    const rowA = modules[r];
    const rowB = modules[r + 1];
    if (!rowA || !rowB) continue;
    for (let c = 0; c < size - 1; c += 1) {
      const v = rowA[c];
      if (v === rowA[c + 1] && v === rowB[c] && v === rowB[c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 4: dark ratio balance
  const darkRatio = (darkCount * 100) / (size * size);
  const k = Math.floor(Math.abs(darkRatio - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export interface QrMatrixResult {
  version: number;
  ecLevel: QrErrorCorrection;
  mask: number;
  size: number;
  quietZone: number;
  viewBoxSize: number;
  modules: readonly (readonly boolean[])[];
  pathD: string;
}

/**
 * Generates an ISO/IEC 18004 QR Code matrix and a crisp single-path SVG `d` attribute.
 */
export function generateQrCode(text: string, quietZone = 4): QrMatrixResult {
  const bytes = new TextEncoder().encode(text);
  const spec = selectSpec(bytes.length);
  const size = 17 + 4 * spec.version;

  const dataCodewords = buildDataCodewords(bytes, spec);
  const allCodewords = interleaveCodewords(dataCodewords, spec);

  const modules = createMatrix(size);
  const isFunction = createMatrix(size);
  reserveFunctionAreas(modules, isFunction, spec);
  drawCodewords(modules, isFunction, allCodewords);

  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    applyMask(modules, isFunction, mask);
    writeFormatInfo(modules, spec.ecLevel, mask);
    const penalty = evaluatePenalty(modules);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
    }
    applyMask(modules, isFunction, mask);
  }

  applyMask(modules, isFunction, bestMask);
  writeFormatInfo(modules, spec.ecLevel, bestMask);

  const parts: string[] = [];
  for (let r = 0; r < size; r += 1) {
    const row = modules[r];
    if (!row) continue;
    let c = 0;
    while (c < size) {
      if (!row[c]) {
        c += 1;
        continue;
      }
      let run = 1;
      while (c + run < size && row[c + run]) {
        run += 1;
      }
      parts.push(`M${c + quietZone} ${r + quietZone}h${run}v1h-${run}z`);
      c += run;
    }
  }

  return {
    version: spec.version,
    ecLevel: spec.ecLevel,
    mask: bestMask,
    size,
    quietZone,
    viewBoxSize: size + quietZone * 2,
    modules,
    pathD: parts.join(''),
  };
}
