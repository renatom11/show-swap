// Where every card lies, worked out from how the boxes are sorted and from what is on the table right now.
//
// What is claimed is only what the sorting says. In a box by name nobody knows which of twelve Pikachu comes first, so the answer is
// "one of 12 Pikachu, after Pidgeot, before Pinsir" and never a neighbour that is itself a Pikachu. Neighbours are cards that are
// really there: not sold, not kept aside, not bundled in a lot, and not already in the hand of somebody who pulls several cards.
import { NO_NUMBER, numberKey, shortNumber } from "./number";
import { gameKey, placeOfSet, type SetPlace } from "./sets";
import type { Anchor, Box, BoxCard, Place, Rule, Sort } from "./types";

const words = new Intl.Collator("en", { sensitivity: "base", numeric: true, ignorePunctuation: true });
type Key = readonly (string | number)[];
function compareKeys(a: Key, b: Key): number {
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    const d = typeof x === "number" && typeof y === "number" ? x - y : words.compare(String(x), String(y));
    if (d) return d;
  }
  return 0;
}

// ---------------------------------------------------------------- what a box is sorted by

/** Sections people really make. Values are market values: the vendor's own stickers are not known here. */
const BANDS = [100, 200, 500, 1000, 2000, 5000, 10_000];
const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;
const bandOf = (cents: number | null) => (cents === null ? -1 : BANDS.filter((b) => cents >= b).length);
const bandName = (band: number) => (band < 0 ? "Cards without a value" : band === 0 ? `Under ${dollars(BANDS[0])}` : band === BANDS.length ? `${dollars(BANDS[band - 1])} and up` : `${dollars(BANDS[band - 1])} to ${dollars(BANDS[band])}`);

/** What Pokemon cards of one kind are filed under: "Charizard ex (Special Illustration Rare)" and "Charizard VMAX" are Charizards. */
const MECHANIC = /[\s-]+(ex|gx|v|vmax|vstar|v-union|break|prime|legend|lv\.?\s?x|star|☆|δ)$/i;
function filedName(name: string, game: string): string {
  let s = name.replace(/[([][^)\]]*[)\]]/g, " ").replace(/\s-\s*[A-Za-z]*\d[\w/-]*\s*$/, "").replace(/\s+/g, " ").trim() || name.trim();
  if (game === "pokemon") while (MECHANIC.test(s)) s = s.replace(MECHANIC, "");
  return s;
}
/** "Ken Griffey Jr." -> "Griffey, Ken". */
function surnameFirst(name: string): [string, string] {
  const parts = filedName(name, "").split(/\s*[/&]\s*/)[0].replace(/,/g, " ").split(/\s+/).filter(Boolean);
  while (parts.length > 1 && /^(jr|sr|ii|iii|iv)\.?$/i.test(parts[parts.length - 1])) parts.pop();
  return [parts[parts.length - 1] ?? "", parts.slice(0, -1).join(" ")];
}

const setOrder = (p: SetPlace, dir: Box["sets"], named: boolean): Key => {
  if (dir === "az") return [named ? 0 : 1, p.key.slice(p.key.lastIndexOf(":") + 1), p.year ?? 9999, 0, 0];
  const d = dir === "new" ? -1 : 1;
  return [named ? 0 : 1, p.year === null ? 1 : 0, d * (p.year ?? 0), p.at ? 0 : 1, d * p.at];
};
type Sortable = Anchor;
function keyOf(c: Sortable, box: Box, place: SetPlace): Key {
  switch (box.sort) {
    case "set": return [...setOrder(place, box.sets, Boolean(c.set_name.trim())), place.key, ...(c.card_number.trim() ? numberKey(c.card_number, place.promo) : NO_NUMBER)];
    case "number": return c.card_number.trim() ? numberKey(c.card_number) : NO_NUMBER;
    case "name": return [filedName(c.name, gameKey(c.category))];
    case "last": return surnameFirst(c.name);
    case "price": return [bandOf(c.cents) < 0 ? 99 : bandOf(c.cents)];
    case "none": return [];
  }
}

