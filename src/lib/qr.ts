// Client-side QR (byte mode, ECC M). No network calls and no third-party image API.
// Versions 1–10 cover a passport URL with a comfortable quiet zone.

const ECC_M_CODEWORDS_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const ECC_M_NUM_BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGenerator(degree: number): Uint8Array {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 2);
  }
  return result;
}

function rsRemainder(data: Uint8Array, generator: Uint8Array): Uint8Array {
  const result = new Uint8Array(generator.length);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.copyWithin(0, 1);
    result[result.length - 1] = 0;
    for (let i = 0; i < result.length; i++) {
      result[i] ^= gfMul(generator[i], factor);
    }
  }
  return result;
}

function rawDataModules(version: number): number {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (version >= 7) result -= 36;
  }
  return result;
}

function dataCapacityBytes(version: number): number {
  const total = Math.floor(rawDataModules(version) / 8);
  const ecc = ECC_M_CODEWORDS_PER_BLOCK[version] * ECC_M_NUM_BLOCKS[version];
  const dataCodewords = total - ecc;
  const countBits = version <= 9 ? 8 : 16;
  return Math.floor((dataCodewords * 8 - 4 - countBits) / 8);
}

function chooseVersion(byteLength: number): number {
  for (let version = 1; version <= 10; version++) {
    if (byteLength <= dataCapacityBytes(version)) return version;
  }
  throw new Error("Text is too long for this QR encoder.");
}

function encodeData(bytes: Uint8Array, version: number): Uint8Array {
  const total = Math.floor(rawDataModules(version) / 8);
  const eccLen = ECC_M_CODEWORDS_PER_BLOCK[version];
  const blocks = ECC_M_NUM_BLOCKS[version];
  const dataCodewords = total - eccLen * blocks;
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  const capacityBits = dataCodewords * 8;
  const terminator = Math.min(4, capacityBits - bits.length);
  push(0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);
  const pad = [0xec, 0x11];
  let padIndex = 0;
  while (bits.length < capacityBits) {
    push(pad[padIndex % 2], 8);
    padIndex++;
  }
  const data = new Uint8Array(dataCodewords);
  for (let i = 0; i < dataCodewords; i++) {
    let value = 0;
    for (let b = 0; b < 8; b++) value = (value << 1) | bits[i * 8 + b];
    data[i] = value;
  }

  const generator = rsGenerator(eccLen);
  const shortBlockLen = Math.floor(dataCodewords / blocks);
  const numShort = blocks - (dataCodewords % blocks);
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < blocks; i++) {
    const len = shortBlockLen + (i < numShort ? 0 : 1);
    const block = data.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    eccBlocks.push(rsRemainder(block, generator));
  }

  const result = new Uint8Array(total);
  let k = 0;
  const maxData = shortBlockLen + 1;
  for (let i = 0; i < maxData; i++) {
    for (let b = 0; b < blocks; b++) {
      if (i < dataBlocks[b].length) result[k++] = dataBlocks[b][i];
    }
  }
  for (let i = 0; i < eccLen; i++) {
    for (let b = 0; b < blocks; b++) result[k++] = eccBlocks[b][i];
  }
  return result;
}

type Grid = { size: number; modules: Int8Array; reserved: Uint8Array };

function idx(grid: Grid, x: number, y: number): number {
  return y * grid.size + x;
}

function setFn(grid: Grid, x: number, y: number, dark: boolean) {
  grid.modules[idx(grid, x, y)] = dark ? 1 : 0;
  grid.reserved[idx(grid, x, y)] = 1;
}

function drawFinder(grid: Grid, x: number, y: number) {
  for (let dy = -1; dy <= 7; dy++) {
    for (let dx = -1; dx <= 7; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= grid.size || yy >= grid.size) continue;
      const on =
        dx >= 0 &&
        dx <= 6 &&
        dy >= 0 &&
        dy <= 6 &&
        (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
      setFn(grid, xx, yy, on);
    }
  }
}

function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const size = version * 4 + 17;
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((size - 13) / (count * 2 - 2)) * 2;
  const positions = [6];
  for (let pos = size - 7; positions.length < count; pos -= step) positions.splice(1, 0, pos);
  return positions;
}

function drawAlignments(grid: Grid, version: number) {
  const positions = alignmentPositions(version);
  for (const y of positions) {
    for (const x of positions) {
      if (grid.reserved[idx(grid, x, y)]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const on = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
          setFn(grid, x + dx, y + dy, on);
        }
      }
    }
  }
}

function drawTiming(grid: Grid) {
  for (let i = 0; i < grid.size; i++) {
    if (!grid.reserved[idx(grid, i, 6)]) setFn(grid, i, 6, i % 2 === 0);
    if (!grid.reserved[idx(grid, 6, i)]) setFn(grid, 6, i, i % 2 === 0);
  }
}

