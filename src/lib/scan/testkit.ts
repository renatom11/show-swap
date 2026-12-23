// Pictures of slab labels, for tests: a code drawn by an encoder, seen by a made-up camera at an angle, out of focus, in bad light.
// These are drawings. They say how the decoder copes with angle, blur, light and noise, not how it does on a real slab.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { prepareZXingModule as prepareWriter, writeBarcode } from "zxing-wasm/writer";

export type CodeKind = "ITF" | "Code128" | "QRCode";
/** true: dark. */
export type Matrix = boolean[][];
export interface GrayImage { data: Uint8ClampedArray; width: number; height: number }

const require = createRequire(import.meta.url);
/** Compiled by hand: the package would fetch its own from a CDN. */
export function wasmBytes(which: "reader" | "writer"): ArrayBuffer {
  const b = readFileSync(require.resolve(`zxing-wasm/${which}/zxing_${which}.wasm`));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}
let writer = false;

/** One module per cell. Barcodes are a fifth as high as they are wide, about as on a label. */
export async function encode(kind: CodeKind, text: string): Promise<Matrix> {
  if (!writer) { prepareWriter({ overrides: { wasmBinary: wasmBytes("writer") } }); writer = true; }
  const { symbol, error } = await writeBarcode(text, { format: kind });
  if (error) throw new Error(error);
  const rows = Array.from({ length: symbol.height }, (_, y) => Array.from({ length: symbol.width }, (_, x) => symbol.data[y * symbol.width + x] < 128));
  if (kind === "QRCode") return rows;
  const dark = rows.reduce((a, b) => (b.filter(Boolean).length > a.filter(Boolean).length ? b : a));
  const line = dark.slice(dark.indexOf(true), dark.lastIndexOf(true) + 1);
  return Array.from({ length: Math.round(line.length / 5) }, () => line);
}

export interface Shot {
  /** Camera pixels per module, straight on. The one number that matters most: how close the phone is. */
  scale?: number;
  /** Turned in the picture, degrees. */
  angle?: number;
  /** Tilted away from the camera, degrees. */
  tilt?: number;
  /** Out of focus: sigma in camera pixels. */
  blur?: number;
  /** 1: well lit. 0.2: a fifth of the light, so a fifth of the difference between black and white. */
  light?: number;
  /** Sigma of the noise, of 255. */
  noise?: number;
  /** A reflection on the plastic: how much of the code's width it washes out. */
  glare?: number;
  /** Loud pictures around the label: the card in the slab and the ones next to it. */
  busy?: boolean;
  seed?: number;
  width?: number;
  height?: number;
}

/** Small and repeatable. */
export function random(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** What a camera sees: a table, a slab with a label, the code on the label. */
export function photograph(code: Matrix, shot: Shot = {}): GrayImage {
  const { scale = 3, angle = 0, tilt = 0, blur = 0, light = 1, noise = 0, glare = 0, busy = false, seed = 1, width = 1280, height = 720 } = shot;
  const cw = code[0].length, ch = code.length;
  const a = (angle * Math.PI) / 180, t = (tilt * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  /** Distance of the camera in modules: a phone's lens, about 1.1 picture widths of focal length. */
  const far = (1.1 * width) / scale;
  // The label: code in the middle with a white margin, lines of print above and below. Everything else is the slab and the table.
  const lw = cw / 2 + 12, lh = ch / 2 + 12;
  const print = random(99);
  const marks = Array.from({ length: 400 }, () => print() < 0.45);
  const art = Array.from({ length: 397 }, () => print());
  const paper = (x: number, y: number): number => {
    const cx = x + cw / 2, cy = y + ch / 2;
    if (cx >= 0 && cy >= 0 && cx < cw && cy < ch) return code[Math.floor(cy)][Math.floor(cx)] ? 25 : 235;
    if (busy && (Math.abs(x) > lw + 4 || Math.abs(y) > lh + 4)) return art[(Math.floor((x + y * 0.3) / 6 + 500) * 31 + Math.floor((y - x * 0.2) / 9 + 500) * 17) % art.length] * 255;
    if (Math.abs(x) > lw || Math.abs(y) > lh) return Math.abs(x) > lw + 8 || Math.abs(y) > lh + 40 ? 95 : 150;
    const dy = Math.abs(y) - ch / 2;
    if (dy > 5 && dy < 9 && marks[Math.floor(x + lw) + (y > 0 ? 200 : 0)]) return 40;
    return 235;
  };
  const out = new Float32Array(width * height);
  const N = 3;
  for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
    let sum = 0;
    for (let i = 0; i < N * N; i++) {
      const u = (px + ((i % N) + 0.5) / N - width / 2) / (scale * far), v = (py + (Math.floor(i / N) + 0.5) / N - height / 2) / (scale * far);
      // A ray through the pixel meets the plane that is tilted about the vertical axis.
      const d = far / (1 - u * Math.tan(t));
      const X = (u * d) / Math.cos(t), Y = v * d;
      const x = cos * X + sin * Y, y = -sin * X + cos * Y;
      let g = paper(x, y);
      if (glare) { const w = Math.abs(x - cw * 0.2 + y * 0.5) / ((cw * glare) / 2); if (w < 1) g += (250 - g) * (1 - w * w); }
      sum += g;
    }
    out[py * width + px] = sum / (N * N);
  }
  let img: Float32Array = out;
  if (blur) {
    const r = Math.ceil(blur * 3);
    const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * blur * blur)));
    const total = k.reduce((x, y) => x + y, 0);
    for (const across of [true, false]) {
      const next = new Float32Array(width * height);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) {
          const xx = across ? Math.min(width - 1, Math.max(0, x + i)) : x, yy = across ? y : Math.min(height - 1, Math.max(0, y + i));
          s += img[yy * width + xx] * k[i + r];
        }
        next[y * width + x] = s / total;
      }
      img = next;
    }
  }
  const rnd = random(seed);
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i++) {
    const n = noise ? noise * Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd()) : 0;
    data[i] = img[i] * light + 6 + n;
  }
  return { data, width, height };
}

export function toImageData(img: GrayImage): ImageData {
  const rgba = new Uint8ClampedArray(img.data.length * 4);
  for (let i = 0; i < img.data.length; i++) { rgba[4 * i] = rgba[4 * i + 1] = rgba[4 * i + 2] = img.data[i]; rgba[4 * i + 3] = 255; }
  return { data: rgba, width: img.width, height: img.height, colorSpace: "srgb" } as ImageData;
}
