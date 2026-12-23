// Letters as shapes. The poster is an SVG that has to look the same as a picture on any phone: an SVG inside an <img> or a canvas
// cannot use the page's fonts, and Safari draws one with a font packed into it before that font is ready. So there is no font: each
// letter is its outline (./type.ts), measured here, which also lets the server fit a headline exactly. A letter Archivo does not have
// (Japanese, an emoji) is drawn by the phone's own font, squeezed into the room set aside for it.
import { TYPE, type Cut } from "@/lib/day-art/type";

export type { Cut } from "@/lib/day-art/type";
const kerns = new Map<string, number>();
for (const cut of Object.keys(TYPE) as Cut[]) {
  for (const [a, groups] of Object.entries(TYPE[cut].kern)) for (const [v, rights] of groups) for (const b of rights) kerns.set(`${cut}${a}${b}`, v);
}
const kern = (cut: Cut, a: string, b: string) => kerns.get(cut + a + b) ?? 0;
const known = (cut: Cut, c: string) => Object.hasOwn(TYPE[cut].glyphs, c);
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}\uFF00-\uFFEF]/u;
const advance = (cut: Cut, c: string) => (known(cut, c) ? TYPE[cut].glyphs[c][0] : /\p{M}/u.test(c) ? 0 : WIDE.test(c) ? 1000 : 640);

/** Width at size 1. */
export function measure(text: string, cut: Cut, tracking = 0): number {
  let w = 0, before = "";
  for (const c of text) { w += advance(cut, c) + kern(cut, before, c) + tracking * 1000; before = c; }
  return w / 1000;
}
/** Shortened to fit, with "…". */
export function cut(text: string, style: Cut, size: number, width: number): string {
  if (measure(text, style) * size <= width) return text;
  const chars = [...text];
  while (chars.length > 1 && measure(`${chars.join("").trimEnd()}…`, style) * size > width) chars.pop();
  return `${chars.join("").replace(/[\s&,.-]+$/, "")}…`;
}

/** At most `lines` lines no wider than `width`, about as long as each other, or null when it does not fit. */
export function wrap(text: string, style: Cut, size: number, width: number, lines: number): string[] | null {
  const words = text.split(" ").filter(Boolean);
  if (!words.length) return [];
  const w = words.map((x) => measure(x, style) * size), space = measure(" ", style) * size;
  if (w.some((x) => x > width)) return null;
  // How few lines it can be, then the breaks that leave the least ragged edge.
  let need = 1;
  for (let i = 0, at = 0; i < w.length; i++) { if (at && at + space + w[i] > width) { need++; at = w[i]; } else at += (at ? space : 0) + w[i]; }
  if (need > lines) return null;
  const n = words.length;
  const best: { cost: number; from: number }[][] = [Array.from({ length: n + 1 }, (_, i) => ({ cost: i ? Infinity : 0, from: 0 }))];
  for (let k = 1; k <= need; k++) {
    best.push(Array.from({ length: n + 1 }, () => ({ cost: Infinity, from: 0 })));
    for (let to = 1; to <= n; to++) {
      let long = -space;
      for (let from = to - 1; from >= 0; from--) {
        long += space + w[from];
        if (long > width) break;
        // A sentence that ends inside a line is better off ending the line.
        const cost = best[k - 1][from].cost + ((width - long) / width) ** 2 + (from && /[.!?]$/.test(words[from - 1]) ? -0.06 : 0);
        if (cost < best[k][to].cost) best[k][to] = { cost, from };
      }
    }
  }
  const out: string[] = [];
  for (let k = need, to = n; k > 0; k--) { const { from } = best[k][to]; out.unshift(words.slice(from, to).join(" ")); to = from; }
  return out;
}
/** The largest size (of those from `most` down to `least`) at which it fits. A word that is too long even then is shortened. */
export function fit(text: string, style: Cut, room: { width: number; height: number; lines: number; lead: number; most: number; least: number }): { size: number; lines: string[] } {
  let first: { size: number; lines: string[] } | null = null;
  for (let size = room.most; size >= room.least; size -= 2) {
    if (first && size < first.size * 0.8) break;
    const lines = wrap(text, style, size, room.width, Math.min(room.lines, Math.floor(room.height / (size * room.lead) + 0.001)));
    if (!lines) continue;
    // One word alone between longer lines looks like a mistake: a little smaller may do better.
    if (lines.length < 3 || lines.slice(0, -1).every((l) => measure(l, style) * size > room.width * 0.5)) return { size, lines };
    first ??= { size, lines };
  }
  if (first) return first;
  const size = room.least;
  const words = text.split(" ").map((x) => cut(x, style, size, room.width));
  const most = Math.max(1, Math.min(room.lines, Math.floor(room.height / (size * room.lead) + 0.001)));
  for (let n = words.length; n > 0; n--) {
    const lines = wrap(n === words.length ? words.join(" ") : `${words.slice(0, n).join(" ").replace(/[\s,;:]+$/, "")}…`, style, size, room.width, most);
    if (lines) return { size, lines };
  }
  return { size, lines: [cut(text, style, size, room.width)] };
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "");
const r = (n: number) => String(Math.round(n * 100) / 100);

export interface TextStyle { cut: Cut; size: number; fill: string; anchor?: "start" | "middle" | "end"; tracking?: number; opacity?: number }
/** Writes text, and remembers which letters were used: each is defined once, however often it appears. */
export class Letters {
  private readonly used = new Map<string, string>();
  private id(style: Cut, c: string): string {
    const key = `${style[0]}${c.codePointAt(0)!.toString(36)}`;
    if (!this.used.has(key)) this.used.set(key, TYPE[style].glyphs[c][1]);
    return key;
  }
  /** `y` is the baseline. */
  text(x: number, y: number, text: string, s: TextStyle): string {
    const width = measure(text, s.cut, s.tracking) * s.size;
    const left = s.anchor === "end" ? x - width : s.anchor === "middle" ? x - width / 2 : x;
    let at = 0, before = "", marks = "", strange = "", from = 0;
    const flush = () => {
      if (strange) marks += `<text x="${from}" y="0" font-size="1000" font-weight="700" font-family="system-ui,-apple-system,'Hiragino Sans','Noto Sans JP',sans-serif" textLength="${Math.round(at - from)}" lengthAdjust="spacingAndGlyphs">${esc(strange)}</text>`;
      strange = "";
    };
    for (const c of text) {
      at += kern(s.cut, before, c);
      if (known(s.cut, c)) {
        flush();
        if (TYPE[s.cut].glyphs[c][1]) marks += `<use href="#${this.id(s.cut, c)}"${at ? ` x="${Math.round(at)}"` : ""}/>`;
      } else { if (!strange) from = Math.round(at); strange += c; }
      at += advance(s.cut, c) + (s.tracking ?? 0) * 1000;
      before = c;
    }
    flush();
    return `<g transform="translate(${r(left)} ${r(y)}) scale(${Math.round(s.size * 100) / 100000})" fill="${s.fill}"${s.opacity ? ` opacity="${s.opacity}"` : ""}>${marks}</g>`;
  }
  defs(): string {
    return [...this.used].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join("");
  }
}
