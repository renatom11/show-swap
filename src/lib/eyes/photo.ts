// Pictures from strangers' phones. The phone re-encodes them already (src/app/eyes/[id]/shrink.ts), but a request can be made without
// our page: so here the file is read piece by piece, and only the pieces that make up the picture are kept. Place, time, phone model,
// thumbnails, and anything hidden behind the end of the picture do not survive. No image library: nothing is decoded.
import { ValidationError } from "@/lib/data/errors";

export const MAX_PHOTO_BYTES = 200 * 1024;
/** The phone sends 1200 at most; a little room for other browsers' rounding. */
export const MAX_PHOTO_SIDE = 1280;
const MIN_PHOTO_SIDE = 16;

export interface CleanPhoto { bytes: Uint8Array; type: "image/jpeg" | "image/webp"; width: number; height: number }

const NOT_A_PICTURE = "That file is not a JPEG or WebP picture";
class Broken extends ValidationError {
  constructor() { super(NOT_A_PICTURE); }
}

const text = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const be16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const le24 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
const le32 = (b: Uint8Array, at: number) => (le24(b, at) | (b[at + 3] << 24)) >>> 0;

function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Tables, frame and scan headers. Of the "application" segments only the ones that say how to read the colors. */
function keptSegment(b: Uint8Array, marker: number, at: number): boolean {
  if (marker >= 0xe0 && marker <= 0xef) {
    if (marker === 0xe0) return text(b, at + 2, 5) === "JFIF\0";
    if (marker === 0xe2) return text(b, at + 2, 12) === "ICC_PROFILE\0";
    return marker === 0xee && text(b, at + 2, 5) === "Adobe";
  }
  return marker !== 0xfe;
}

function jpeg(b: Uint8Array): Omit<CleanPhoto, "type"> {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let size: { width: number; height: number } | null = null;
  let scans = 0;
  for (let at = 2; ; ) {
    if (b[at] !== 0xff) throw new Broken();
    while (b[at + 1] === 0xff) at++; // fill bytes
    const marker = b[at + 1];
    if (marker === undefined) throw new Broken();
    if (marker === 0xd9) {
      if (!size || !scans) throw new Broken();
      parts.push(b.subarray(at, at + 2));
      return { bytes: join(parts), ...size }; // whatever comes after the end is dropped
    }
    // No length: a restart or a second start has no business between segments.
    if (marker === 0 || marker === 1 || (marker >= 0xd0 && marker <= 0xd8)) throw new Broken();
    const length = be16(b, at + 2);
    let end = at + 2 + length;
    if (!(length >= 2) || end > b.length) throw new Broken();
    // Start of frame. C4, C8 and CC are other things.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (size || length < 8) throw new Broken();
      size = { height: be16(b, at + 5), width: be16(b, at + 7) };
    }
    if (marker === 0xda) {
      if (!size) throw new Broken();
      scans++;
      // The picture itself runs to the next marker; FF 00 and restarts are part of it.
      while (end < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++;
      if (end >= b.length) throw new Broken();
    }
    if (keptSegment(b, marker, at + 2)) parts.push(b.subarray(at, end));
    at = end;
  }
}

function webp(b: Uint8Array): Omit<CleanPhoto, "type"> {
  const total = le32(b, 4) + 8;
  if (total > b.length || total < 20) throw new Broken();
  const parts: Uint8Array[] = [];
  let size: { width: number; height: number } | null = null;
  let canvas: { width: number; height: number } | null = null;
  for (let at = 12; at + 8 <= total; ) {
    const kind = text(b, at, 4);
    const length = le32(b, at + 4);
    const body = at + 8;
    const end = body + length + (length % 2);
    if (body + length > total) throw new Broken();
    const chunk = b.slice(at, Math.min(end, b.length));
    if (kind === "VP8 ") {
      if (size || length < 10 || b[body + 3] !== 0x9d || b[body + 4] !== 0x01 || b[body + 5] !== 0x2a) throw new Broken();
      size = { width: (b[body + 6] | (b[body + 7] << 8)) & 0x3fff, height: (b[body + 8] | (b[body + 9] << 8)) & 0x3fff };
      parts.push(chunk);
    } else if (kind === "VP8L") {
      if (size || length < 5 || b[body] !== 0x2f) throw new Broken();
      const bits = le32(b, body + 1);
      size = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
      parts.push(chunk);
    } else if (kind === "VP8X") {
      if (canvas || parts.length || length < 10) throw new Broken();
      if (b[body] & 0x02) throw new ValidationError("Send a still picture, not a moving one");
      canvas = { width: le24(b, body + 4) + 1, height: le24(b, body + 7) + 1 };
      chunk[8] &= ~0x0c; // it no longer has EXIF or XMP
      parts.push(chunk);
    } else if (kind === "ALPH" || kind === "ICCP") parts.push(chunk);
    // EXIF, XMP and everything unknown stay behind.
    at = end;
  }
  if (!size || (canvas && (canvas.width !== size.width || canvas.height !== size.height))) throw new Broken();
  const inside = join(parts);
  const head = b.slice(0, 12);
  new DataView(head.buffer).setUint32(4, inside.length + 4, true);
  return { bytes: join([head, inside]), ...size };
}

/** The picture and nothing but the picture, or a ValidationError to show the person. */
export function cleanPhoto(input: Uint8Array, maxBytes = MAX_PHOTO_BYTES, maxSide = MAX_PHOTO_SIDE): CleanPhoto {
  if (input.length > maxBytes) throw new ValidationError("That picture is too big. Pick it again and we will shrink it");
  let out: CleanPhoto;
  if (input[0] === 0xff && input[1] === 0xd8 && input[2] === 0xff) out = { ...jpeg(input), type: "image/jpeg" };
  else if (input.length > 20 && text(input, 0, 4) === "RIFF" && text(input, 8, 4) === "WEBP") out = { ...webp(input), type: "image/webp" };
  else throw new Broken();
  const [short, long] = [Math.min(out.width, out.height), Math.max(out.width, out.height)];
  if (short < MIN_PHOTO_SIDE || long > maxSide) throw new ValidationError(short < MIN_PHOTO_SIDE ? "That picture is too small to show anything" : "That picture is too large. Pick it again and we will shrink it");
  return out;
}
