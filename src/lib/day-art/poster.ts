// The picture of a day: a print in one ink on tinted paper, with the course they walked in the middle, the way a race medal has one.
// The paper, the ink and the lines around the course all come from that day: the colors and the engraving from its first card
// (src/lib/stamp-art), the lines from the course itself, like the contours of a hill that has the shape of their walk. What came home
// is laid along the bottom edge, as people do on the car seat. Pure: the same facts give the same picture, letter for letter.
import { dayWords, nthLine, whence } from "@/lib/day/words";
import type { DayFacts, DayStamp } from "@/lib/day/facts";
import type { Cell } from "@/lib/route";
import { layerPath, perforated, stampArt, starPath, STAMP_PAPER, type StampArt, type StampSubject } from "@/lib/stamp-art";
import { POSTER, PREVIEW } from "./size";
import { Letters, cut, esc, fit, measure } from "./text";

const r = (n: number) => String(Math.round(n * 10) / 10);
const mix = (a: string, b: string, t: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("")}`;

const light = (c: string) => [0.2126, 0.7152, 0.0722].reduce((n, k, i) => { const v = parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) / 255; return n + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
/** The color, taken toward yellow until the line stands out on the sheet from across a room. */
function bright(color: string, ground: string): string {
  let out = mix(color, "#ffe23d", 0.25);
  for (let i = 0; i < 6 && (light(out) + 0.05) / (light(ground) + 0.05) < 5; i++) out = mix(out, "#ffe23d", 0.3);
  return out;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** An endless, well-spread sequence of numbers from 0 to 1. */
function sequence(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Box { x: number; y: number; w: number; h: number }
interface Point { x: number; y: number }
interface Look { /** The sheet. */ deep: string; /** Words. */ pale: string; /** The course. */ line: string; next: () => number }

const subjects = (f: DayFacts): StampSubject[] =>
  f.side === "walk" ? [...f.cards, ...f.stamps] : [...(f.top ? [f.top] : []), ...(f.searched ? [f.searched] : []), ...f.went];
/** Everything about the day that is on the picture, so that no two days look alike and the same day always does. */
function look(f: DayFacts): Look {
  const lead: StampSubject = subjects(f)[0] ?? { name: f.show.name, set_name: f.show.when, card_number: "", year: null, variant: "", grader: "", grade: "" };
  const art = stampArt(lead);
  const line = f.side === "walk" ? f.walks.map((w) => w.stops.map((s) => s.booth).join(">")).join("|") : f.booth;
  return { deep: art.ink, pale: mix(art.tint, STAMP_PAPER, 0.6), line: bright(art.accent, art.ink), next: sequence(hash([f.show.name, f.show.when, line, ...subjects(f).map((s) => s.name)].join("~"))) };
}

// ---------------------------------------------------------------- the course

interface Course { lines: { points: Point[]; stops: { at: Point; label: string; weight: number }[] }[]; hall: string; cell: number }

/** The way through the cells with its corners rounded off. */
function smooth(way: readonly Point[], round: number): string {
  if (!way.length) return "";
  const points = way.filter((q, i) => !i || q.x !== way[i - 1].x || q.y !== way[i - 1].y);
  // Only the corners: a straight aisle is one line.
  const p = points.filter((q, i) => i === 0 || i === points.length - 1 || (points[i + 1].x - q.x) * (q.y - points[i - 1].y) !== (points[i + 1].y - q.y) * (q.x - points[i - 1].x) || (points[i + 1].x - q.x) * (q.x - points[i - 1].x) < 0 || (points[i + 1].y - q.y) * (q.y - points[i - 1].y) < 0);
  if (p.length === 1) return `M${r(p[0].x)} ${r(p[0].y)}h.1`;
  let d = `M${r(p[0].x)} ${r(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
    const toward = (q: Point) => { const l = Math.hypot(q.x - b.x, q.y - b.y) || 1, k = Math.min(round, l / 2) / l; return `${r(b.x + (q.x - b.x) * k)} ${r(b.y + (q.y - b.y) * k)}`; };
    d += `L${toward(a)}Q${r(b.x)} ${r(b.y)} ${toward(c)}`;
  }
  return `${d}L${r(p[p.length - 1].x)} ${r(p[p.length - 1].y)}`;
}

