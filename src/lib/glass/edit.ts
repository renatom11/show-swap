// What a vendor does with the plan of their case. Pure: every tap gives a new plan, so undo is the one before.
import { MAX_CASES, MAX_IN_ROW, MAX_NOT, MAX_PLACES, MAX_ROWS, arrange, canStay, fill, nextFor, settled, size, usualRows, type GlassCard, type GlassPlan } from "./plan";

type Cards = readonly GlassCard[];
/** From here on, places are `cases` flattened. */
const from = (cases: readonly (readonly number[])[], box: number, row: number) => size(cases.slice(0, box)) + cases[box].slice(0, row).reduce((n, x) => n + x, 0);
const tidy = (p: GlassPlan): GlassPlan => ({ ...p, pins: p.pins.filter((id) => p.at.includes(id)) });

/** A plan to begin with. `rows`: how they laid their case at an earlier show. */
export function firstPlan(cards: Cards, rows: readonly (readonly number[])[] | null): GlassPlan {
  const cases = rows?.length ? rows.map((r) => [...r]) : [usualRows(cards)];
  return { cases, at: arrange(cards, cases), pins: [], not: [], laid: null };
}
/** A plan from before: what has left the glass since makes room for the next best, and everything else stays where it is. */
export function goOn(cards: Cards, p: GlassPlan): GlassPlan {
  return tidy({ ...p, at: fill(cards, p.cases, settled(cards, p.at), p.not) });
}
/** Everything but the pinned cards chosen again. */
export function again(cards: Cards, p: GlassPlan): GlassPlan {
  return tidy({ ...p, at: arrange(cards, p.cases, new Map(p.at.flatMap((id, i) => (p.pins.includes(id) ? [[i, id]] : []))), p.not) });
}

export function swap(p: GlassPlan, i: number, j: number): GlassPlan {
  const at = [...p.at];
  [at[i], at[j]] = [at[j], at[i]];
  return { ...p, at };
}
export const pin = (p: GlassPlan, id: number): GlassPlan => ({ ...p, pins: p.pins.includes(id) ? p.pins.filter((x) => x !== id) : [...p.pins, id] });
/** This one out, the next best in. */
export function takeOut(cards: Cards, p: GlassPlan, i: number): GlassPlan {
  const not = [...p.not.filter((id) => id !== p.at[i]), p.at[i]].slice(-MAX_NOT), at = [...p.at];
  at[i] = nextFor(cards, p.cases, p.at, i, not)[0]?.id ?? 0;
  return tidy({ ...p, at, not });
}
export const put = (p: GlassPlan, i: number, id: number): GlassPlan => tidy({ ...p, at: p.at.map((x, j) => (j === i ? id : x)), not: p.not.filter((x) => x !== id) });

/** One row longer or shorter. 0: the row goes, and with its last row the case. Pinned cards are the last to leave a row. */
export function setRow(cards: Cards, p: GlassPlan, box: number, row: number, n: number): GlassPlan {
  const was = p.cases[box][row], start = from(p.cases, box, row), left = p.at.slice(start, start + was);
  if (n > MAX_IN_ROW || size(p.cases) - was + n > MAX_PLACES || (n < 1 && size(p.cases) === was)) return p;
  while (left.length > n) {
    const loose = left.findLastIndex((id) => !p.pins.includes(id));
    left.splice(loose < 0 ? left.length - 1 : loose, 1);
  }
  while (left.length < n) left.push(0);
  const cases = p.cases.map((rows, b) => (b === box ? rows.flatMap((x, r) => (r === row ? (n > 0 ? [n] : []) : [x])) : rows)).filter((rows) => rows.length);
  return tidy({ ...p, cases, at: fill(cards, cases, [...p.at.slice(0, start), ...left, ...p.at.slice(start + was)], p.not) });
}
/** In front of the others, as long as the one behind it. */
export function addRow(cards: Cards, p: GlassPlan, box: number): GlassPlan {
  const rows = p.cases[box], n = rows[rows.length - 1], at = from(p.cases, box, rows.length - 1) + n;
  if (rows.length >= MAX_ROWS || size(p.cases) + n > MAX_PLACES) return p;
  const cases = p.cases.map((r, b) => (b === box ? [...r, n] : r));
  return { ...p, cases, at: fill(cards, cases, [...p.at.slice(0, at), ...new Array<number>(n).fill(0), ...p.at.slice(at)], p.not) };
}
export function addCase(cards: Cards, p: GlassPlan): GlassPlan {
  const rows = [...p.cases[p.cases.length - 1]];
  if (p.cases.length >= MAX_CASES || size(p.cases) + size([rows]) > MAX_PLACES) return p;
  const cases = [...p.cases, rows];
  return { ...p, cases, at: arrange(cards, cases, new Map(p.at.flatMap((id, i) => (id ? [[i, id]] : []))), p.not) };
}

export interface Change { i: number; /** 0: nothing was there. */ was: number }
/** Places that are not as the glass was laid. All of them when it never was; with other rows than then, the cards that were not in it. */
export function changes(p: GlassPlan): Change[] {
  const same = p.laid?.length === p.at.length ? p.laid : null, had = new Set(p.laid);
  return p.at.flatMap((id, i) => (id && (same ? id !== same[i] : !had.has(id)) ? [{ i, was: same ? Math.max(0, same[i]) : 0 }] : []));
}
/** Why there was room: cards that lay in the glass and cannot be there now. A card that is not in the list any more has no name. */
export function gone(cards: Cards, p: GlassPlan): { cards: GlassCard[]; n: number } {
  const by = new Map(cards.map((c) => [c.id, c])), left = (p.laid ?? []).filter((id) => id !== 0 && !(by.has(id) && canStay(by.get(id)!)));
  return { cards: left.flatMap((id) => by.get(id) ?? []), n: left.length };
}
/** Cards that lay in the glass and are to come out of it. */
export function comesOut(cards: Cards, p: GlassPlan): GlassCard[] {
  const laid = new Set(p.laid), now = new Set(p.at);
  return cards.filter((c) => laid.has(c.id) && !now.has(c.id) && canStay(c));
}