function drawFormat(grid: Grid, mask: number) {
  // ECC M = 00, then mask. BCH remainder with generator 0x537.
  let data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;
  const bit = (i: number) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) setFn(grid, 8, i, bit(i));
  setFn(grid, 8, 7, bit(6));
  setFn(grid, 8, 8, bit(7));
  setFn(grid, 7, 8, bit(8));
  for (let i = 9; i < 15; i++) setFn(grid, 14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) setFn(grid, grid.size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) setFn(grid, 8, grid.size - 15 + i, bit(i));
  setFn(grid, 8, grid.size - 8, true);
}

function drawVersion(grid: Grid, version: number) {
  if (version < 7) return;
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  const bits = (version << 12) | rem;
  for (let i = 0; i < 18; i++) {
    const dark = ((bits >>> i) & 1) === 1;
    const a = grid.size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    setFn(grid, a, b, dark);
    setFn(grid, b, a, dark);
  }
}

function maskBit(mask: number, x: number, y: number): boolean {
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
      return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function placeData(grid: Grid, data: Uint8Array, mask: number) {
  let bitIndex = 0;
  const totalBits = data.length * 8;
  let upward = true;
  for (let right = grid.size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < grid.size; vert++) {
      const y = upward ? grid.size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (grid.reserved[idx(grid, x, y)]) continue;
        let dark = false;
        if (bitIndex < totalBits) {
          dark = ((data[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex++;
        }
        if (maskBit(mask, x, y)) dark = !dark;
        grid.modules[idx(grid, x, y)] = dark ? 1 : 0;
      }
    }
    upward = !upward;
  }
}

function penalty(grid: Grid): number {
  const size = grid.size;
  const dark = (x: number, y: number) => grid.modules[idx(grid, x, y)] === 1;
  let score = 0;
  for (let y = 0; y < size; y++) {
    let run = 1;
    for (let x = 1; x < size; x++) {
      if (dark(x, y) === dark(x - 1, y)) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score++;
      } else run = 1;
    }
  }
  for (let x = 0; x < size; x++) {
    let run = 1;
    for (let y = 1; y < size; y++) {
      if (dark(x, y) === dark(x, y - 1)) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score++;
      } else run = 1;
    }
  }
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const v = dark(x, y);
      if (v === dark(x + 1, y) && v === dark(x, y + 1) && v === dark(x + 1, y + 1)) score += 3;
    }
  }
  const finder = [true, false, true, true, true, false, true, false, false, false, false];
  const match = (get: (i: number) => boolean, start: number) => {
    for (let i = 0; i < 11; i++) if (get(start + i) !== finder[i]) return false;
    return true;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x <= size - 11; x++) {
      if (match((i) => dark(i, y), x)) score += 40;
    }
  }
  for (let x = 0; x < size; x++) {
    for (let y = 0; y <= size - 11; y++) {
      if (match((i) => dark(x, i), y)) score += 40;
    }
  }
  let darkCount = 0;
  for (let i = 0; i < grid.modules.length; i++) if (grid.modules[i] === 1) darkCount++;
  const percent = (darkCount * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

function buildMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const version = chooseVersion(bytes.length);
  const data = encodeData(bytes, version);
  const size = version * 4 + 17;
  let best: Grid | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const grid: Grid = {
      size,
      modules: new Int8Array(size * size),
      reserved: new Uint8Array(size * size),
    };
    drawFinder(grid, 0, 0);
    drawFinder(grid, size - 7, 0);
    drawFinder(grid, 0, size - 7);
    drawAlignments(grid, version);
    drawTiming(grid);
    drawFormat(grid, mask);
    drawVersion(grid, version);
    placeData(grid, data, mask);
    const score = penalty(grid);
    if (score < bestScore) {
      bestScore = score;
      best = grid;
    }
  }
  const chosen = best!;
  const matrix: boolean[][] = [];
  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) row.push(chosen.modules[idx(chosen, x, y)] === 1);
    matrix.push(row);
  }
  return matrix;
}

export function qrSvg(text: string, sizePx = 240): string {
  const matrix = buildMatrix(text);
  const n = matrix.length;
  const quiet = 4;
  const dim = n + quiet * 2;
  const cells: string[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (matrix[y][x]) cells.push(`<rect x="${x + quiet}" y="${y + quiet}" width="1" height="1"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="Vehicle passport QR code"><rect width="${dim}" height="${dim}" fill="#ffffff"/><g fill="#0F1E3A">${cells.join("")}</g></svg>`;
}

export function qrMatrix(text: string): boolean[][] {
  return buildMatrix(text);
}