/** Without a map: one soft line that goes through every stop. */
function through(p: readonly Point[]): string {
  let d = `M${r(p[0].x)} ${r(p[0].y)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, e] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
    d += `C${r(b.x + (c.x - a.x) / 6)} ${r(b.y + (c.y - a.y) / 6)} ${r(c.x - (e.x - b.x) / 6)} ${r(c.y - (e.y - b.y) / 6)} ${r(c.x)} ${r(c.y)}`;
  }
  return p.length > 1 ? d : `${d}h.1`;
}
const drawn = (c: Course, points: readonly Point[]) => (!points.length ? "" : c.hall ? smooth(points, c.cell * 0.45) : through(points));

/** Their way in the box, as large as it goes: the part of the hall they were in. The rest of the hall runs off the sheet left and right. */
function onMap(f: DayFacts, box: Box, bleed: Box): Course | null {
  const hall = f.hall;
  if (!hall) return null;
  const been: Cell[] = f.side === "table" ? (f.at ? [f.at] : []) : f.walks.flatMap((w) => [...w.cells, ...w.stops.flatMap((s) => s.at ?? [])]);
  if (!been.length) return null;
  const span = (of: number[], least: number) => { const a = Math.min(...of), b = Math.max(...of) + 1; return { mid: (a + b) / 2, size: Math.max(least, b - a + 1.6) }; };
  const across = span(been.map((c) => c.x), 13), down = span(been.map((c) => c.y), 5);
  const cell = Math.min(box.w / across.size, box.h / down.size, 72);
  const left = box.x + box.w / 2 - across.mid * cell, top = box.y + box.h / 2 - down.mid * cell;
  const mid = (c: Cell): Point => ({ x: left + (c.x + 0.5) * cell, y: top + (c.y + 0.5) * cell });
  const tile = cell * 0.74, gap = (cell - tile) / 2;
  const seen = hall.booths.filter((b) => {
    const x = left + b.x * cell, y = top + b.y * cell;
    return y >= box.y - 4 && y + cell <= box.y + box.h + 4 && x + cell > bleed.x && x < bleed.x + bleed.w;
  });
  const tiles = seen.map((b) => `M${r(left + b.x * cell + gap)} ${r(top + b.y * cell + gap)}h${r(tile)}v${r(tile)}h${r(-tile)}z`).join("");
  const lines = f.side === "table" ? (f.at ? [{ points: [], stops: [{ at: mid(f.at), label: f.booth, weight: 1 }] }] : [])
    : f.walks.filter((w) => w.cells.length).map((w) => {
      const placed = w.stops.filter((s) => s.at);
      return { points: w.cells.map(mid), stops: placed.map((s) => ({ at: mid(s.at!), label: s.booth, weight: weightOf(f, s.booth) })) };
    });
  return lines.length ? { lines, hall: tiles, cell } : null;
}
/** The lines swell where something happened. */
function weightOf(f: DayFacts, booth: string): number {
  if (f.side === "table") return 1;
  return Math.min(3, f.cards.filter((c) => c.booth === booth).length + f.stamps.filter((s) => s.booth === booth).length);
}
/** No map: the booths in the order they were at them, on a line that is only a line. */
function asBeads(f: DayFacts, box: Box, next: () => number): Course {
  const each = f.side === "walk" ? f.walks.filter((w) => w.stops.length).map((w) => w.stops.map((s) => s.booth || cut(s.name, "narrow", 1, 6))) : [[f.booth]];
  const bands = each.length || 1;
  return {
    hall: "", cell: 40,
    lines: (each.length ? each : [[""]]).map((labels, i) => {
      const per = Math.max(3, Math.min(5, Math.ceil(Math.sqrt(labels.length * 2.4)))), rows = Math.ceil(labels.length / per);
      const band = { ...box, y: box.y + (box.h / bands) * i, h: box.h / bands };
      const at = labels.map((_, n): Point => {
        if (labels.length === 1) return { x: band.x + band.w * (0.4 + next() * 0.2), y: band.y + band.h * (0.42 + next() * 0.16) };
        const row = Math.floor(n / per), across = Math.min(per, labels.length - row * per), k = n % per;
        const x = (across === 1 ? 0.5 : k / (across - 1)) * 0.84 + 0.08;
        return { x: band.x + band.w * (row % 2 ? 1 - x : x), y: band.y + (band.h * (row + 0.5)) / rows + (next() - 0.5) * (band.h / rows) * 0.45 };
      });
      return { points: at, stops: at.map((p, n) => ({ at: p, label: labels[n], weight: 1 })) };
    }),
  };
}

/**
 * Lines at a distance from the course, one around the other: strokes of the same way, each a little narrower, line and ground in turn.
 * Behind a table it is one ring for every person who came, as long as they fit.
 */
function contours(c: Course, box: Box, l: Look, rings: number): string {
  const way = c.lines.map((x) => drawn(c, x.points)).join("");
  const stops = c.lines.flatMap((x) => x.stops);
  const dots = [0, 1, 2, 3].map((w) => stops.filter((s) => s.weight === w).map((s) => `M${r(s.at.x)} ${r(s.at.y)}h.1`).join(""));
  const bump = [0, 34, 58, 76];
  const points = [...c.lines.flatMap((x) => x.points), ...stops.map((s) => s.at)];
  // Far enough to reach every corner of the sheet.
  const far = Math.max(...[[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]].map(([x, y]) => Math.min(...points.map((p) => Math.hypot(p.x - x, p.y - y)))));
  const levels: number[] = [];
  if (rings) for (let i = 1; i <= rings; i++) levels.push(30 + (far - 60) * (i / rings) ** 1.25);
  else for (let d = 26, step = 14 + l.next() * 4; d < far; d += step) { levels.push(d); step = Math.min(44, step * (1.04 + l.next() * 0.08)); }
  const strokes = (d: number, less: number, color: string) =>
    `<g stroke="${color}">${way ? `<use href="#w" stroke-width="${r(d * 2 - less)}"/>` : ""}${dots.map((x, w) => (x ? `<use href="#w${w}" stroke-width="${r((d + (rings ? 0 : bump[w] * Math.min(1, d / 90 + 0.35))) * 2 - less)}"/>` : "")).join("")}</g>`;
  const out = [...levels].reverse().map((d) => {
    const t = Math.min(1, d / 620) ** 0.7; // 0 next to the course, 1 far away
    return strokes(d, 0, mix(l.pale, l.deep, 0.5 + t * 0.36)) + strokes(d, 4.4 - t * 1.4, mix(l.deep, l.pale, 0.13 * (1 - t)));
  });
  return `<defs>${way ? `<path id="w" d="${way}"/>` : ""}${dots.map((d, w) => (d ? `<path id="w${w}" d="${d}"/>` : "")).join("")}</defs><g fill="none" stroke-linecap="round" stroke-linejoin="round">${out.join("")}</g>`;
}

/** Booths they were at, lifted off the map with their names on. */
function flags(c: Course, l: Look, ink: Letters, box: Box): string {
  const size = 32, h = 48;
  const placed: Box[] = [];
  let out = "";
  const seen = new Set<string>();
  for (const s of c.lines.flatMap((x) => x.stops)) {
    if (!s.label || seen.has(s.label)) continue;
    seen.add(s.label);
    const text = cut(s.label, "narrow", size, 150);
    const w = Math.max(h, measure(text, "narrow") * size + 24);
    const spots = [[0, 0], [0, -h * 0.8], [0, h * 0.8], [w * 0.7, 0], [-w * 0.7, 0], [w * 0.7, -h * 0.8], [-w * 0.7, -h * 0.8], [w * 0.7, h * 0.8], [-w * 0.7, h * 0.8]];
    const free = spots.map(([dx, dy]): Box => ({ x: Math.min(box.x + box.w - w - 10, Math.max(box.x + 10, s.at.x + dx - w / 2)), y: s.at.y + dy - h / 2, w, h }))
      .find((b) => !placed.some((p) => b.x < p.x + p.w + 4 && b.x + b.w + 4 > p.x && b.y < p.y + p.h + 4 && b.y + b.h + 4 > p.y));
    if (!free) continue;
    placed.push(free);
    out += `<rect x="${r(free.x)}" y="${r(free.y)}" width="${r(w)}" height="${h}" rx="8" fill="${STAMP_PAPER}" stroke="${l.deep}" stroke-width="5"/>`
      + ink.text(free.x + w / 2, free.y + h / 2 + size * 0.35, text, { cut: "narrow", size, fill: l.deep, anchor: "middle" });
  }
  return out;
}

/** The most people the rings around a table can show one by one. */
export const MAX_RINGS = 40;
/** `box`: where the hall goes. `sheet`: how far the lines around it run. */
function course(f: DayFacts, box: Box, sheet: Box, l: Look, ink: Letters, bleed = sheet): string {
  const c = onMap(f, box, bleed) ?? asBeads(f, box, l.next);
  const wide = Math.max(13, Math.min(20, c.cell * 0.46));
  const rings = f.side === "table" ? Math.min(MAX_RINGS, f.top?.people ?? f.people) : 0;
  let out = contours(c, sheet, l, rings);
  if (c.hall) out += `<path d="${c.hall}" fill="${mix(l.deep, l.pale, 0.34)}"/>`;
  for (const [i, x] of c.lines.entries()) {
    const d = drawn(c, x.points);
    if (x.points.length > 1) {
      out += `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${l.deep}" stroke-width="${r(wide + 14)}"/><path d="${d}" stroke="${i % 2 ? l.pale : l.line}" stroke-width="${r(wide)}"/></g>`;
    }
    const start = x.points[0];
    if (start && c.hall) out += `<circle cx="${r(start.x)}" cy="${r(start.y)}" r="${r(wide * 0.95)}" fill="${l.deep}" stroke="${i % 2 ? l.pale : l.line}" stroke-width="${r(wide * 0.6)}"/>`;
  }
  return out + flags(c, l, ink, sheet);
}

