// Draws a picture without a canvas, for the server. Cloudflare has none, and no native modules either; one server answers everybody, so
// this has to be quick: outlines are turned into coverage in one pass over their edges and one over the pixels they touch.
import { TYPE } from "@/lib/post-art/type";
import type { Cut, Outline, Paint, Pen, Shape, TextStyle } from "./pen";
import { round } from "./pen";

type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

// ---- Letters ----

const kerns = new Map<string, number>();
for (const cut of Object.keys(TYPE) as Cut[]) for (const [a, groups] of Object.entries(TYPE[cut].kern)) for (const [v, rights] of groups) for (const b of rights) kerns.set(cut + a + b, v);
const known = (cut: Cut, c: string) => Object.hasOwn(TYPE[cut].glyphs, c);
const outlines = new Map<string, Shape>();

function glyph(cut: Cut, c: string): Shape {
  const key = cut + c;
  const had = outlines.get(key);
  if (had) return had;
  const out: Shape = [];
  let at: Outline = [], x = 0, y = 0, from = [0, 0];
  for (const [, letter, rest] of TYPE[cut].glyphs[c][1].matchAll(/([mlqz])([^mlqz]*)/g)) {
    // The day poster's letters close with "z", and the next step counts from where that contour began.
    if (letter === "z") { [x, y] = from; continue; }
    const n = (rest.match(/-?\d+/g) ?? []).map(Number);
    if (letter === "m") { at = []; out.push(at); x += n[0]; y += n[1]; at.push(x, y); from = [x, y]; } else if (letter === "l") { x += n[0]; y += n[1]; at.push(x, y); } else {
      const [cx, cy, ex, ey] = [x + n[0], y + n[1], x + n[2], y + n[3]];
      for (let i = 1; i <= 5; i++) { const t = i / 5, u = 1 - t; at.push(u * u * x + 2 * u * t * cx + t * t * ex, u * u * y + 2 * u * t * cy + t * t * ey); }
      x = ex; y = ey;
    }
  }
  outlines.set(key, out);
  return out;
}

// ---- Colors ----

const channels = new Map<string, readonly [number, number, number, number]>();
function rgba(color: string): readonly [number, number, number, number] {
  let c = channels.get(color);
  if (!c) {
    const n = (i: number) => parseInt(color.slice(i, i + 2), 16);
    c = [n(1), n(3), n(5), color.length > 7 ? n(7) / 255 : 1];
    if (channels.size > 2000) channels.clear();
    channels.set(color, c);
  }
  return c;
}

export class Raster implements Pen {
  /** Red, green, blue. */
  readonly pixels: Uint8ClampedArray;
  private m: Matrix = IDENTITY;
  private mask: { x0: number; y0: number; x1: number; y1: number; cover: Float32Array } | null = null;
  private readonly work: Float32Array;

  constructor(readonly width: number, readonly height: number) {
    this.pixels = new Uint8ClampedArray(width * height * 3);
    this.work = new Float32Array((width + 2) * height + 2);
  }

  writes(c: string): boolean { return known("display", c); }

  measure(text: string, cut: Cut, size: number, tracking = 0): number {
    let w = 0, before = "";
    for (const c of text) {
      if (!known(cut, c)) continue;
      w += TYPE[cut].glyphs[c][0] + (kerns.get(cut + before + c) ?? 0) + tracking * 1000;
      before = c;
    }
    return (w * size) / 1000;
  }

  text(x: number, y: number, text: string, s: TextStyle): void {
    const width = this.measure(text, s.cut, s.size, s.tracking);
    const k = s.size / 1000;
    let at = (s.anchor === "end" ? x - width : s.anchor === "middle" ? x - width / 2 : x) / k, before = "";
    const all: Shape = [];
    for (const c of text) {
      if (!known(s.cut, c)) continue;
      at += kerns.get(s.cut + before + c) ?? 0;
      for (const o of glyph(s.cut, c)) {
        const moved = new Array<number>(o.length);
        for (let i = 0; i < o.length; i += 2) { moved[i] = (o[i] + at) * k; moved[i + 1] = o[i + 1] * k + y; }
        all.push(moved);
      }
      at += TYPE[s.cut].glyphs[c][0] + (s.tracking ?? 0) * 1000;
      before = c;
    }
    this.fill(all, s.fill, s.alpha);
  }

