/**
 * A QR code for a short piece of text, with nothing to install (OA-NB-04).
 *
 * It exists for one string: the `otpauth://` link an authenticator app takes
 * when somebody enrolling on a computer holds the app on a phone. That is a few
 * hundred bytes at most, so this encodes only what that needs — byte mode, error
 * correction level M, every version from 1 to 40 — and refuses everything else
 * rather than half-supporting it.
 *
 * The structure follows ISO/IEC 18004: data bits, Reed-Solomon error correction
 * over GF(256) split into interleaved blocks, function patterns, the zigzag
 * placement of the codewords, and the mask with the lowest penalty. What it
 * produces is checked by decoding it, not by reading it: see
 * `tests/unit/qr-code.test.ts`.
 */

/** Level M: about 15% of the codewords may be damaged and the code still reads. */
const ECC_CODEWORDS_PER_BLOCK = [
  -1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26,
  26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
  28, 28, 28,
] as const;
const ERROR_CORRECTION_BLOCKS = [
  -1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17,
  18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49,
] as const;

/** Level M's two format-information bits. */
const LEVEL_M_FORMAT_BITS = 0;
const MIN_VERSION = 1;
const MAX_VERSION = 40;
const PAD_BYTES = [0xec, 0x11] as const;

export interface QrCode {
  /** Modules per side, without the quiet zone. */
  size: number;
  /** `modules[y][x]` is true for a dark module. */
  modules: boolean[][];
}

export class QrTooLongError extends Error {
  constructor(readonly bytes: number) {
    super(`${bytes} bytes do not fit a QR code at error correction level M`);
    this.name = "QrTooLongError";
  }
}

export function encodeQr(text: string): QrCode {
  const bytes = [...new TextEncoder().encode(text)];
  const version = smallestVersionFor(bytes.length);
  const data = interleaveWithErrorCorrection(
    dataCodewords(bytes, version),
    version,
  );

  const grid = new Grid(version);
  grid.placeCodewords(data);

  let best: { mask: number; score: number } | null = null;
  for (let mask = 0; mask < 8; mask++) {
    grid.applyMask(mask);
    grid.drawFormat(mask);
    const score = penalty(grid.modules);
    if (best === null || score < best.score) best = { mask, score };
    grid.applyMask(mask);
  }
  const mask = (best as { mask: number }).mask;
  grid.applyMask(mask);
  grid.drawFormat(mask);
  return { size: grid.size, modules: grid.modules };
}

/**
 * One SVG path for every dark module, a run to a rectangle, inside a quiet zone
 * of `border` modules. A reader needs the margin; the page supplies the white.
 */
export function qrPath(code: QrCode, border = 4): string {
  const parts: string[] = [];
  code.modules.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x++;
      parts.push(
        `M${start + border} ${y + border}h${x - start}v1h-${x - start}z`,
      );
    }
  });
  return parts.join("");
}

// ---------------------------------------------------------------------------
// Capacity and data
// ---------------------------------------------------------------------------

function rawModules(version: number): number {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const alignments = Math.floor(version / 7) + 2;
    modules -= (25 * alignments - 10) * alignments - 55;
    if (version >= 7) modules -= 36;
  }
  return modules;
}

function dataCodewordCapacity(version: number): number {
  return (
    Math.floor(rawModules(version) / 8) -
    (ECC_CODEWORDS_PER_BLOCK[version] as number) *
      (ERROR_CORRECTION_BLOCKS[version] as number)
  );
}

function countBits(version: number): number {
  return version <= 9 ? 8 : 16;
}

function smallestVersionFor(length: number): number {
  for (let version = MIN_VERSION; version <= MAX_VERSION; version++) {
    const needed = 4 + countBits(version) + 8 * length;
    if (needed <= dataCodewordCapacity(version) * 8) return version;
  }
  throw new QrTooLongError(length);
}