/** Sets of many cards at once: a card without a year takes it from its set, when every other card of that set agrees. */
export function setPlacer(cards: readonly Pick<Sortable, "category" | "set_name" | "year">[]): (c: Pick<Sortable, "category" | "set_name" | "year">) => SetPlace {
  const read = new Map<string, SetPlace>();
  const place = (c: Pick<Sortable, "category" | "set_name" | "year">) => {
    const id = `${c.category}|${c.set_name}|${c.year ?? ""}`;
    let p = read.get(id);
    if (!p) read.set(id, (p = placeOfSet(c)));
    return p;
  };
  const same = (c: Pick<Sortable, "category" | "set_name">) => `${c.category}|${c.set_name}`;
  const years = new Map<string, number | null>();
  for (const c of cards) {
    const { year } = place(c);
    if (year === null) continue;
    const k = same(c), had = years.get(k);
    years.set(k, had === undefined || had === year ? year : null);
  }
  return (c) => (c.year === null && c.set_name.trim() ? place({ ...c, year: years.get(same(c)) ?? null }) : place(c));
}

// ---------------------------------------------------------------- which box a card is in

const isSlab = (c: Pick<BoxCard, "grader" | "grade">) => Boolean(c.grader.trim() || c.grade.trim());
export const onTable = (c: Pick<BoxCard, "location" | "status">) => c.location !== "off_site" && c.status !== "sold" && c.status !== "traded";

export function fits(rule: Rule, c: BoxCard, place: SetPlace): boolean {
  if (rule.form !== "any" && (rule.form === "slab") !== isSlab(c)) return false;
  if (rule.game && rule.game !== gameKey(c.category)) return false;
  if (rule.part && rule.part !== (rule.part.startsWith("era:") ? `era:${place.era}` : `set:${place.key}`)) return false;
  if (c.location === "behind_case" && !rule.behind) return false;
  if (rule.min !== null && (c.cents === null || c.cents < rule.min)) return false;
  // A card without a value counts as a cheap one: that is why nobody looked it up.
  if (rule.max !== null && (c.cents ?? 0) >= rule.max) return false;
  return true;
}
/** "Raw Pokemon" and "raw Pokemon from Scarlet & Violet": the box that says more gets the card. */
const narrowness = (r: Rule) => (r.part.startsWith("set:") ? 8 : r.part ? 4 : 0) + (r.min !== null || r.max !== null ? 2 : 0) + (r.game ? 1 : 0) + (r.form !== "any" ? 1 : 0);

// ---------------------------------------------------------------- learning

/** The last answers that count, and how many of them have to be "it wasn't there". */
const RECENT = 6, MISSES = 3;
/** Cards were not where they should be, again and again: the order is probably not what it was. */
export function outOfOrder(box: Pick<Box, "checks" | "sort">): boolean {
  if (box.sort === "none") return false;
  const recent = box.checks.slice(-RECENT);
  const misses = recent.filter((c) => !c.ok).length;
  return misses >= MISSES && misses * 2 > recent.length;
}

// ---------------------------------------------------------------- the layout

interface Member { card: BoxCard; key: Key; /** Copies that are in the box now. */ here: number; /** Room it takes: in a binder the pocket of a sold card stays empty. */ room: number; from: number }
interface Filled { box: Box; at: number; members: Member[]; total: number; here: number; /** Where each row begins, in cards; one more than there are rows. */ rows: number[]; /** The vendor said what it starts with. */ said: boolean[] }

export interface BoxSummary { box: Box; /** Copies in it. */ cards: number; front: string; half: string; back: string }
export interface Pulled { card: BoxCard; place: Place }
export interface Layout {
  boxes: BoxSummary[];
  /** Null: in none of the boxes, at home, or gone. `without`: cards that are already in the hand. */
  where(showCardId: number, without?: ReadonlySet<number>): Place | null;
  /** Several cards in the order in which one pass finds them, and the ones that are in no box. */
  pull(showCardIds: readonly number[]): { found: Pulled[]; rest: { card: BoxCard; why: string }[] };
  /** On the table and in none of the boxes. */
  loose: BoxCard[];
  /** For a row's first card: what the choices are, in the order they lie. */
  sections(key: string): { label: string; anchor: Anchor }[];
}