  at(x: number, y: number, turn: number, scale: number, draw: () => void): void {
    const before = this.m, [a, b, c, d, e, f] = before;
    const cos = Math.cos(turn) * scale, sin = Math.sin(turn) * scale;
    this.m = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, a * x + c * y + e, b * x + d * y + f];
    try { draw(); } finally { this.m = before; }
  }

  inside(shape: Shape, draw: () => void): void {
    const box = this.cover(shape);
    if (!box) return;
    const w = box.x1 - box.x0, cover = new Float32Array(w * (box.y1 - box.y0));
    this.walk(box, (row, from, line) => { for (let i = 0; i < w; i++) cover[(row - box.y0) * w + i] = line[from + i]; });
    this.mask = { ...box, cover };
    try { draw(); } finally { this.mask = null; }
  }

  shadow(x: number, y: number, w: number, h: number, r: number, reach: number, alpha: number): void {
    // A few sheets, each a little larger and lighter. Together they fall off like a soft edge.
    const n = 5;
    for (let i = 0; i < n; i++) {
      const out = reach * ((i + 0.5) / n - 0.35);
      this.fill(round(x - out, y - out + reach * 0.42, w + out * 2, h + out * 2, Math.max(1, r + out)), "#000000", 1 - (1 - alpha) ** (1 / n));
    }
  }

  fill(shape: Shape, paint: Paint, alpha = 1): void {
    const box = this.cover(shape);
    if (!box) return;
    const { pixels, width, mask } = this;
    const flat = typeof paint === "string" ? rgba(paint) : null;
    const run = flat ? null : this.gradient(paint as Exclude<Paint, string>);
    const x0 = mask ? Math.max(box.x0, mask.x0) : box.x0, x1 = mask ? Math.min(box.x1, mask.x1) : box.x1;
    this.walk(box, (row, from, line) => {
      if (mask && (row < mask.y0 || row >= mask.y1)) return;
      for (let px = x0; px < x1; px++) {
        let a = line[from + px - box.x0] * alpha;
        if (a <= 0.002) continue;
        if (mask) a *= mask.cover[(row - mask.y0) * (mask.x1 - mask.x0) + px - mask.x0];
        const color = flat ?? run!(px + 0.5, row + 0.5);
        a *= color[3];
        const i = (row * width + px) * 3;
        if (a >= 0.998) { pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2]; } else {
          pixels[i] += (color[0] - pixels[i]) * a; pixels[i + 1] += (color[1] - pixels[i + 1]) * a; pixels[i + 2] += (color[2] - pixels[i + 2]) * a;
        }
      }
    });
  }

  private gradient(p: Exclude<Paint, string>): (x: number, y: number) => readonly [number, number, number, number] {
    const [a, b, c, d, e, f] = this.m;
    const to = (q: readonly [number, number]) => [a * q[0] + c * q[1] + e, b * q[0] + d * q[1] + f];
    const [x0, y0] = to(p.from), [x1, y1] = to(p.to);
    const len = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1;
    // Looked up, not worked out per pixel.
    const table = Array.from({ length: 129 }, (_, i): [number, number, number, number] => {
      const t = i / 128;
      let k = p.stops.findIndex(([at]) => at >= t);
      if (k < 0) k = p.stops.length - 1;
      const [t1, c1] = p.stops[k], [t0, c0] = p.stops[Math.max(0, k - 1)];
      const u = t1 > t0 ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : 1, from = rgba(c0), til = rgba(c1);
      return [0, 1, 2, 3].map((j) => from[j] + (til[j] - from[j]) * u) as [number, number, number, number];
    });
    return (x, y) => table[Math.max(0, Math.min(128, Math.round((((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / len) * 128)))];
  }

  /** Adds up, per pixel, how much its row's coverage changes there. Null when nothing is on the picture. */
  private cover(shape: Shape): { x0: number; y0: number; x1: number; y1: number } | null {
    const [a, b, c, d, e, f] = this.m;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const moved = shape.map((o) => {
      const out = new Float64Array(o.length);
      for (let i = 0; i < o.length; i += 2) {
        const x = a * o[i] + c * o[i + 1] + e, y = b * o[i] + d * o[i + 1] + f;
        out[i] = x; out[i + 1] = y;
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      return out;
    });
    const box = { x0: Math.max(0, Math.floor(minX)), y0: Math.max(0, Math.floor(minY)), x1: Math.min(this.width, Math.ceil(maxX) + 1), y1: Math.min(this.height, Math.ceil(maxY) + 1) };
    if (!(box.x1 > box.x0 && box.y1 > box.y0)) return null;
    const w = box.x1 - box.x0 + 1, h = box.y1 - box.y0, acc = this.work;
    acc.fill(0, 0, w * h + 1);
    for (const o of moved) {
      const n = o.length;
      for (let i = 0; i < n; i += 2) {
        const j = i + 2 < n ? i + 2 : 0;
        this.edge(o[i] - box.x0, o[i + 1] - box.y0, o[j] - box.x0, o[j + 1] - box.y0, w, h);
      }
    }
    return box;
  }
  private edge(xa: number, ya: number, xb: number, yb: number, w: number, h: number): void {
    if (ya === yb) return;
    const acc = this.work;
    const dir = ya < yb ? 1 : -1;
    if (dir < 0) { [xa, ya, xb, yb] = [xb, yb, xa, ya]; }
    const slope = (xb - xa) / (yb - ya);
    let x = ya < 0 ? xa - ya * slope : xa;
    const limit = w - 1;
    for (let y = Math.max(0, Math.floor(ya)); y < Math.min(h, Math.ceil(yb)); y++) {
      const dy = Math.min(y + 1, yb) - Math.max(y, ya);
      if (dy <= 0) continue;
      const next = x + slope * dy, part = dy * dir;
      // Off the left edge counts as on it; off the right edge does not count.
      const lo = Math.max(0, Math.min(limit, Math.min(x, next))), hi = Math.max(0, Math.min(limit, Math.max(x, next)));
      x = next;
      const row = y * w, i0 = Math.floor(lo), i1 = Math.ceil(hi);
      if (i1 <= i0 + 1) {
        const mid = (lo + hi) / 2 - i0;
        acc[row + i0] += part * (1 - mid);
        if (i0 + 1 < w) acc[row + i0 + 1] += part * mid;
      } else {
        const s = 1 / (hi - lo), f0 = lo - i0, a0 = 0.5 * s * (1 - f0) ** 2, f1 = hi - i1 + 1, am = 0.5 * s * f1 * f1;
        acc[row + i0] += part * a0;
        if (i1 === i0 + 2) acc[row + i0 + 1] += part * (1 - a0 - am);
        else {
          const a1 = s * (1.5 - f0);
          acc[row + i0 + 1] += part * (a1 - a0);
          for (let k = i0 + 2; k < i1 - 1; k++) acc[row + k] += part * s;
          acc[row + i1 - 1] += part * (1 - (a1 + (i1 - i0 - 3) * s) - am);
        }
        if (i1 < w) acc[row + i1] += part * am;
      }
    }
  }
  /** Turns the changes into coverage, row by row. */
  private walk(box: { x0: number; y0: number; x1: number; y1: number }, row: (y: number, from: number, line: Float32Array) => void): void {
    const w = box.x1 - box.x0 + 1, acc = this.work;
    for (let y = box.y0; y < box.y1; y++) {
      const from = (y - box.y0) * w;
      let sum = 0;
      for (let i = from; i < from + w; i++) { sum += acc[i]; const c = sum < 0 ? -sum : sum; acc[i] = c > 1 ? 1 : c; }
      row(y, from, acc);
    }
  }
}