// ---------------------------------------------------------------- what is laid on it

function engraving(art: StampArt, w: number, h: number, id: string): string {
  const k = Math.max(w / 84, h / 78);
  return `<clipPath id="${id}"><rect width="${r(w)}" height="${r(h)}"/></clipPath><rect width="${r(w)}" height="${r(h)}" fill="${art.tint}"/>`
    + `<g clip-path="url(#${id})"><g transform="translate(${r(w / 2)} ${r(h / 2)}) scale(${r(k * 10) === "0" ? 1 : Math.round(k * 1000) / 1000}) rotate(${art.turn})">`
    + art.layers.map((x) => `<path d="${layerPath(x)}" fill="none" stroke="${x.color === "ink" ? art.ink : art.accent}" stroke-width="${x.width}"/>`).join("")
    + `<circle r="${r(art.star.r * 1.35)}" fill="${art.ink}"/><path d="${starPath(art.star)}" fill="${art.tint}"/></g></g>`;
}
const shadow = (w: number, h: number, round: number) => `<rect x="5" y="9" width="${r(w)}" height="${r(h)}" rx="${r(round)}" fill="#0a1410" opacity="0.28"/>`;

/** A card face up: its name, its own engraving, and where it came from. */
function card(c: StampSubject, foot: readonly string[], w: number, id: string, ink: Letters): string {
  const h = w * 1.4, edge = w * 0.05, art = stampArt(c);
  const inner = w - edge * 2;
  const pad = w * 0.045;
  const name = fit(c.name, "display", { width: inner - pad * 2, height: w * 0.3, lines: 2, lead: 1.02, most: Math.round(w * 0.15), least: Math.round(w * 0.095) });
  const top = name.lines.length * name.size * 1.02 + pad * 1.6;
  const size = Math.max(25, w * 0.1);
  const line = { size, lines: foot.map((t) => cut(t, "narrow", size, inner - pad * 2)) };
  const bottom = line.lines.length ? line.lines.length * line.size * 1.08 + pad * 1.7 : pad;
  const artH = h - edge * 2 - top - bottom;
  return shadow(w, h, w * 0.055) + `<rect width="${r(w)}" height="${r(h)}" rx="${r(w * 0.055)}" fill="${STAMP_PAPER}"/><rect x="${r(edge)}" y="${r(edge)}" width="${r(inner)}" height="${r(h - edge * 2)}" rx="${r(w * 0.02)}" fill="${art.ink}"/>`
    + name.lines.map((t, i) => ink.text(edge + pad, edge + pad * 0.7 + name.size * (0.86 + i * 1.02), t, { cut: "display", size: name.size, fill: STAMP_PAPER })).join("")
    + `<g transform="translate(${r(edge + pad)} ${r(edge + top)})">${engraving(art, inner - pad * 2, artH, id)}</g>`
    + line.lines.map((t, i) => ink.text(edge + pad, edge + top + artH + pad * 0.5 + line.size * (0.86 + i * 1.08), t, { cut: "narrow", size: line.size, fill: art.tint })).join("");
}