const labelOf = (c: Pick<BoxCard, "name" | "card_number">) => [c.name, shortNumber(c.card_number)].filter(Boolean).join(" ");
export const anchorOf = ({ name, category, set_name, card_number, year, cents }: Anchor): Anchor => ({ name, category, set_name, card_number, year, cents });

/** The first index whose member does not come before `key`. */
function firstAt(members: readonly Member[], key: Key): number {
  let lo = 0, hi = members.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (compareKeys(members[mid].key, key) < 0) lo = mid + 1; else hi = mid;
  }
  return lo;
}
const before = (f: Filled, i: number) => (i < f.members.length ? f.members[i].from : f.total);

function fill(box: Box, at: number, cards: BoxCard[], placeOf: ReturnType<typeof setPlacer>): Filled {
  const binder = box.kind === "binder";
  const members = cards.map((card): Member => {
    const gone = card.status === "sold" || card.status === "traded";
    const here = gone ? 0 : Math.max(0, Math.max(1, card.quantity) - (card.status === "reserved" ? 1 : 0));
    return { card, key: keyOf(card, box, placeOf(card)), here, room: binder ? 1 : here, from: 0 };
  }).sort((a, b) => compareKeys(a.key, b.key) || a.card.show_card_id - b.card.show_card_id);
  let total = 0;
  for (const m of members) { m.from = total; total += m.room; }
  const f: Filled = { box, at, members, total, here: members.reduce((n, m) => n + m.here, 0), rows: [], said: [] };
  const n = binder ? 1 : Math.max(1, box.rows);
  const rows: (number | null)[] = [0], said = [true];
  for (let r = 1, least = 0; r < n; r++) {
    const a = box.sort === "none" ? null : box.starts[r - 1];
    const from = a ? before(f, firstAt(members, keyOf(a, box, placeOf(a)))) : null;
    // A row cannot begin before the one in front of it: then the box has been sorted another way since.
    const ok = from !== null && from >= least;
    if (ok) least = from;
    rows.push(ok ? from : null);
    said.push(ok);
  }
  rows.push(total);
  // The rows nobody said anything about share what lies between the ones that are known.
  for (let r = 1; r <= n; r++) {
    if (rows[r] !== null) continue;
    let next = r;
    while (rows[next] === null) next++;
    rows[r] = rows[r - 1]! + (rows[next]! - rows[r - 1]!) / (next - r + 1);
  }
  return { ...f, rows: rows as number[], said };
}

