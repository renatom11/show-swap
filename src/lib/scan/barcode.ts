// Reads the two striped codes of slab labels, Interleaved 2 of 5 and Code 128, from one camera picture. Pure and small, so it works
// before (and without) anything else being loaded. QR codes are read by the browser or by zxing-cpp, see src/components/scan/reader.ts.
//
// Why not zxing-cpp for these too: it looks along rows and columns, so a low, wide barcode is lost once the label is turned about ten
// degrees, and one row at a time is not enough in bad light. This finds where the stripes are and which way they run, then averages along
// them. decode.test.ts compares the two on the same pictures.

/** Grey values, row by row. */
export interface Gray { data: ArrayLike<number>; width: number; height: number }
export interface Read { text: string; format: "itf" | "code_128" }

// ---- Where are stripes, and which way do they run ----

const BLOCK = 24;
interface Region { x: number; y: number; /** Across the stripes, radians. */ angle: number; /** From the middle to the ends, across and along the stripes. */ half: number; tall: number; score: number }

/** Regions full of parallel edges, best first. Noise has edges in every direction and cancels itself out. */
export function findStripes({ data, width, height }: Gray, most = 3): Region[] {
  const cols = Math.floor(width / BLOCK), rows = Math.floor(height / BLOCK);
  if (cols < 3 || rows < 3) return [];
  const diff = new Float32Array(cols * rows), cross = new Float32Array(cols * rows);
  for (let y = 2; y < rows * BLOCK - 2; y += 2) {
    const row = Math.floor(y / BLOCK) * cols;
    for (let x = 2; x < cols * BLOCK - 2; x += 2) {
      const p = y * width + x;
      const gx = data[p + 1] - data[p - 1] + data[p + width + 1] - data[p + width - 1];
      const gy = data[p + width] - data[p - width] + data[p + width + 1] - data[p - width + 1];
      const b = row + Math.floor(x / BLOCK);
      diff[b] += gx * gx - gy * gy;
      cross[b] += 2 * gx * gy;
    }
  }
  const energy = diff.map((d, i) => Math.hypot(d, cross[i]));
  const used = new Uint8Array(cols * rows);
  const out: Region[] = [];
  while (out.length < most) {
    let best = -1;
    for (let i = 0; i < energy.length; i++) if (!used[i] && (best < 0 || energy[i] > energy[best])) best = i;
    if (best < 0 || energy[best] <= 0) break;
    // The neighbours that run the same way, from the strongest block outwards.
    const floor = energy[best] * 0.12;
    const cells = [best];
    used[best] = 1;
    let d = 0, c = 0;
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k], cx = i % cols, cy = (i - cx) / cols;
      d += diff[i];
      c += cross[i];
      const size = Math.hypot(d, c);
      for (let ny = Math.max(0, cy - 1); ny <= Math.min(rows - 1, cy + 1); ny++) for (let nx = Math.max(0, cx - 1); nx <= Math.min(cols - 1, cx + 1); nx++) {
        const n = ny * cols + nx;
        if (used[n] || energy[n] < floor || (diff[n] * d + cross[n] * c) / (energy[n] * size) < 0.8) continue;
        used[n] = 1;
        cells.push(n);
      }
    }
    if (cells.length < 2) continue;
    const angle = Math.atan2(c, d) / 2, cos = Math.cos(angle), sin = Math.sin(angle);
    let sx = 0, sy = 0, sum = 0;
    for (const i of cells) { sx += energy[i] * (i % cols); sy += energy[i] * Math.floor(i / cols); sum += energy[i]; }
    const mx = sx / sum, my = sy / sum;
    let half = 0, tall = 0;
    for (const i of cells) {
      const dx = (i % cols) - mx, dy = Math.floor(i / cols) - my;
      half = Math.max(half, Math.abs(dx * cos + dy * sin));
      tall = Math.max(tall, Math.abs(dy * cos - dx * sin));
    }
    out.push({ x: (mx + 0.5) * BLOCK, y: (my + 0.5) * BLOCK, angle, half: (half + 2.5) * BLOCK, tall: (tall + 0.5) * BLOCK, score: sum });
  }
  return out;
}

// ---- From a line across the stripes to the widths of bars and gaps ----