/** A stamp of the trail, with its postmark, as on the person's own page (src/components/trail/Stamp.tsx). */
function stamp(s: DayStamp, w: number, id: string, ink: Letters): string {
  const k = w / 100, art = stampArt(s);
  const name = fit(s.name, "narrow", { width: 84, height: 24, lines: 2, lead: 1, most: 14, least: 9 });
  return `<g transform="scale(${Math.round(k * 1000) / 1000})"><path d="${perforated(100, 124, 16, 20)}" transform="translate(2 3.4)" fill="#0a1410" opacity="0.26"/><path d="${perforated(100, 124, 16, 20)}" fill="${STAMP_PAPER}"/>`
    + `<g transform="translate(8 8)">${engraving(art, 84, name.lines.length > 1 ? 76 : 82, id)}</g>`
    + name.lines.map((t, i) => ink.text(8, (name.lines.length > 1 ? 97 : 106) + i * name.size, t, { cut: "narrow", size: name.size, fill: art.ink })).join("")
    + `<g transform="translate(74 26) rotate(${art.slant})" fill="none" stroke="#15171c" opacity="0.9"><circle r="21" fill="${STAMP_PAPER}" stroke="none" opacity="0.8"/><circle r="21" stroke-width="1.5"/>`
    + [-8, 0, 8].map((y) => `<path d="M-22 ${y}q-4 -3.4 -8 0t-8 0t-8 0" stroke-width="1.3"/>`).join("") + "</g>"
    + `<g transform="translate(74 26) rotate(${art.slant})">${ink.text(0, 1, s.day.toUpperCase(), { cut: "narrow", size: 12, fill: "#15171c", anchor: "middle" })}${ink.text(0, 11, s.booth ? cut(s.booth, "narrow", 9, 26) : s.seen_year, { cut: "narrow", size: 9, fill: "#15171c", anchor: "middle" })}</g></g>`;
}