function dataCodewords(bytes: number[], version: number): number[] {
  const bits: number[] = [];
  const push = (value: number, width: number) => {
    for (let i = width - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, countBits(version));
  for (const byte of bytes) push(byte, 8);

  const capacityBits = dataCodewordCapacity(version) * 8;
  push(0, Math.min(4, capacityBits - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    codewords.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  }
  for (let pad = 0; codewords.length < dataCodewordCapacity(version); pad++) {
    codewords.push(PAD_BYTES[pad % 2] as number);
  }
  return codewords;
}

// ---------------------------------------------------------------------------
// Error correction: Reed-Solomon over GF(256), polynomial 0x11D
// ---------------------------------------------------------------------------

function multiply(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product;
}

function generator(degree: number): number[] {
  const coefficients = new Array<number>(degree).fill(0);
  coefficients[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      coefficients[j] = multiply(coefficients[j] as number, root);
      if (j + 1 < degree) {
        coefficients[j] =
          (coefficients[j] as number) ^ (coefficients[j + 1] as number);
      }
    }
    root = multiply(root, 0x02);
  }
  return coefficients;
}

function remainder(block: number[], divisor: number[]): number[] {
  const result = new Array<number>(divisor.length).fill(0);
  for (const byte of block) {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coefficient, i) => {
      result[i] = (result[i] as number) ^ multiply(coefficient, factor);
    });
  }
  return result;
}

function interleaveWithErrorCorrection(
  data: number[],
  version: number,
): number[] {
  const blocks = ERROR_CORRECTION_BLOCKS[version] as number;
  const eccLength = ECC_CODEWORDS_PER_BLOCK[version] as number;
  const rawCodewords = Math.floor(rawModules(version) / 8);
  const shortBlocks = blocks - (rawCodewords % blocks);
  const shortLength = Math.floor(rawCodewords / blocks);

  const divisor = generator(eccLength);
  const withEcc: number[][] = [];
  let offset = 0;
  for (let i = 0; i < blocks; i++) {
    const length = shortLength - eccLength + (i < shortBlocks ? 0 : 1);
    const block = data.slice(offset, offset + length);
    offset += length;
    const ecc = remainder(block, divisor);
    // A short block is one data codeword shorter than a long one; padding it
    // here keeps the interleave below a plain column walk, and the padding is
    // skipped when the columns are read out.
    if (i < shortBlocks) block.push(-1);
    withEcc.push([...block, ...ecc]);
  }

  const result: number[] = [];
  const longest = (withEcc[0] as number[]).length;
  for (let column = 0; column < longest; column++) {
    withEcc.forEach((block, row) => {
      const isPadding = column === shortLength - eccLength && row < shortBlocks;
      if (!isPadding) result.push(block[column] as number);
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// The grid
// ---------------------------------------------------------------------------

class Grid {
  readonly size: number;
  readonly modules: boolean[][];
  private readonly reserved: boolean[][];

  constructor(private readonly version: number) {
    this.size = version * 4 + 17;
    this.modules = this.blank();
    this.reserved = this.blank();
    this.drawFunctionPatterns();
  }

  private blank(): boolean[][] {
    return Array.from({ length: this.size }, () =>
      new Array<boolean>(this.size).fill(false),
    );
  }

  private setFunction(x: number, y: number, dark: boolean): void {
    (this.modules[y] as boolean[])[x] = dark;
    (this.reserved[y] as boolean[])[x] = true;
  }

  private drawFunctionPatterns(): void {
    for (let i = 0; i < this.size; i++) {
      this.setFunction(6, i, i % 2 === 0);
      this.setFunction(i, 6, i % 2 === 0);
    }
    this.drawFinder(3, 3);
    this.drawFinder(this.size - 4, 3);
    this.drawFinder(3, this.size - 4);

    const positions = alignmentPositions(this.version);
    const last = positions.length - 1;
    positions.forEach((cx, i) => {
      positions.forEach((cy, j) => {
        const onFinder =
          (i === 0 && j === 0) ||
          (i === 0 && j === last) ||
          (i === last && j === 0);
        if (!onFinder) this.drawAlignment(cx, cy);
      });
    });

    this.drawFormat(0);
    this.drawVersion();
  }

  private drawFinder(cx: number, cy: number): void {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < this.size && y >= 0 && y < this.size) {
          this.setFunction(x, y, distance !== 2 && distance !== 4);
        }
      }
    }
  }

  private drawAlignment(cx: number, cy: number): void {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        this.setFunction(
          cx + dx,
          cy + dy,
          Math.max(Math.abs(dx), Math.abs(dy)) !== 1,
        );
      }
    }
  }

  drawFormat(mask: number): void {
    const data = (LEVEL_M_FORMAT_BITS << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i: number) => ((bits >>> i) & 1) !== 0;

    for (let i = 0; i <= 5; i++) this.setFunction(8, i, bit(i));
    this.setFunction(8, 7, bit(6));
    this.setFunction(8, 8, bit(7));
    this.setFunction(7, 8, bit(8));
    for (let i = 9; i < 15; i++) this.setFunction(14 - i, 8, bit(i));

    for (let i = 0; i < 8; i++) this.setFunction(this.size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++)
      this.setFunction(8, this.size - 15 + i, bit(i));
    this.setFunction(8, this.size - 8, true);
  }

  private drawVersion(): void {
    if (this.version < 7) return;
    let rem = this.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (this.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0;
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.setFunction(a, b, dark);
      this.setFunction(b, a, dark);
    }
  }

  /** Codewords go in a zigzag of two-module columns, right to left. */
  placeCodewords(codewords: number[]): void {
    let index = 0;
    for (let right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vertical = 0; vertical < this.size; vertical++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? this.size - 1 - vertical : vertical;
          if (
            !(this.reserved[y] as boolean[])[x] &&
            index < codewords.length * 8
          ) {
            const byte = codewords[index >>> 3] as number;
            (this.modules[y] as boolean[])[x] =
              ((byte >>> (7 - (index & 7))) & 1) !== 0;
            index++;
          }
        }
      }
    }
  }

  /** Flips every data module the mask selects; applying it twice undoes it. */
  applyMask(mask: number): void {
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if ((this.reserved[y] as boolean[])[x]) continue;
        if (maskSelects(mask, x, y)) {
          (this.modules[y] as boolean[])[x] = !(this.modules[y] as boolean[])[
            x
          ];
        }
      }
    }
  }
}