const FAR: [number, string][] = [[0.06, "right at the front"], [0.18, "near the front"], [0.29, "about a quarter in"], [0.42, "about a third in"], [0.58, "about halfway"], [0.71, "about two thirds in"], [0.82, "about three quarters in"], [0.94, "near the back"], [Infinity, "right at the back"]];
const far = (f: number, kind: Box["kind"]) => {
  const text = FAR.find(([to]) => f < to)![1];
  return kind === "case" ? text.replace("at the front", "at the left").replace("the front", "the left").replace("at the back", "at the right").replace("the back", "the right").replace(/ in$/, " along") : text;
};
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function layOut(boxes: readonly Box[], cards: readonly BoxCard[]): Layout {
  const placeOf = setPlacer(cards);
  // The narrowest rule first; of two that say as much, the box that was there first.
  const order = boxes.map((box, i) => ({ box, i, n: narrowness(box.rule) })).sort((a, b) => b.n - a.n || a.i - b.i);
  const into = boxes.map((): BoxCard[] => []);
  const home = new Map<number, number>();
  const byId = new Map(cards.map((c) => [c.show_card_id, c]));
  const loose: BoxCard[] = [];
  for (const c of cards) {
    if (c.location === "off_site") continue;
    const place = placeOf(c);
    const to = order.find((o) => fits(o.box.rule, c, place));
    if (!to) { if (onTable(c)) loose.push(c); continue; }
    if (!onTable(c) && to.box.kind !== "binder") continue;
    into[to.i].push(c);
    if (onTable(c)) home.set(c.show_card_id, to.i);
  }
  const filled = boxes.map((box, i) => fill(box, i, into[i], placeOf));
  const indexes = filled.map((f) => new Map(f.members.map((m, i) => [m.card.show_card_id, i])));

  const part = (c: Sortable, sort: Sort) => (sort === "set" ? setName(c, placeOf(c)) : sort === "price" ? bandName(bandOf(c.cents)) : "");
  /** The nearest card on one side that can be looked for. */
  const neighbour = (f: Filled, from: number, step: 1 | -1, own: BoxCard, without?: ReadonlySet<number>): string => {
    const { sort } = f.box;
    if (sort === "none" || sort === "price") return "";
    for (let i = from; i >= 0 && i < f.members.length; i += step) {
      const { card: c, here, key } = f.members[i];
      if (!here || c.lot || without?.has(c.show_card_id)) continue;
      if (sort === "name") return filedName(c.name, gameKey(c.category));
      if (sort === "last") return c.name;
      if (sort === "number") {
        const other = f.members[i + step];
        const alone = !other || compareKeys(other.key, key) !== 0;
        return alone ? labelOf(c) : shortNumber(c.card_number).replace(/^0+(?=\d)/, "") || labelOf(c);
      }
      const label = labelOf(c);
      const theirs = placeOf(c);
      if (theirs.key !== placeOf(own).key) return `${label} in ${setName(c, theirs)}`;
      return label;
    }
    return "";
  };

  const where = (id: number, without?: ReadonlySet<number>): Place | null => {
    const b = home.get(id);
    if (b === undefined) return null;
    const f = filled[b], { box } = f, i = indexes[b].get(id)!, me = f.members[i];
    const c = me.card;
    let first = i, last = i;
    while (first > 0 && compareKeys(f.members[first - 1].key, me.key) === 0) first--;
    while (last < f.members.length - 1 && compareKeys(f.members[last + 1].key, me.key) === 0) last++;
    let among = 0;
    for (let k = first; k <= last; k++) if (!without?.has(f.members[k].card.show_card_id) || k === i) among += k === i ? Math.max(1, f.members[k].here) : f.members[k].here;
    const out: Place = {
      box: box.key, name: box.name, kind: box.kind, sort: box.sort, row: -1, rows: box.kind === "binder" ? 1 : Math.max(1, box.rows), say: "", part: part(c, box.sort),
      after: neighbour(f, first - 1, -1, c, without), before: neighbour(f, last + 1, 1, c, without), among, doubt: "",
      aside: me.here === 0, shaky: outOfOrder(box), order: [b, me.from],
    };
    if (box.sort === "none") {
      out.say = f.here > 1 ? `${box.kind === "case" ? "One of" : "Somewhere among"} ${f.here.toLocaleString("en-US")} ${isAllSlabs(box) ? "slabs" : "cards"}` : "";
      return out;
    }
    if ((box.sort === "set" || box.sort === "number") && !c.card_number.trim()) out.doubt = `Your list has no number for it, so look at the end${box.sort === "set" ? " of the set" : ""}.`;
    else if (box.sort === "set" && !c.set_name.trim()) out.doubt = "Your list has no set for it, so look at the end.";
    else if (box.sort === "set" && placeOf(c).year === null) out.doubt = "Your list has no year for this set, so it is counted among the last.";
    else if (box.sort === "price") out.doubt = `${among > 1 ? `One of ${among.toLocaleString("en-US")} cards there. ` : ""}By market value: your sections may be cut differently.`;

    const start = f.members[first].from, end = before(f, last + 1);
    if (box.kind === "binder") {
      const per = Math.max(1, box.pockets), slot = Math.min(Math.floor((start + end) / 2), Math.max(0, f.total - 1));
      out.say = `Page ${Math.floor(slot / per) + 1}, about pocket ${(slot % per) + 1}`;
      return out;
    }
    const total = f.total || 1;
    // Many cards in one spot are a stretch of the box: say where it begins.
    const stretch = end - start > Math.max(8, (total / out.rows) * 0.15);
    const pos = stretch ? start : Math.min((start + end) / 2, total);
    let row = 0;
    while (row < out.rows - 1 && f.rows[row + 1] <= pos) row++;
    const size = f.rows[row + 1] - f.rows[row];
    const word = box.kind === "case" ? "shelf" : "row";
    const slack = Math.max(2, size * 0.06);
    const edge = stretch || out.rows === 1 ? 0 : row > 0 && !f.said[row] && pos - f.rows[row] < slack ? row : row < out.rows - 1 && !f.said[row + 1] && f.rows[row + 1] - pos < slack ? row + 1 : 0;
    if (edge) {
      out.say = `End of ${word} ${edge} or start of ${word} ${edge + 1}`;
      return out;
    }
    out.row = row;
    const share = size ? (pos - f.rows[row]) / size : 0;
    const say = `${stretch ? "from " : ""}${far(share, box.kind)}`;
    out.say = out.rows > 1 ? `${upper(word)} ${row + 1}, ${say}` : upper(say);
    return out;
  };

  return {
    where, loose,
    boxes: filled.map((f): BoxSummary => {
      const real = f.members.filter((m) => m.here);
      const say = (m: Member | undefined) => (m && f.box.sort !== "none" ? (f.box.sort === "price" ? part(m.card, "price") : f.box.sort === "name" ? filedName(m.card.name, gameKey(m.card.category)) : labelOf(m.card)) : "");
      return { box: f.box, cards: f.here, front: say(real[0]), half: say(real[real.length >> 1]), back: say(real[real.length - 1]) };
    }),
    pull(ids) {
      const without = new Set(ids);
      const found: Pulled[] = [], rest: { card: BoxCard; why: string }[] = [];
      for (const id of without) {
        const card = byId.get(id);
        if (!card) continue;
        const place = where(id, without);
        if (place) found.push({ card, place });
        else rest.push({ card, why: card.status === "sold" ? "Sold" : card.status === "traded" ? "Traded" : card.location === "off_site" ? "At home" : card.location === "behind_case" ? "Behind the case" : "In none of your boxes" });
      }
      found.sort((a, b) => a.place.order[0] - b.place.order[0] || a.place.order[1] - b.place.order[1] || a.card.show_card_id - b.card.show_card_id);
      return { found, rest };
    },
    sections(key) {
      const f = filled.find((x) => x.box.key === key);
      if (!f || f.box.sort === "none") return [];
      const out: { label: string; anchor: Anchor }[] = [];
      let last = "";
      for (const { card } of f.members) {
        const s = f.box.sort;
        const label = s === "set" ? setName(card, placeOf(card)) : s === "price" ? part(card, s) : s === "number" ? tens(card) : (s === "last" ? surnameFirst(card.name)[0] : card.name).normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase();
        if (!label || label === last) continue;
        last = label;
        out.push({ label, anchor: anchorOf(card) });
      }
      return out;
    },
  };
}
/** "0", "10", "20": where a row by number can begin. */
function tens(c: BoxCard): string {
  const k = numberKey(c.card_number);
  return k[0] ? "No number" : `${k[2].toUpperCase()}${k[3] < 10 ? k[3] && 1 : Math.floor(k[3] / 10) * 10}`;
}
const isAllSlabs = (box: Box) => box.rule.form === "slab";
/** "2018 Prizm", "Paldea Evolved". */
function setName(c: Pick<Sortable, "category" | "set_name">, p: SetPlace): string {
  const name = c.set_name.trim().replace(/ (Trainer Gallery|Galarian Gallery|Shiny Vault|Radiant Collection)$/i, "");
  if (!name) return "Cards without a set";
  return p.key.startsWith("pokemon:") || p.year === null || name.includes(String(p.year)) || !isYearly(p) ? name : `${p.year} ${name}`;
}
const isYearly = (p: SetPlace) => p.key.split(":").length > 2;