interface Thing { svg: (w: number, id: string) => string; /** Height for a width of 1. */ ratio: number; card: boolean; /** Beside it, when it is the only one: what it is and where. */ told: string[] }
/** What there is to lay down, what it matters most first, and how many of each are not shown. */
function things(f: DayFacts, ink: Letters): { cards: Thing[]; stamps: Thing[]; more: number } {
  const what = (c: StampSubject) => [[c.set_name, c.card_number].filter(Boolean).join(" ")].filter(Boolean);
  const face = (c: StampSubject, foot: string[]): Thing => ({ svg: (w, id) => card(c, foot, w, id, ink), ratio: 1.4, card: true, told: what(c) });
  if (f.side === "table") {
    const top = f.top ? [face(f.top, [`${f.top.people} people`, "came to see it"])] : [];
    const went = f.went.slice(0, 4 - top.length).map((c) => face(c, ["Went home", "with somebody"]));
    return { cards: [...top, ...went], stamps: [], more: f.went_count - went.length };
  }
  const stamps = f.stamps.slice(0, f.cards.length ? 2 : 4);
  const cards = f.cards.slice(0, stamps.length ? 3 : 4);
  return {
    cards: cards.map((c) => face(c, whence(c))),
    stamps: stamps.map((s) => ({ svg: (w, id) => stamp(s, w, id, ink), ratio: 1.24, card: false, told: [...what(s), [s.from, s.booth && `booth ${s.booth}`].filter(Boolean).join(", ")].filter(Boolean) })),
    more: f.cards.length - cards.length,
  };
}

