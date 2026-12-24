// A baseline JPEG from pixels, for the one picture the demo draws for itself: as a PNG a photo would be ten times as big. Color at half size.
const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const COLOR = LUMA.map((_, i) => { const x = i % 8, y = i >> 3, n = x + y; return n < 1 ? 17 : n < 2 ? 18 : n < 3 ? 24 : n < 4 ? 47 : 99; });
/** Code lengths and values. One fixed table for every picture: how often a run of zeros and a size come, most frequent first, as in the standard's own. */
const DC = { bits: [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], of: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
const AC_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125];
const AC_FIRST = [1, 2, 3, 0, 4, 17, 5, 18, 33, 49, 65, 6, 19, 81, 97, 7, 34, 113, 20, 50, 129, 145, 161, 8, 35, 66, 177, 193, 21, 82, 209, 240, 36, 51, 98, 114, 130];
const AC = { bits: AC_BITS, of: [...AC_FIRST, ...Array.from({ length: 256 }, (_, i) => i).filter((v) => (v & 15) > 0 && (v & 15) < 11 && !AC_FIRST.includes(v))] };

type Code = [code: number, length: number];
function codes({ bits, of }: { bits: number[]; of: number[] }): Code[] {
  const out: Code[] = [];
  let code = 0, k = 0;
  bits.forEach((n, i) => { for (let j = 0; j < n; j++) out[of[k++]] = [code++, i + 1]; code <<= 1; });
  return out;
}
const COS = Array.from({ length: 64 }, (_, i) => Math.cos((((i >> 3) * 2 + 1) * (i % 8) * Math.PI) / 16) * (i % 8 ? 0.5 : Math.SQRT1_2 / 2));

/** `quality`: 1 to 100, as everywhere. */
export function jpeg(pixels: Uint8ClampedArray, width: number, height: number, quality: number): Uint8Array<ArrayBuffer> {
  const scale = quality < 50 ? 5000 / quality : 200 - quality * 2, table = (t: number[]) => t.map((v) => Math.min(255, Math.max(1, Math.floor((v * scale + 50) / 100))));
  const tables = [table(LUMA), table(COLOR)], dc = codes(DC), ac = codes(AC);
  let out = new Uint8Array(1 << 18), at = 0, hold = 0, held = 0;
  const byte = (b: number) => { if (at === out.length) { const more = new Uint8Array(at * 2); more.set(out); out = more; } out[at++] = b; };
  const segment = (marker: number, data: number[]) => [255, marker, (data.length + 2) >> 8, (data.length + 2) & 255, ...data].forEach(byte);
  const put = ([code, length]: Code) => {
    hold = (hold << length) | code; held += length;
    while (held >= 8) { const b = (hold >> (held - 8)) & 255; byte(b); if (b === 255) byte(0); held -= 8; }
    hold &= (1 << held) - 1;
  };
  const value = (v: number, size: number) => put([v < 0 ? v + (1 << size) - 1 : v, size]);
  [255, 0xd8].forEach(byte);
  segment(0xe0, [74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  tables.forEach((t, i) => segment(0xdb, [i, ...ZIG.map((z) => t[z])]));
  segment(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  segment(0xc4, [0, ...DC.bits, ...DC.of]);
  segment(0xc4, [0x10, ...AC.bits, ...AC.of]);
  segment(0xda, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]);
  const block = new Float32Array(64), half = new Float32Array(64), last = [0, 0, 0];
  /** `part`: 0 light, 1 and 2 color. `step`: 1 or 2 pixels for one value. */
  const encode = (part: number, x0: number, y0: number, step: number) => {
    const k = [[0.299, 0.587, 0.114], [-0.168736, -0.331264, 0.5], [0.5, -0.418688, -0.081312]][part], q = tables[part ? 1 : 0];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) {
        const i = (Math.min(height - 1, y0 + y * step + dy) * width + Math.min(width - 1, x0 + x * step + dx)) * 3;
        sum += pixels[i] * k[0] + pixels[i + 1] * k[1] + pixels[i + 2] * k[2];
      }
      block[y * 8 + x] = sum / step / step - (part ? 0 : 128);
    }
    for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += block[y * 8 + x] * COS[x * 8 + u]; half[y * 8 + u] = s; }
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let s = 0; for (let y = 0; y < 8; y++) s += half[y * 8 + u] * COS[y * 8 + v]; block[v * 8 + u] = Math.round(s / q[v * 8 + u]); }
    const size = (v: number) => 32 - Math.clz32(Math.abs(v)), diff = block[0] - last[part], n = size(diff);
    last[part] = block[0];
    put(dc[n]);
    if (n) value(diff, n);
    let zeros = 0;
    for (let i = 1; i < 64; i++) {
      const v = block[ZIG[i]];
      if (!v) { zeros++; continue; }
      for (; zeros > 15; zeros -= 16) put(ac[240]);
      const s = size(v);
      put(ac[zeros * 16 + s]);
      value(v, s);
      zeros = 0;
    }
    if (zeros) put(ac[0]);
  };
  for (let y = 0; y < height; y += 16) for (let x = 0; x < width; x += 16) {
    for (const [dx, dy] of [[0, 0], [8, 0], [0, 8], [8, 8]]) encode(0, x + dx, y + dy, 1);
    encode(1, x, y, 2); encode(2, x, y, 2);
  }
  put([127, 7]);
  [255, 0xd9].forEach(byte);
  return out.slice(0, at);
}
