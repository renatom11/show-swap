// The vendor's list of boxes: reading what a phone sends, changing it, and proposing it from the cards they really have.
import { plural } from "@/components/format";
import { fits, onTable, outOfOrder, setPlacer, type Layout } from "./layout";
import { ERAS, gameKey, isSport } from "./sets";
import type { Anchor, Box, BoxCard, Check, Place, Rule, Sort } from "./types";

export const MAX_BOXES = 20;
export const MAX_ROWS = 10;
export const POCKETS = [4, 9, 12, 16] as const;
/** Answers kept for each box. Only the last few count. */
const MAX_CHECKS = 8;

/** What a vendor did, as a phone keeps it until there is signal. Doing one twice changes nothing. */
export type BoxOp =
  /** `fresh`: it is in order again, so earlier misses say nothing any more. */
  | { op: "save"; box: Box; fresh?: boolean }
  | { op: "drop"; key: string }
  | { op: "check"; key: string; check: Check };

/** Sent in one go, and what comes back: when it was written, or what was wrong. */
export const MAX_OPS = 60;
export interface OpsAnswer { at?: string; error?: string }

const oneOf = <T extends string>(v: unknown, all: readonly T[], other: T): T => (all.includes(v as T) ? (v as T) : other);
const whole = (v: unknown, from: number, to: number, other: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(to, Math.max(from, Math.round(v))) : other);
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const cents = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(100_000_000, Math.round(v)) : null);
const some = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);

function cleanAnchor(v: unknown): Anchor | null {
  const a = some(v);
  if (!a) return null;
  return {
    name: line(a.name, 120), category: line(a.category, 60), set_name: line(a.set_name, 120), card_number: line(a.card_number, 30),
    year: typeof a.year === "number" && a.year > 1800 && a.year < 2200 ? Math.round(a.year) : null, cents: cents(a.cents),
  };
}
const cleanCheck = (v: unknown): Check | null => {
  const c = some(v);
  return c && line(c.id, 40) && typeof c.card === "number" && Number.isInteger(c.card) ? { id: line(c.id, 40), card: c.card, ok: c.ok === true } : null;
};
export const KEY = /^[a-z0-9]{1,24}$/;

/** Whatever came in, as a box that makes sense, or null. */
export function cleanBox(v: unknown): Box | null {
  const b = some(v);
  if (!b || typeof b.key !== "string" || !KEY.test(b.key)) return null;
  const r = some(b.rule) ?? {};
  const kind = oneOf(b.kind, ["box", "binder", "case"], "box");
  const rows = kind === "binder" ? 1 : whole(b.rows, 1, MAX_ROWS, 1);
  const min = cents(r.min), max = cents(r.max);
  const sorts: Sort[] = ["set", "name", "last", "number", "price", "none"];
  const starts = Array.isArray(b.starts) ? b.starts : [];
  return {
    key: b.key, name: line(b.name, 30) || (kind === "case" ? "Glass case" : kind === "binder" ? "Binder" : "Box"), kind, rows,
    pockets: POCKETS.find((p) => p === b.pockets) ?? 9, sort: oneOf(b.sort, sorts, "none"), sets: oneOf(b.sets, ["old", "new", "az"], "old"),
    rule: {
      form: oneOf(r.form, ["raw", "slab", "any"], "any"), game: line(r.game, 60), part: line(r.part, 160),
      min: min !== null && max !== null && min >= max ? null : min, max, behind: r.behind === true,
    },
    starts: Array.from({ length: rows - 1 }, (_, i) => cleanAnchor(starts[i])),
    // A display case is where the slabs are: nobody but the vendor is told.
    tell: b.tell === true && kind !== "case", was: b.was === null || b.was === undefined ? null : oneOf(b.was, sorts, "none"),
    checks: (Array.isArray(b.checks) ? b.checks : []).flatMap((c) => cleanCheck(c) ?? []).slice(-MAX_CHECKS),
  };
}
export function cleanBoxes(v: unknown): Box[] {
  const seen = new Set<string>();
  return (Array.isArray(v) ? v : []).flatMap((b) => cleanBox(b) ?? []).filter((b) => !seen.has(b.key) && seen.add(b.key)).slice(0, MAX_BOXES);
}
export function cleanOp(v: unknown): BoxOp | null {
  const o = some(v);
  if (o?.op === "save") {
    const box = cleanBox(o.box);
    return box && { op: "save", box, fresh: o.fresh === true };
  }
  if (!o || typeof o.key !== "string" || !KEY.test(o.key)) return null;
  if (o.op === "drop") return { op: "drop", key: o.key };
  const check = o.op === "check" ? cleanCheck(o.check) : null;
  return check && { op: "check", key: o.key, check };
}