// ---------------------------------------------------------------- the sheet

const at = (x: number, y: number, turn: number, w: number, h: number, inner: string) => `<g transform="translate(${r(x)} ${r(y)}) rotate(${r(turn)} ${r(w / 2)} ${r(h / 2)})">${inner}</g>`;
function paragraphs(texts: readonly string[], x: number, top: number, width: number, bottom: number, ink: Letters, fill: string, most = 40): string {
  let y = top, out = "";
  for (const text of texts) {
    const p = fit(text, "body", { width, height: 260, lines: 5, lead: 1.2, most, least: 32 });
    if (y + p.lines.length * p.size * 1.2 > bottom) break;
    for (const t of p.lines) { out += ink.text(x, y + p.size * 0.8, t, { cut: "body", size: p.size, fill }); y += p.size * 1.2; }
    y += 18;
  }
  return out;
}

export function drawPoster(f: DayFacts): string {
  const { width: W, height: H } = POSTER, M = 60;
  const l = look(f), ink = new Letters(), words = dayWords(f);
  const { cards, stamps, more } = things(f, ink);
  const all = [...cards, ...stamps];
  const whole: Box = { x: 0, y: 0, w: W, h: H };
  const footY = H - 62;

  const few = all.length > 0 && all.length <= 2;
  const head = fit(words.headline, "display", { width: W - M * 2, height: all.length > 2 ? 324 : 400, lines: 4, lead: 0.98, most: 136, least: 56 });
  const headTop = 134, headEnd = headTop + head.lines.length * head.size * 0.98;

  let pile = "", text = "", hallEnd: number;
  if (few) {
    // One or two things, large, with the words beside them.
    const base = footY - 66;
    const w = all.length === 1 ? (cards.length ? 356 : 372) : 292;
    let x = M, top = base;
    all.forEach((t, i) => {
      const tw = t.card ? w : all.length === 1 ? w : w * 0.86, h = tw * t.ratio;
      const y = base - h - (i ? 26 : 0);
      pile += at(x, y, (l.next() * 3 + 2) * (i ? 1 : -1), tw, h, t.svg(tw, `t${i}`));
      top = Math.min(top, y);
      x += tw + 2;
    });
    const tx = x + 40;
    const beside = [...(all.length === 1 ? [all[0].told.join(". ")] : []), ...words.lines.slice(0, 2)].filter(Boolean);
    hallEnd = top - 24;
    text = paragraphs(beside, tx, top + 44, W - M - tx, base + 20, ink, l.pale);
  } else if (all.length) {
    const said = words.lines.slice(0, 2).map((s) => fit(s, "body", { width: W - M * 2, height: 80, lines: 2, lead: 1.18, most: 36, least: 30 }));
    const textH = said.reduce((n, p) => n + p.lines.length * p.size * 1.18 + 8, 0);
    const base = footY - 74 - textH;
    const side = cards.length && stamps.length ? 154 : 0;
    const row = cards.length ? cards : stamps;
    const room = W - M * 2 + 24 - (side ? side + 14 : 0);
    const w = Math.min(row[0].card ? 268 : 262, (room - (row.length - 1) * 8) / row.length), h = w * row[0].ratio;
    const top = base - h;
    const step = row.length > 1 ? (room - w) / (row.length - 1) : 0;
    row.forEach((t, i) => { pile += at(M - 12 + step * i, top - l.next() * 14, (l.next() * 2.6 + 0.8) * (i % 2 ? 1 : -1), w, h, t.svg(w, `t${i}`)); });
    if (side) stamps.forEach((t, i) => { pile += at(W - M + 6 - side - i * 10, base - side * 1.24 - 2 - (stamps.length - 1 - i) * (side * 1.24 - 4), (l.next() * 4 + 2) * (i % 2 ? 1 : -1), side, side * 1.24, t.svg(side, `s${i}`)); });
    if (more > 0) {
      const label = `+${more} more`, lw = measure(label, "narrow") * 32 + 32;
      const right = M - 12 + step * (row.length - 1) + w;
      pile += `<rect x="${r(right - lw + 14)}" y="${r(top - 46)}" width="${r(lw)}" height="52" rx="26" fill="${l.line}" stroke="${l.deep}" stroke-width="5"/>` + ink.text(right - lw / 2 + 14, top - 9, label, { cut: "narrow", size: 32, fill: l.deep, anchor: "middle" });
    }
    let y = base + 44;
    for (const p of said) { for (const t of p.lines) { text += ink.text(M, y + p.size * 0.5, t, { cut: "body", size: p.size, fill: l.pale }); y += p.size * 1.18; } y += 8; }
    hallEnd = top - 30;
  } else {
    hallEnd = footY - 90 - (words.lines.length ? 60 : 0);
    text = paragraphs(words.lines.slice(0, 1), M, hallEnd + 24, W - M * 2, footY - 50, ink, l.pale);
  }

  const hallTop = headEnd + 34;
  let out = `<rect width="${W}" height="${H}" fill="${l.deep}"/>` + course(f, { x: 40, y: hallTop, w: W - 80, h: Math.max(120, hallEnd - hallTop) }, whole, l, ink);
  const whenW = measure(f.show.when, "narrow") * 32;
  out += ink.text(M, 86, cut(f.show.name, "narrow", 32, W - M * 2 - whenW - 40), { cut: "narrow", size: 32, fill: l.pale }) + ink.text(W - M, 86, f.show.when, { cut: "narrow", size: 32, fill: l.pale, anchor: "end" });
  head.lines.forEach((t, i) => { out += ink.text(M - head.size * 0.04, headTop + head.size * (0.8 + i * 0.98), t, { cut: "display", size: head.size, fill: STAMP_PAPER }); });
  out += pile + text + signature(f, M, footY, W - M, l, ink);
  return sheet(W, H, `${words.headline} ${f.show.name}, ${f.show.when}.`, ink, out);
}