function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const size = version * 4 + 17;
  const step =
    version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const positions = [6];
  for (let position = size - 7; positions.length < count; position -= step) {
    positions.splice(1, 0, position);
  }
  return positions;
}

function maskSelects(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

// ---------------------------------------------------------------------------
// Choosing the mask: the four penalty rules of the standard
// ---------------------------------------------------------------------------

const FINDER_LIKE = ["10111010000", "00001011101"];

function penalty(modules: boolean[][]): number {
  const size = modules.length;
  const rows = modules.map((row) =>
    row.map((dark) => (dark ? "1" : "0")).join(""),
  );
  const columns = Array.from({ length: size }, (_, x) =>
    modules.map((row) => ((row[x] as boolean) ? "1" : "0")).join(""),
  );

  let score = 0;
  for (const line of [...rows, ...columns]) {
    // Runs of five or more of one colour: 3, plus one for each module beyond.
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) {
      score += run.length - 2;
    }
    // Something that could be read as a finder pattern.
    for (const pattern of FINDER_LIKE) {
      for (
        let at = line.indexOf(pattern);
        at !== -1;
        at = line.indexOf(pattern, at + 1)
      ) {
        score += 40;
      }
    }
  }

  // Blocks of one colour, two by two.
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const dark = (modules[y] as boolean[])[x];
      if (
        dark === (modules[y] as boolean[])[x + 1] &&
        dark === (modules[y + 1] as boolean[])[x] &&
        dark === (modules[y + 1] as boolean[])[x + 1]
      ) {
        score += 3;
      }
    }
  }

  // Dark against light, in steps of five percent away from half.
  const dark = modules.reduce(
    (sum, row) => sum + row.filter(Boolean).length,
    0,
  );
  const total = size * size;
  score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return score;
}