/** What decides where a card lies. When one of these changes, the misses from before say nothing about it. */
const order = (b: Box) => JSON.stringify([b.kind, b.rows, b.pockets, b.sort, b.sets, b.rule, b.starts]);
export function applyOp(boxes: readonly Box[], o: BoxOp): Box[] {
  if (o.op === "drop") return boxes.filter((b) => b.key !== o.key);
  if (o.op === "check") {
    return boxes.map((b) => (b.key !== o.key || b.checks.some((c) => c.id === o.check.id) ? b : { ...b, checks: [...b.checks, o.check].slice(-MAX_CHECKS) }));
  }
  const old = boxes.find((b) => b.key === o.box.key);
  // The answers belong to the list, not to the form: another phone may have added one while it was open.
  const box = { ...o.box, checks: old && !o.fresh && order(old) === order(o.box) ? old.checks : [] };
  return old ? boxes.map((b) => (b === old ? box : b)) : boxes.length < MAX_BOXES ? [...boxes, box] : [...boxes];
}

// ---------------------------------------------------------------- in words

export const SORTS: { value: Sort; label: string; hint: string }[] = [
  { value: "set", label: "By set, then number", hint: "" },
  { value: "name", label: "By name", hint: "A to Z. All Charizards together" },
  { value: "last", label: "By last name", hint: "A to Z, as sports cards are filed" },
  { value: "number", label: "By number", hint: "All the 25s together, whatever the set" },
  { value: "price", label: "By price band", hint: "Worked out from market values" },
  { value: "none", label: "Not sorted", hint: "It says which box, and how many cards are in it" },
];
const SORT_WORDS: Record<Sort, string> = { set: "by set, then number", name: "by name", last: "by last name", number: "by number", price: "by price band", none: "not sorted" };
export const sortWords = (b: Pick<Box, "sort" | "sets">) => (b.sort === "set" ? `by set (${{ old: "oldest first", new: "newest first", az: "A to Z" }[b.sets]}), then number` : SORT_WORDS[b.sort]);