function signature(f: DayFacts, x: number, y: number, right: number, l: Look, ink: Letters): string {
  const nth = nthLine(f);
  const mark = measure("ShowSwap", "display") * 34;
  return ink.text(x, y, "ShowSwap", { cut: "display", size: 34, fill: STAMP_PAPER })
    + ink.text(right, y, cut([f.person, nth].filter(Boolean).join(", "), "narrow", 32, right - x - mark - 40), { cut: "narrow", size: 32, fill: l.pale, anchor: "end" });
}

function sheet(w: number, h: number, title: string, ink: Letters, inner: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><title>${esc(title)}</title><defs>${ink.defs()}</defs>${inner}</svg>`;
}

/** The same day lying down, for link previews. */
export function drawPreview(f: DayFacts): string {
  const { width: W, height: H } = PREVIEW, M = 56;
  const l = look(f), ink = new Letters(), words = dayWords(f);
  const half = 590;
  const head = fit(words.headline, "display", { width: half - 20, height: 390, lines: 6, lead: 1, most: 96, least: 44 });
  let out = `<rect width="${W}" height="${H}" fill="${l.deep}"/>` + course(f, { x: M + half + 10, y: 50, w: W - half - M - 50, h: H - 100 }, { x: 0, y: 0, w: W, h: H }, l, ink, { x: M + half + 40, y: 0, w: W, h: H });
  out += ink.text(M, 82, cut(f.show.name, "narrow", 32, half - 20), { cut: "narrow", size: 32, fill: l.pale });
  head.lines.forEach((t, i) => { out += ink.text(M - 3, 122 + head.size * (0.8 + i), t, { cut: "display", size: head.size, fill: STAMP_PAPER }); });
  out += ink.text(M, H - M, "ShowSwap", { cut: "display", size: 34, fill: STAMP_PAPER }) + ink.text(M + measure("ShowSwap", "display") * 34 + 22, H - M, cut(f.show.when, "narrow", 32, 330), { cut: "narrow", size: 32, fill: l.pale });
  return sheet(W, H, words.headline, ink, out);
}
