// Test pictures (not used by the app): the right structure with nothing worth looking at inside.
const seg = (marker: number, body: readonly number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
export const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const frame = (w: number, h: number) => seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]);
const SCAN = [...seg(0xda, [1, 1, 0, 0, 63, 0]), 1, 2, 0xff, 0x00, 3, 0xff, 0xd0, 4];

export function fakeJpeg(over: { w?: number; h?: number; extra?: number[]; after?: number[]; pad?: number } = {}): Uint8Array {
  const { w = 900, h = 1200, extra = [], after = [], pad = 0 } = over;
  return new Uint8Array([0xff, 0xd8, ...seg(0xe0, [...ascii("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]), ...extra, ...seg(0xdb, Array(65).fill(1)), ...frame(w, h), ...SCAN, ...Array(pad).fill(7), 0xff, 0xd9, ...after]);
}
/** A segment with a place and a phone in it. */
export const exif = seg(0xe1, ascii("Exif\0\0 GPS 42.48 -83.47 SecretPhone"));
export const comment = seg(0xfe, ascii("SecretComment"));

const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255);
export const chunk = (kind: string, body: readonly number[]) => [...ascii(kind), ...le(body.length, 4), ...body, ...(body.length % 2 ? [0] : [])];
export const vp8 = (w: number, h: number) => chunk("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, ...le(w, 2), ...le(h, 2), 5, 6, 7]);
export const vp8x = (flags: number, w: number, h: number) => chunk("VP8X", [flags, 0, 0, 0, ...le(w - 1, 3), ...le(h - 1, 3)]);
export function fakeWebp(chunks: number[] = vp8(900, 1200), after: number[] = []): Uint8Array {
  return new Uint8Array([...ascii("RIFF"), ...le(chunks.length + 4, 4), ...ascii("WEBP"), ...chunks, ...after]);
}
