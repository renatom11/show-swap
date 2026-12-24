// Draws what a vendor's phone sees over their glass case, from the demo's own cards: no real photo was ever in it. Used once, when the demo is made.
import { drawFace, type FaceCard } from "@/lib/post-art/face";
import { jpeg } from "@/lib/post-art/jpeg";
import { rect, round, sequence } from "@/lib/post-art/pen";
import { Raster } from "@/lib/post-art/raster";

const W = 1520, H = 1140, OUT = { width: 1400, height: 1050 };
/** The phone is held over the front edge: what lies further back is smaller. */
const DEEP = 0.2;
const TOP = 74, SIDE = 70;

/** `rows`: from the back of the case to its front. Returns the file and, row by row, where a finger touched each card in it, a little under its name, 0 to 1. */
export function glassCase(rows: readonly (readonly FaceCard[])[]): { bytes: Uint8Array<ArrayBuffer>; at: { x: number; y: number }[][] } {
  const pen = new Raster(W, H), next = sequence(211), wobble = (n: number) => (next() - 0.5) * 2 * n;
  // The rail, the cloth, and a step for every row.
  pen.fill(rect(0, 0, W, H), { from: [0, 0], to: [W, H], stops: [[0, "#8d9694"], [0.4, "#dfe4e2"], [0.55, "#aab2b0"], [1, "#717a78"]] });
  pen.fill(round(38, 40, W - 76, H - 80, 10), "#0c1512");
  pen.fill(rect(50, 52, W - 100, H - 104), { from: [0, 50], to: [0, H], stops: [[0, "#0d1a2b"], [1, "#1c3454"]] });
  const deep = (H - TOP * 2 + 28) / rows.length;
  const at = rows.map((row, r) => {
    const y0 = TOP + deep * r, wide = (W - SIDE * 2) / row.length;
    pen.fill(rect(50, y0 - 14, W - 100, deep), { from: [0, y0 - 14], to: [0, y0 + deep - 14], stops: [[0, "#0a1320"], [0.1, "#17304f"], [0.86, "#23446b"], [1, "#31588a"]] });
    return row.map((card, i) => {
      const shape = card.grader ? 84 / 139 : 5 / 7, high = Math.min(deep * 0.86, (wide * 0.92) / shape);
      const x = SIDE + wide * (i + 0.5) + wobble(5), y = y0 + deep * 0.47 + wobble(5);
      drawFace(pen, card, x, y, high, wobble(0.022));
      return { x: x / W, y: (y + high * 0.17) / H };
    });
  });
  // Ceiling lights in the glass.
  for (const [x, y, w] of [[250, 95, 210], [830, 70, 260], [1330, 110, 170]]) pen.at(x, y, -0.06, 1, () => { for (let i = 0; i < 9; i++) pen.fill(round(-w / 2 - i * 7, -9 - i * 5, w + i * 14, 18 + i * 10, 9 + i * 5), "#f4fbff", 0.045); });
  for (const [x, w, a] of [[180, 150, 0.05], [390, 46, 0.045], [1010, 210, 0.04]]) pen.fill([[x, 52, x + w, 52, x + w - 520, H - 52, x - 520, H - 52]], "#ffffff", a);

  // Through the lens: further back is smaller, the corners are darker, and there is grain.
  const { width, height } = OUT, out = new Uint8ClampedArray(width * height * 3), px = pen.pixels;
  const back = (v: number) => (v * (1 + DEEP)) / (1 + DEEP * v), across = (v: number) => 1 + DEEP * 0.42 * (1 - v);
  let seed = 7;
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1), from = back(v) * (H - 2), s = across(v), y1 = Math.floor(from), fy = from - y1;
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1), sx = (0.5 + (u - 0.5) * s / (1 + DEEP * 0.42)) * (W - 2), x1 = Math.floor(sx), fx = sx - x1, i = (y1 * W + x1) * 3, o = (y * width + x) * 3;
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const dark = 1.05 - 0.62 * ((u - 0.5) ** 2 + (v - 0.52) ** 2), grain = ((seed >> 16) % 9) - 4;
      for (let c = 0; c < 3; c++) {
        const top = px[i + c] * (1 - fx) + px[i + 3 + c] * fx, low = px[i + W * 3 + c] * (1 - fx) + px[i + W * 3 + 3 + c] * fx;
        out[o + c] = (top * (1 - fy) + low * fy) * dark * [1.03, 1, 0.94][c] + grain + 4;
      }
    }
  }
  const place = (p: { x: number; y: number }) => {
    // back() the other way round.
    const v = p.y / (1 + DEEP - DEEP * p.y);
    return { x: 0.5 + ((p.x - 0.5) * (1 + DEEP * 0.42)) / across(v), y: v };
  };
  return { bytes: jpeg(out, width, height, 70), at: at.map((r) => r.map(place)) };
}