const STEP = 0.5;
/** Brightness along a line, each value averaged over `spread` pixels to both sides along the stripes. */
function profile({ data, width, height }: Gray, r: Region, offset: number, spread: number): Float32Array {
  const dx = Math.cos(r.angle), dy = Math.sin(r.angle);
  const n = Math.floor((2 * r.half) / STEP);
  const out = new Float32Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const t = i * STEP - r.half;
    let sum = 0, seen = 0;
    for (let s = -spread; s <= spread; s++) {
      const x = r.x + dx * t - dy * (offset + s), y = r.y + dy * t + dx * (offset + s);
      const X = Math.floor(x), Y = Math.floor(y);
      if (X < 0 || Y < 0 || X >= width - 1 || Y >= height - 1) continue;
      const fx = x - X, fy = y - Y, p = Y * width + X;
      sum += (data[p] * (1 - fx) + data[p + 1] * fx) * (1 - fy) + (data[p + width] * (1 - fx) + data[p + width + 1] * fx) * fy;
      seen++;
    }
    last = out[i] = seen ? sum / seen : last;
  }
  return out;
}

/** Undo some of the blur: out of focus, a thin bar is a shallow dip that never reaches the threshold. */
function sharpen(v: Float32Array, radius: number, strength: number): Float32Array {
  const out = new Float32Array(v.length);
  let sum = 0;
  const at = (i: number) => v[Math.min(v.length - 1, Math.max(0, i))];
  for (let i = -radius; i <= radius; i++) sum += at(i);
  for (let i = 0; i < v.length; i++) {
    out[i] = v[i] + strength * (v[i] - sum / (2 * radius + 1));
    sum += at(i + radius + 1) - at(i - radius);
  }
  return out;
}

const WINDOW = 36;
/** `w`: widths, the first and the last dark, in turn. `before` and `after`: how much paper there is outside them. Edges are placed between two samples. */
export interface Line { w: number[]; before: number; after: number }
export function widths(v: ArrayLike<number>): Line {
  const n = v.length;
  const level = new Float32Array(n);
  let widest = 0;
  const swing = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let lo = Infinity, hi = -Infinity;
    for (let k = Math.max(0, i - WINDOW), end = Math.min(n, i + WINDOW + 1); k < end; k++) { if (v[k] < lo) lo = v[k]; if (v[k] > hi) hi = v[k]; }
    level[i] = (lo + hi) / 2;
    swing[i] = hi - lo;
    if (swing[i] > widest) widest = swing[i];
  }
  const out: number[] = [];
  let edge = -1, dark = false, before = 0;
  for (let i = 1; i < n; i++) {
    // Where nothing much changes there are no bars, only paper.
    const is = swing[i] > widest * 0.25 && v[i] < level[i];
    if (is === dark) continue;
    const a = v[i - 1] - level[i - 1], b = v[i] - level[i];
    const at = i - 1 + (a * b < 0 ? a / (a - b) : 0.5);
    if (edge >= 0) out.push(at - edge);
    else before = at;
    edge = at;
    dark = is;
  }
  // Cut off in the middle of a bar: whatever it was, it did not end here.
  if (dark) { out.push(n - edge); return { w: out, before, after: 0 }; }
  return { w: out, before, after: edge < 0 ? 0 : n - edge };
}

// ---- Interleaved 2 of 5: five bars are one digit, the five gaps between them the next; two of each five are wide ----

const TWO_OF_FIVE = new Map(["00110", "10001", "01001", "11000", "00101", "10100", "01100", "00011", "10010", "01010"].map((w, i) => [w, i]));
/** Fewer digits than this is more likely to be print than a code. */
const ITF_LEAST = 6;
/** The standard asks for ten; the edge of a label can be nearer than that. */
const QUIET = 5;

function fiveOf(w: readonly number[], from: number): number {
  const five = [w[from], w[from + 2], w[from + 4], w[from + 6], w[from + 8]];
  const s = [...five].sort((a, b) => a - b);
  if (s[3] < 1.35 * s[2] || s[4] > 1.8 * s[3] || s[2] > 2.2 * s[0]) return -1;
  const cut = (s[2] + s[3]) / 2;
  return TWO_OF_FIVE.get(five.map((x) => (x > cut ? "1" : "0")).join("")) ?? -1;
}
/** With no check digit, half a code looks like a shorter one. So both ends have to be there, each with its paper. */
function readItf({ w, before, after }: Line): string | null {
  for (let s = 0; s + 4 + 10 * (ITF_LEAST / 2) + 3 <= w.length; s += 2) {
    const thin = (w[s] + w[s + 1] + w[s + 2] + w[s + 3]) / 4;
    if ((s > 0 ? w[s - 1] : before) < QUIET * thin) continue;
    if ([0, 1, 2, 3].some((k) => Math.abs(w[s + k] - thin) > 0.6 * thin)) continue;
    let i = s + 4;
    let text = "";
    for (; i + 10 <= w.length; i += 10) {
      const a = fiveOf(w, i), b = fiveOf(w, i + 1);
      if (a < 0 || b < 0) break;
      // The size of a digit pair hardly changes from one to the next.
      const pair = w.slice(i, i + 10).reduce((x, y) => x + y, 0);
      if (pair < 9 * thin || pair > 26 * thin) break;
      text += `${a}${b}`;
    }
    const stop = text.length >= ITF_LEAST && i + 3 <= w.length && w[i] > 1.4 * w[i + 1] && w[i] > 1.4 * w[i + 2] && (i + 3 === w.length ? after : w[i + 3]) > QUIET * thin;
    if (stop) return text;
  }
  return null;
}

