/**
 * Minimal QR Code encoder (ISO/IEC 18004): byte mode, error correction level M, versions 1…6.
 * Enough for a receiver address with its temporary code (at most 106 bytes). Pure and deterministic;
 * written for this project to avoid a dependency. Algorithm after the public reference structure
 * (function patterns, Reed–Solomon over GF(256) with 0x11D, zigzag placement, eight masks).
 */
export type QrMatrix = readonly (readonly boolean[])[];

interface VersionInfo { readonly totalCodewords: number; readonly eccPerBlock: number; readonly blocks: number; readonly alignment: readonly number[] }
/** Level M only; totals and block structure from the standard tables. */
const versions: readonly VersionInfo[] = [
  { totalCodewords: 26, eccPerBlock: 10, blocks: 1, alignment: [] },
  { totalCodewords: 44, eccPerBlock: 16, blocks: 1, alignment: [6, 18] },
  { totalCodewords: 70, eccPerBlock: 26, blocks: 1, alignment: [6, 22] },
  { totalCodewords: 100, eccPerBlock: 18, blocks: 2, alignment: [6, 26] },
  { totalCodewords: 134, eccPerBlock: 24, blocks: 2, alignment: [6, 30] },
  { totalCodewords: 172, eccPerBlock: 16, blocks: 4, alignment: [6, 34] },
];
export const qrMaxBytes = dataCodewords(versions.length) - 2;

function dataCodewords(version: number): number {
  const info = versions[version - 1];
  return info.totalCodewords - info.eccPerBlock * info.blocks;
}

/* ---------- Reed–Solomon ---------- */

export function gfMultiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function divisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

/** Error correction codewords of one block. */
export function reedSolomon(data: readonly number[], degree: number): number[] {
  const generator = divisor(degree);
  const result = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    generator.forEach((coefficient, index) => { result[index] ^= gfMultiply(coefficient, factor); });
  }
  return result;
}

/* ---------- Format information ---------- */

/** 15-bit format word for level M (00) and a mask, BCH-protected and XOR-masked with 0x5412. */
export function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask;
  let remainder = data;
  for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  return ((data << 10) | remainder) ^ 0x5412;
}

/* ---------- Encoding ---------- */

function encodeBytes(bytes: Uint8Array, version: number): number[] {
  const capacity = dataCodewords(version);
  const bits: number[] = [];
  const push = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  push(0b0100, 4);           // byte mode
  push(bytes.length, 8);     // character count, versions 1…9
  bytes.forEach((byte) => push(byte, 8));
  push(0, Math.min(4, capacity * 8 - bits.length));
  push(0, (8 - bits.length % 8) % 8);
  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) codewords.push(bits.slice(i, i + 8).reduce((value, bit) => (value << 1) | bit, 0));
  for (let pad = 0xec; codewords.length < capacity; pad ^= 0xec ^ 0x11) codewords.push(pad);
  return codewords;
}

function interleave(data: readonly number[], version: number): number[] {
  const { totalCodewords, eccPerBlock, blocks } = versions[version - 1];
  const shortBlocks = blocks - totalCodewords % blocks;
  const shortLength = Math.floor(totalCodewords / blocks);
  const split: number[][] = [];
  for (let i = 0, k = 0; i < blocks; i++) {
    const length = shortLength - eccPerBlock + (i < shortBlocks ? 0 : 1);
    const block = data.slice(k, k + length);
    k += length;
    split.push([...block, ...(i < shortBlocks ? [0] : []), ...reedSolomon(block, eccPerBlock)]);
  }
  const result: number[] = [];
  for (let i = 0; i < split[0].length; i++) {
    split.forEach((block, index) => {
      // Skip the padding slot of short blocks.
      if (i !== shortLength - eccPerBlock || index >= shortBlocks) result.push(block[i]);
    });
  }
  return result;
}

/* ---------- Matrix ---------- */

class Grid {
  readonly modules: boolean[][];
  readonly reserved: boolean[][];
  constructor(readonly size: number) {
    this.modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
    this.reserved = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  }
  set(x: number, y: number, dark: boolean): void {
    this.modules[y][x] = dark;
    this.reserved[y][x] = true;
  }
}

