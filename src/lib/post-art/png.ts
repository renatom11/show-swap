import { deflateSync } from "node:zlib";

const crcs = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < data.length + 8; i++) crc = crcs[(crc ^ out[i]) & 255] ^ (crc >>> 8);
  view.setUint32(data.length + 8, (crc ^ 0xffffffff) >>> 0);
  return out;
}

/** Red, green, blue in, a PNG file out. */
export function png(pixels: Uint8ClampedArray, width: number, height: number): Uint8Array<ArrayBuffer> {
  const line = width * 3, raw = new Uint8Array((line + 1) * height);
  // Links want small files. Nobody sees whether a color is one of 256 or one of 64 steps in a gradient, and the file is a third smaller.
  const of = (i: number) => pixels[i] & 0xfc;
  for (let y = 0; y < height; y++) {
    const to = y * (line + 1), from = y * line;
    // As the difference to the row above, or to the pixel before: whichever is smaller.
    let up = 0, left = 0;
    for (let i = 0; i < line; i += 5) {
      const v = of(from + i);
      up += Math.abs(v - (y ? of(from + i - line) : 0));
      left += Math.abs(v - (i > 2 ? of(from + i - 3) : 0));
    }
    raw[to] = up <= left ? 2 : 1;
    if (up <= left) for (let i = 0; i < line; i++) raw[to + 1 + i] = of(from + i) - (y ? of(from + i - line) : 0);
    else for (let i = 0; i < line; i++) raw[to + 1 + i] = of(from + i) - (i > 2 ? of(from + i - 3) : 0);
  }
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, width); view.setUint32(4, height);
  head.set([8, 2, 0, 0, 0], 8);
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