// ---- Code 128: six widths add up to eleven modules ----

const PATTERNS = (
  "212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222123122123221223211221132221231213212223112312131" +
  "311222321122321221312212322112322211212123212321232121111323131123131321112313132113132311211313231113231311112133112331132131113123113321133121" +
  "313121211331231131213113213311213131311123311321331121312113312311332111314111221411431111111224111422121124121421141122141221112214112412122114" +
  "122411142112142211241211221114413111241112134111111242121142121241114212124112124211411212421112421211212141214121412121111143111341131141114113" +
  "114311411113411311113141114131311141411131211412211214211232"
).match(/\d{6}/g)!.map((p) => [...p].map(Number));

function symbol(w: readonly number[], at: number): number {
  let total = 0;
  for (let k = 0; k < 6; k++) total += w[at + k];
  let best = -1, least = 2.2;
  for (let c = 0; c < PATTERNS.length; c++) {
    let off = 0;
    for (let k = 0; k < 6 && off < least; k++) off += Math.abs(PATTERNS[c][k] - (w[at + k] * 11) / total);
    if (off < least) { least = off; best = c; }
  }
  return best;
}
const isStop = (w: readonly number[], at: number) => {
  let total = 0;
  for (let k = 0; k < 7; k++) total += w[at + k];
  return [2, 3, 3, 1, 1, 1, 2].every((m, k) => Math.abs(m - (w[at + k] * 13) / total) < 0.8);
};
function readCode128(w: readonly number[]): string | null {
  for (let s = 0; s + 6 * 4 + 7 <= w.length; s += 2) {
    const start = symbol(w, s);
    if (start < 103) continue;
    const codes = [start];
    let i = s + 6, ended = false;
    for (; i + 7 <= w.length; i += 6) {
      if (isStop(w, i)) { ended = true; break; }
      const c = symbol(w, i);
      if (c < 0 || c > 102) break;
      codes.push(c);
    }
    if (!ended || codes.length < 4) continue;
    const check = codes.pop()!;
    if (codes.reduce((sum, c, k) => sum + c * Math.max(1, k), 0) % 103 !== check) continue;
    const text = letters(codes);
    if (text) return text;
  }
  return null;
}
function letters(codes: readonly number[]): string {
  let set = "ABC"[codes[0] - 103];
  let once = "";
  let out = "";
  for (const c of codes.slice(1)) {
    const now = once || set;
    once = "";
    if (now === "C" && c < 100) out += String(c).padStart(2, "0");
    else if (c === 99) set = "C";
    else if (c === 100 && now !== "B") set = "B";
    else if (c === 101 && now !== "A") set = "A";
    else if (c === 98) once = now === "A" ? "B" : "A";
    else if (c < 96) out += now === "A" && c > 63 ? "" : String.fromCharCode(c + 32);
  }
  return out;
}

// ---- All together ----

/**
 * What striped codes are in the picture. Interleaved 2 of 5 has no check digit, so a text counts only when two different lines through
 * the code say the same; for Code 128 its own check digit and one more line.
 */
export function readStripes(img: Gray): Read[] {
  const out: Read[] = [];
  for (const r of findStripes(img)) {
    const votes = new Map<string, number>();
    const reach = Math.max(4, r.tall * 0.6);
    let found = false;
    look: for (const spread of [Math.min(6, Math.ceil(reach / 3)), 1]) for (const f of [0, 0.35, -0.35, 0.7, -0.7]) {
      let voted = false;
      const line = profile(img, r, f * reach, spread);
      for (const [radius, strength] of [[0, 0], [6, 2.5], [9, 6]]) {
        if (voted) break; // one line, one vote
        const seen = widths(strength ? sharpen(line, radius, strength) : line);
        if (seen.w.length < 27 || seen.w.length > 400) continue;
        for (const way of [seen, { w: [...seen.w].reverse(), before: seen.after, after: seen.before }]) {
          const c = readCode128(way.w), i = c ? null : readItf(way);
          const text = c ?? i;
          if (!text) continue;
          const key = `${c ? "code_128" : "itf"}|${text}`;
          const n = (votes.get(key) ?? 0) + 1;
          votes.set(key, n);
          voted = true;
          if (n < 2) break;
          out.push({ text, format: c ? "code_128" : "itf" });
          found = true;
          break look;
        }
      }
    }
    if (found) break;
  }
  return out;
}