function drawFunctionPatterns(grid: Grid, version: number): void {
  const size = grid.size;
  for (let i = 0; i < size; i++) { grid.set(6, i, i % 2 === 0); grid.set(i, 6, i % 2 === 0); }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      grid.set(x, y, distance !== 2 && distance !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const centres = versions[version - 1].alignment;
  for (const cy of centres) for (const cx of centres) {
    // No alignment pattern over the three finders.
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === centres.at(-1)) || (cx === centres.at(-1) && cy === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) grid.set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  drawFormat(grid, 0); // reserve the format areas; redrawn with the chosen mask
}

function drawFormat(grid: Grid, mask: number): void {
  const bits = formatBits(mask), size = grid.size;
  const bit = (i: number) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) grid.set(8, i, bit(i));
  grid.set(8, 7, bit(6)); grid.set(8, 8, bit(7)); grid.set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) grid.set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) grid.set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) grid.set(8, size - 15 + i, bit(i));
  grid.set(8, size - 8, true); // dark module
}

function placeCodewords(grid: Grid, codewords: readonly number[]): void {
  const size = grid.size;
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vertical : vertical;
        if (grid.reserved[y][x]) continue;
        if (index < codewords.length * 8) grid.modules[y][x] = ((codewords[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
        index++; // remainder bits stay light
      }
    }
  }
}

const maskRules: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

function applyMask(grid: Grid, mask: number): void {
  for (let y = 0; y < grid.size; y++) for (let x = 0; x < grid.size; x++) {
    if (!grid.reserved[y][x] && maskRules[mask](x, y)) grid.modules[y][x] = !grid.modules[y][x];
  }
}

/** Standard penalty (runs, 2 × 2 blocks, finder-like patterns, dark balance); lower is easier to scan. */
export function penalty(modules: QrMatrix): number {
  const size = modules.length;
  let score = 0;
  const line = (get: (i: number) => boolean) => {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && get(i) === get(i - 1)) { run++; continue; }
      if (run >= 5) score += 3 + run - 5;
      run = 1;
    }
    const pattern = [true, false, true, true, true, false, true];
    for (let i = 0; i + 7 <= size; i++) {
      if (!pattern.every((dark, k) => get(i + k) === dark)) continue;
      const lightBefore = [1, 2, 3, 4].every((k) => i - k < 0 || !get(i - k));
      const lightAfter = [0, 1, 2, 3].every((k) => i + 7 + k >= size || !get(i + 7 + k));
      if (lightBefore || lightAfter) score += 40;
    }
  };
  for (let y = 0; y < size; y++) line((x) => modules[y][x]);
  for (let x = 0; x < size; x++) line((y) => modules[y][x]);
  for (let y = 0; y + 1 < size; y++) for (let x = 0; x + 1 < size; x++) {
    const dark = modules[y][x];
    if (modules[y][x + 1] === dark && modules[y + 1][x] === dark && modules[y + 1][x + 1] === dark) score += 3;
  }
  const dark = modules.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  score += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  return score;
}

export interface QrCode { readonly version: number; readonly size: number; readonly mask: number; readonly modules: QrMatrix }

/** Encodes UTF-8 text with the smallest version (1…6) at level M; throws when it does not fit. */
export function encodeQr(text: string, forcedMask?: number): QrCode {
  if (typeof text !== 'string' || text.length === 0) throw new Error('Texte du QR code vide.');
  const bytes = new TextEncoder().encode(text);
  const version = versions.findIndex((_, index) => bytes.length <= dataCodewords(index + 1) - 2) + 1;
  if (version === 0) throw new Error(`Adresse trop longue pour le QR code (${bytes.length} octets, maximum ${qrMaxBytes}).`);
  if (forcedMask !== undefined && (!Number.isInteger(forcedMask) || forcedMask < 0 || forcedMask > 7)) throw new Error('Masque de QR code invalide.');
  const codewords = interleave(encodeBytes(bytes, version), version);
  let best: Grid | null = null, bestMask = 0, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    if (forcedMask !== undefined && mask !== forcedMask) continue;
    const grid = new Grid(version * 4 + 17);
    drawFunctionPatterns(grid, version);
    placeCodewords(grid, codewords);
    applyMask(grid, mask);
    drawFormat(grid, mask);
    const score = penalty(grid.modules);
    if (score < bestScore) { best = grid; bestMask = mask; bestScore = score; }
  }
  const modules = Object.freeze(best!.modules.map((row) => Object.freeze([...row])));
  return Object.freeze({ version, size: best!.size, mask: bestMask, modules });
}