/** "Raw Pokemon from Scarlet & Violet, $5 and up". */
export function ruleWords(r: Rule, cards: readonly BoxCard[]): string {
  const what = r.form === "raw" ? "raw" : r.form === "slab" ? "slabs" : "";
  const game = r.game ? gameName(r.game, cards) : "";
  const from = r.part ? partName(r.part, cards) : "";
  const money = (c: number) => `$${(c / 100).toLocaleString("en-US")}`;
  const value = r.min !== null && r.max !== null ? `${money(r.min)} to ${money(r.max)}` : r.min !== null ? `${money(r.min)} and up` : r.max !== null ? `under ${money(r.max)}` : "";
  const head = r.form === "slab" ? [game, "slabs"] : [what, game || "cards"];
  const s = `${head.filter(Boolean).join(" ")}${from && ` from ${from}`}${value && `, ${value}`}${r.behind ? ", behind the case too" : ""}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export function gameName(key: string, cards: readonly Pick<BoxCard, "category">[]): string {
  return cards.find((c) => gameKey(c.category) === key)?.category.trim() || key.charAt(0).toUpperCase() + key.slice(1);
}
export function partName(part: string, cards: readonly BoxCard[]): string {
  if (part.startsWith("era:")) return ERAS.find((e) => part === `era:${e.key}`)?.name ?? "another era";
  const place = setPlacer(cards);
  const c = cards.find((x) => part === `set:${place(x).key}`);
  if (!c) return "a set you do not have here";
  const year = place(c).key.split(":").length > 2 ? c.year : null;
  return year && !c.set_name.includes(String(year)) ? `${year} ${c.set_name}` : c.set_name;
}

/** "after Gengar 094 and before Gyarados 026", or `between`, for putting it back. "" when there is no order to go by. */
export function betweenWords(p: Pick<Place, "after" | "before">, back = false): string {
  if (p.after && p.before) return back ? `between ${p.after} and ${p.before}` : `after ${p.after}, before ${p.before}`;
  return p.after ? `after ${p.after}, the last one` : p.before ? `before ${p.before}, the first one` : "";
}
/** "White box: row 2, about a third in, after Gengar 094, before Gyarados 026". One line, for lists. */
export function placeWords(p: Place, back = false): string {
  // With the card in your hand it is no news that it is one of 35.
  const say = back && p.sort === "none" ? "" : p.say.charAt(0).toLowerCase() + p.say.slice(1);
  return [`${p.name}${say && ":"}${say && ` ${say}`}`, p.sort === "price" ? p.part : "", betweenWords(p, back)].filter(Boolean).join(", ");
}

/** Cards that are worth this much, or whose value nobody knows, are not pointed out to people at the table, wherever they lie. */
export const TELL_BELOW_CENTS = 100_00;
/** The one line a buyer may read. "" for everything that is nobody's business: see README, "Find it in the box". */
export function buyerLine(box: Box, card: BoxCard, place: Place | null): string {
  if (!box.tell || box.kind === "case" || !place || place.aside) return "";
  if (card.grader.trim() || card.grade.trim() || card.location !== "on_floor" || card.status !== "available" || (card.cents ?? Infinity) >= TELL_BELOW_CENTS) return "";
  const name = /^(the|my|our)\b/i.test(box.name) ? box.name.charAt(0).toLowerCase() + box.name.slice(1) : `the ${box.name.charAt(0).toLowerCase()}${box.name.slice(1)}`;
  const row = place.rows > 1 && place.row >= 0 && !place.shaky ? `, row ${place.row + 1}` : "";
  return `Ask for ${name}${row}`;
}

// ---------------------------------------------------------------- proposals

export interface Proposal { box: Box; count: number; /** "You have 146 raw Pokemon from 12 sets." */ fact: string; /** Best guess first. */ sorts: Sort[] }
/** Fewer cards than this lie on the table, not in a box. */
const WORTH_A_BOX = 8;

export const plainBox = (key: string): Box => ({
  key, name: "", kind: "box", rows: 1, pockets: 9, sort: "none", sets: "old", starts: [], tell: false, was: null, checks: [],
  rule: { form: "raw", game: "", part: "", min: null, max: null, behind: false },
});

/** From the cards on the table that are in no box yet. `newKey` makes a key for each. */
export function propose(cards: readonly BoxCard[], boxes: readonly Box[], layout: Pick<Layout, "loose">, newKey: () => string): Proposal[] {
  const out: Proposal[] = [];
  const place = setPlacer(cards);
  const loose = layout.loose;
  const copies = (cs: readonly BoxCard[]) => cs.reduce((n, c) => n + Math.max(1, c.quantity), 0);
  const add = (name: string, kind: Box["kind"], rule: Partial<Rule>, from: (cs: BoxCard[], n: number) => { fact: string; sorts: Sort[] }) => {
    const base = plainBox(newKey());
    const full = { ...base.rule, ...rule };
    const all = loose.filter((c) => fits({ ...full, behind: true }, c, place(c)));
    const floor = all.filter((c) => c.location === "on_floor");
    // Somebody with their boxes under the table marks everything as behind.
    const behind = kind !== "case" && floor.length * 2 < all.length;
    const cs = behind ? all : floor;
    const n = copies(cs);
    if (n < WORTH_A_BOX) return false;
    // They have such a box, and have said that what is behind the case is not in it.
    if (behind && boxes.some((b) => cs.every((c) => fits({ ...b.rule, behind: true }, c, place(c))))) return false;
    const { fact, sorts } = from(cs, n);
    const where = behind ? " Most are marked as behind the case." : "";
    // Two boxes with one name could not be told apart by ear.
    let named = name;
    for (let i = 2; boxes.some((b) => b.name === named); i++) named = `${name} ${i}`;
    out.push({ box: { ...base, name: named, kind, sort: sorts[0], rule: { ...full, behind } }, count: n, fact: fact + where, sorts });
    return true;
  };

  if (!boxes.some((b) => b.kind === "case")) {
    add("Glass case", "case", { form: "slab" }, (_cs, n) => ({ fact: `You have ${plural(n, "slab")} on the floor. In the case?`, sorts: ["none", "name", "price"] }));
  }
  const raw = loose.filter((c) => fits(plainBox("x").rule, { ...c, location: "on_floor" }, place(c)));
  const games = new Map<string, number>();
  for (const c of raw) games.set(gameKey(c.category), (games.get(gameKey(c.category)) ?? 0) + Math.max(1, c.quantity));
  const ranked = [...games].filter(([g]) => g).sort((a, b) => b[1] - a[1]);
  const guess = (cs: readonly BoxCard[], sport: boolean): { sets: number; sorts: Sort[] } => {
    const sets = new Set(cs.filter((c) => c.set_name.trim()).map((c) => place(c).key)).size;
    const numbered = cs.filter((c) => c.card_number.trim() && c.set_name.trim()).length / cs.length;
    const name: Sort = sport ? "last" : "name";
    // With one or two cards of every set, nobody files by set.
    return { sets, sorts: sets > 0 && numbered > 0.6 && cs.length / sets >= 3 ? ["set", name, "number", "price", "none"] : [name, "set", "price", "number", "none"] };
  };
  let named = 0;
  for (const [game] of ranked.slice(0, 4)) {
    const word = gameName(game, cards);
    const done = add(`${word} box`, "box", { form: "raw", game }, (cs, n) => {
      const { sets, sorts } = guess(cs, isSport(word));
      return { fact: `You have ${n.toLocaleString("en-US")} raw ${word} from ${plural(sets, "set")}.`, sorts };
    });
    if (done) named++;
  }
  // One dollar box with everything in it is as common as a box for each game.
  if (ranked.length > 1 && !boxes.some((b) => b.rule.form === "raw" && !b.rule.game)) {
    add("Mixed box", "box", { form: "raw" }, (cs, n) => ({ fact: named ? `Or all ${n.toLocaleString("en-US")} raw cards together?` : `You have ${n.toLocaleString("en-US")} raw cards of ${plural(ranked.length, "kind")}.`, sorts: ["name", "price", "none"] }));
  }
  return out;
}

export { outOfOrder, onTable };
