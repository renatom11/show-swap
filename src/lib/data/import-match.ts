// Which row of a collection each card in an imported file stands for. Shared by the import and its preview.
//
// A file can hold several entries under one key: an NM and an LP copy with the platform's one id for that card. The importer
// numbers them in file order (key, key#2), so their numbers trade places when the app sorts its export another way. Here each
// entry finds its own row again by what it says, and only then by its number. An empty field says nothing: the file may lack
// the column, or the vendor filled it in here.
//
// What counts as the same card when the condition differs:
// - A row they still have: yes. Somebody corrected the condition, and a second card would be the worse mistake.
// - A row that was sold, traded or handed over: never. The sale would name a card that was not sold.
// - One says a grade and the other a raw condition: no. Both can be in the same collection, and the row keeps its history. The one
//   exception is a single entry under the very key of a single row, where there is no second card it could be.
//
// A slab with a cert has its cert for a key. It can be here under another one: saved before anybody read the cert out of the note, or
// typed in by hand. certRows finds those. Two slabs that were saved as one entry come apart: one stays that entry, with its case, holds
// and history, and the other is new.
import { getDb } from "@/lib/db";
import type { SearchableCard } from "@/lib/db/text";
import { normalizeKeyPart } from "@/lib/importers/normalize";
import type { ImportedCard } from "@/lib/importers/types";
import type { CardSource, Intent } from "@/lib/types";
import { normCert } from "@/lib/scan/cert";
import { soldCopies } from "./copies";
import { HANDED, handedKeys } from "./handed";
import { fits, look } from "@/lib/same-card";

export interface OwnedRow extends SearchableCard {
  id: number; dedupe_key: string; intent: Intent;
  /** 1: the whole row only stands for a card that somebody else has now. */
  handed: number;
  quantity?: number;
  notes?: string;
  /** 1: a sale, a trade or a handover names this row. */
  gone: number;
  /** Marked "Sold or gone" (./gone.ts): how many there were. */
  gone_qty?: number;
}

/** The person's cards that a sale, a trade or a handover names. */
export function goneCards(userId: number): Set<number | null> {
  return new Set(
    (getDb()
      .prepare(
        `SELECT sc.card_id AS id FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.user_id = ? AND sc.status IN ('sold','traded')
         UNION SELECT k.card_id FROM sales_kept k JOIN cards c ON c.id = k.card_id WHERE c.owner_id = ?
         UNION SELECT tc.card_id FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id WHERE t.attendee_id = ? AND t.status = 'completed' AND tc.side = 'attendee'
         UNION SELECT g.card_id FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.giver_id = ? AND l.status = 'done'
         UNION SELECT h.card_id FROM handovers h WHERE h.from_id = ? AND h.status = 'done'`,
      )
      .all(userId, userId, userId, userId, userId) as { id: number | null }[]).map((r) => r.id),
  );
}

/** The person's rows from this source by key, oldest first. One that was handed over is only here when nothing else has its key. */
export function rowsByKey(userId: number, source: CardSource): Map<string, OwnedRow> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.id, c.dedupe_key, c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade, c.category, c.year, c.condition, c.cert_number, c.intent, c.quantity, c.gone_qty, c.notes,
              ${HANDED("c")} AS handed, 0 AS gone
       FROM cards c WHERE c.owner_id = ? AND c.source = ? ORDER BY c.id`,
    )
    .all(userId, source) as OwnedRow[];
  const gone = goneCards(userId);
  const out = new Map<string, OwnedRow>();
  for (const r of rows) {
    if (gone.has(r.id)) r.gone = 1;
    const have = out.get(r.dedupe_key);
    if (!have || (have.handed && !r.handed)) out.set(r.dedupe_key, r);
  }
  return out;
}

type Entry = Pick<ImportedCard, "name" | "set_name" | "card_number" | "condition" | "intent" | "dedupe_key"> & Partial<Pick<ImportedCard, "grader" | "grade" | "cert_number" | "bare_key">>;
/** The keys the importers make for cards that several entries can share (dedupeKey in src/lib/importers/engine.ts). */
const NUMBERED = /^((?:id|card):[0-9a-f]+)(?:#\d+)?$/;

/** One side of a pair, an entry or a row, in the form it is compared in. */
interface Side {
  /** Its place in the file, for an entry. */
  i: number; row: OwnedRow | null; key: string; gone: boolean;
  /** Name, set and number. "" is "does not say", never "has none". */
  is: [string, string, string];
  condition: string; grade: string; slab: boolean; intent: string;
}
const sideOf = (c: Entry | OwnedRow, i: number, row: OwnedRow | null): Side => ({
  i, row, key: c.dedupe_key, gone: row !== null && (row.gone === 1 || row.handed === 1),
  is: [normalizeKeyPart(c.name), normalizeKeyPart(c.set_name ?? ""), normalizeKeyPart(c.card_number ?? "")],
  condition: normalizeKeyPart(c.condition ?? ""), grade: normalizeKeyPart(`${c.grader ?? ""} ${c.grade ?? ""}`),
  slab: Boolean(c.grader || c.grade || c.cert_number), intent: c.intent ?? "",
});

const differ = (a: string, b: string) => a !== "" && b !== "" && a !== b;
/** One says a grade, the other a raw card's condition: two things somebody can own side by side. */
const rawAndSlab = (a: Side, b: Side) => a.slab !== b.slab && (a.slab ? b : a).condition !== "" && a.condition !== b.condition;
/** They state another condition or grade. What a sale names must never turn into such a card. */
const anotherCopy = (a: Side, b: Side) => differ(a.condition, b.condition) || differ(a.grade, b.grade) || rawAndSlab(a, b);
/** Which of name, set and number both state and state differently. */
const changed = (a: Side, b: Side) => a.is.flatMap((v, f) => (differ(v, b.is[f]) ? [f] : []));
const shareWord = (a: string, b: string) => { const words = new Set(a.split(" ")); return b.split(" ").some((w) => words.has(w)); };
/** Under one platform id: the app calls it something else now, and its name or number, or part of its name, still says that it is this card. Its set alone does not. */
const renamed = (a: Side, b: Side) =>
  a.is[0] === b.is[0] || (a.is[2] !== "" && a.is[2] === b.is[2]) || (!differ(a.is[2], b.is[2]) && shareWord(a.is[0], b.is[0]));
/** Do all of these speak of one card, as far as they say anything? */
const oneCard = (list: readonly Side[]) => [0, 1, 2].every((f) => new Set(list.map((s) => s.is[f]).filter(Boolean)).size <= 1);

/** With more than this to choose from there is no telling, and looking at every pair would keep everybody else waiting. */
const CROWD = 100;

/** Entry -> its row, for the entries and rows under one platform id. */
function pairUp(entries: readonly Side[], rows: readonly Side[]): Map<number, OwnedRow> {
  const out = new Map<number, OwnedRow>();
  let left = [...entries];
  let free = [...rows];
  const exact = (s: Side) => s.is.join("|");
  /** Everyone left takes the first free row with the same `by` that is `fit`. With `sure`, only when nothing else could be meant. */
  const pass = (by: (s: Side) => string | null, fit: (e: Side, r: Side) => boolean, sure = false) => {
    if (!left.length || !free.length) return;
    const bucket = (list: readonly Side[]) => {
      const at = new Map<string, Side[]>();
      for (const s of list) { const k = by(s); if (k === null) continue; const have = at.get(k); if (have) have.push(s); else at.set(k, [s]); }
      return at;
    };
    const ok = (e: Side, r: Side) => fit(e, r) && !(r.gone && anotherCopy(e, r));
    const theirs = bucket(free);
    const rivals = sure ? bucket(left) : null;
    const used = new Set<Side>();
    // Its own number first, then a card they still have before one that is sold, then the oldest.
    for (const list of theirs.values()) list.sort((a, b) => Number(a.gone) - Number(b.gone));
    const byKey = new Map(free.map((r) => [r.key, r]));
    const certain = (e: Side, r: Side, k: string) => {
      const list = theirs.get(k)!, others = rivals!.get(k)!;
      return list.length <= CROWD && others.length <= CROWD && oneCard(list.filter((o) => ok(e, o))) && oneCard(others.filter((o) => ok(o, r)));
    };
    const take = (e: Side, own: boolean): boolean => {
      const k = by(e);
      const list = k === null ? undefined : theirs.get(k);
      if (!list) return false;
      let r = byKey.get(e.key);
      if (r && (used.has(r) || by(r) !== k || !ok(e, r))) r = undefined;
      if (!own) for (let at = 0, seen = 0; !r && at < list.length && seen < CROWD; at++) {
        if (used.has(list[at])) continue;
        seen++;
        if (ok(e, list[at])) r = list[at];
      }
      if (!r || (sure && !certain(e, r, k!))) return false;
      used.add(r);
      out.set(e.i, r.row!);
      return true;
    };
    for (const own of [true, false]) left = left.filter((e) => !take(e, own));
    free = free.filter((r) => !used.has(r));
  };

  pass((s) => `${exact(s)}|${s.condition}|${s.intent}`, () => true);
  pass((s) => `${exact(s)}|${s.condition}`, () => true);
  const single = oneCard(entries) && oneCard(rows);
  const same = (a: Side, b: Side) => changed(a, b).length === 0;
  // First everything that says the same condition, then what does not say, then a condition that was corrected.
  for (const [cond, fits] of [
    [(s: Side) => s.condition, () => true],
    [() => "", (a: Side, b: Side) => (!a.condition || !b.condition) && !rawAndSlab(a, b)],
    [() => "", (a: Side, b: Side) => !rawAndSlab(a, b)],
  ] as [(s: Side) => string, (a: Side, b: Side) => boolean][]) {
    pass((s) => `${exact(s)}|${cond(s)}`, fits);
    // The file has no set or no number, and they filled it in here (or the other way round).
    pass((s) => `${s.is[0]}|${cond(s)}`, (a, b) => same(a, b) && fits(a, b));
    // The app calls the card, its set or its number something else now. A new name and another condition at once is another card.
    const agrees = (a: Side, b: Side) => renamed(a, b) && fits(a, b) && !differ(a.condition, b.condition);
    pass((s) => `${s.is[0]}|${cond(s)}`, agrees, true);
    pass((s) => (s.is[2] ? `${s.is[2]}|${cond(s)}` : null), agrees, true);
    pass(cond, agrees, true);
    // One card in the file and one card here, by the platform's own id for it: then it is that card, whatever it is called now.
    if (single) pass(cond, fits);
  }
  return out;
}

/** Which slabs with a cert are rows that are here under another key: "entry -> row". See matchImport. */
function certRows(owned: ReadonlyMap<string, OwnedRow>, cards: readonly Entry[]): Map<number, OwnedRow> {
  const out = new Map<number, OwnedRow>();
  if (!cards.some((c) => c.cert_number)) return out;
  const theirs = new Map<string, OwnedRow>(), bases = new Map<string, OwnedRow[]>();
  for (const r of owned.values()) {
    const cert = r.cert_number && normCert(r.cert_number);
    if (cert) { const have = theirs.get(cert); if (!have || (have.handed && !r.handed)) theirs.set(cert, r); continue; }
    const base = NUMBERED.exec(r.dedupe_key)?.[1];
    if (base) { const have = bases.get(base); if (have) have.push(r); else bases.set(base, [r]); }
  }
  const taken = new Set<OwnedRow>(), left: number[] = [], bare = new Set<string>();
  const inFile = new Set(cards.filter((c) => c.cert_number).map((c) => c.dedupe_key));
  cards.forEach((c, i) => {
    if (!c.cert_number) { const base = NUMBERED.exec(c.dedupe_key)?.[1]; if (base) bare.add(base); return; }
    if (owned.has(c.dedupe_key)) return;
    const r = theirs.get(normCert(c.cert_number));
    if (r && !taken.has(r) && !inFile.has(r.dedupe_key) && !differ(normalizeKeyPart(r.grader ?? ""), normalizeKeyPart(c.grader ?? ""))) { taken.add(r); out.set(i, r); } else left.push(i);
  });
  // Saved before anybody read its cert, or as one of several: the slab its note names, then the first in the file. A slab in the file
  // that still has no cert is that row sooner than one with a cert that the row never heard of.
  for (const named of [true, false]) for (const i of left) {
    const c = cards[i];
    if (out.has(i) || !c.bare_key || (!named && bare.has(c.bare_key))) continue;
    const r = bases.get(c.bare_key)?.find((o) => !taken.has(o) && (!named || (o.notes ?? "").includes(c.cert_number!)));
    if (r) { taken.add(r); out.set(i, r); }
  }
  return out;
}

/**
 * Slabs that were saved as one entry, "2 copies", of which one was sold or handed over: nothing says which. They stay the one entry they were
 * until the file has caught up. Anything else would bring the slab back that is gone.
 */
export function asBefore(userId: number, source: CardSource, cards: readonly ImportedCard[], typed = false): ImportedCard[] {
  // A line that says no number says nothing about how many they have.
  if (typed) return cards.map((c) => (c.quantity === 1 ? { ...c, unsure: true } : c));
  return withYears(userId, source, withOldYears(userId, source, asOne(userId, source, cards)));
}
/** "87?" was no year, and the sheet says 1987 now: it is still that row, this time and the next. An app's own file knows its cards by an id. */
function withYears(userId: number, source: CardSource, cards: ImportedCard[]): ImportedCard[] {
  if (source !== "generic") return cards;
  const rows = rowsByKey(userId, source), taken = new Set(cards.map((c) => c.dedupe_key));
  const says = (c: ImportedCard | OwnedRow) => [c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade, c.condition].map((v) => normalizeKeyPart(v ?? "")).join("|");
  const free = [...rows.values()].filter((r) => !r.cert_number && !r.handed && !taken.has(r.dedupe_key));
  if (!free.length) return cards;
  const at = Map.groupBy(free, says);
  return cards.map((c) => {
    if (!c.year || c.cert_number || rows.has(c.dedupe_key)) return c;
    const list = (at.get(says(c)) ?? []).filter((r) => !taken.has(r.dedupe_key)), row = list.find((r) => r.year === c.year) ?? list.find((r) => !r.year && !r.gone);
    if (!row) return c;
    taken.add(row.dedupe_key);
    return { ...c, dedupe_key: row.dedupe_key };
  });
}
/** Cards that were saved while their year ("YR", "'89") was not read: each is still that row, and gets its year. */
function withOldYears(userId: number, source: CardSource, cards: ImportedCard[]): ImportedCard[] {
  if (!cards.some((c) => c.old_key)) return cards;
  const rows = rowsByKey(userId, source), taken = new Set(cards.map((c) => c.dedupe_key));
  const at = Map.groupBy([...rows.values()].filter((r) => !taken.has(r.dedupe_key)), (r) => NUMBERED.exec(r.dedupe_key)?.[1] ?? "");
  return cards.map((c) => {
    if (!c.old_key || rows.has(c.dedupe_key)) return c;
    const free = (at.get(c.old_key) ?? []).filter((r) => !taken.has(r.dedupe_key)), row = free.find((r) => r.year === c.year) ?? free.find((r) => !r.year);
    if (!row) return c;
    taken.add(row.dedupe_key);
    return { ...c, dedupe_key: row.dedupe_key };
  });
}
function asOne(userId: number, source: CardSource, cards: readonly ImportedCard[]): ImportedCard[] {
  if (!cards.some((c) => c.bare_key)) return [...cards];
  const keys = handedKeys(userId, source), sold = soldCopies(userId);
  if (!keys.size && !sold.size) return [...cards];
  const owned = rowsByKey(userId, source), at = new Map<string, ImportedCard>();
  return cards.flatMap((c) => {
    const key = c.bare_key ?? c.dedupe_key, row = owned.get(key);
    if (!row || row.cert_number || !(keys.has(key) || sold.has(row.id))) return [c];
    const have = at.get(key);
    if (have) { have.quantity += c.quantity; return []; }
    const one = { ...c, dedupe_key: key, cert_number: "", bare_key: undefined };
    at.set(key, one);
    return [one];
  });
}

/**
 * Lines that somebody typed, and no file that is brought up to date: each is a row only where it says the very same. Anything else gets a key of
 * its own, and whether a card that says more or less is meant is asked (sameCards). Typed again, it is that row again.
 */
function asTyped<T extends Entry>(owned: ReadonlyMap<string, OwnedRow>, cards: readonly T[]): T[] {
  const taken = new Set<string>();
  return cards.map((c) => {
    const base = NUMBERED.exec(c.dedupe_key)?.[1] ?? c.dedupe_key, l = look(whole(c));
    for (let n = 1; ; n++) {
      const key = n === 1 ? base : `${base}#${n}`, row = owned.get(key);
      if (taken.has(key) || (row && fits(l, look(whole(row))) !== 0)) continue;
      taken.add(key);
      return key === c.dedupe_key ? c : { ...c, dedupe_key: key };
    }
  });
}
const whole = (c: Partial<Parameters<typeof look>[0]>) => ({ name: "", category: "", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "", grade: "", cert_number: "", ...c });

/** The same cards, each under the key of the row it belongs to. A card with no row yet gets a key nobody else has. `typed`: lines, and no file. */
export function matchImport<T extends Entry>(owned: ReadonlyMap<string, OwnedRow>, cards: readonly T[], typed = false): T[] {
  if (typed) return asTyped(owned, cards);
  // Slabs first: a row that is one of them is no choice for the others.
  const slabs = certRows(owned, cards), used = new Set(slabs.values());
  const groups = new Map<string, { cards: number[]; rows: OwnedRow[] }>();
  cards.forEach((c, i) => {
    const base = NUMBERED.exec(c.dedupe_key)?.[1];
    if (!base) return;
    const g = groups.get(base);
    if (g) g.cards.push(i);
    else groups.set(base, { cards: [i], rows: [] });
  });
  const kept = new Set<string>();
  for (const [key, row] of owned) if (used.has(row)) kept.add(key); else groups.get(NUMBERED.exec(key)?.[1] ?? "")?.rows.push(row);

  const out = cards.map((c, i) => {
    const r = slabs.get(i);
    if (r) return { ...c, dedupe_key: r.dedupe_key };
    // The same number from another company is another slab.
    const other = c.cert_number && c.grader && owned.get(c.dedupe_key)?.grader;
    return other && normalizeKeyPart(other) !== normalizeKeyPart(c.grader!) ? { ...c, dedupe_key: `${c.dedupe_key}:${normalizeKeyPart(c.grader!)}` } : c;
  });
  for (const [base, g] of groups) {
    if (!g.rows.length && g.cards.length === 1 && !kept.has(cards[g.cards[0]].dedupe_key)) continue;
    const entries = g.cards.map((i) => sideOf(cards[i], i, null));
    const rows = g.rows.map((r) => sideOf(r, -1, r));
    // One entry and only the row of that very key: a card that was renamed or regraded in the app stays itself, unless that row was sold.
    if (entries.length === 1 && rows.length === 1 && !kept.has(entries[0].key) && entries[0].key === rows[0].key && !(rows[0].gone && anotherCopy(entries[0], rows[0]))) continue;
    const found = pairUp(entries, rows);
    const taken = new Set([...kept, ...g.rows.map((r) => r.dedupe_key)]);
    let n = 1;
    for (const { i } of entries) {
      let key = found.get(i)?.dedupe_key;
      if (key === undefined) {
        key = cards[i].dedupe_key;
        while (taken.has(key)) key = n++ === 1 ? base : `${base}#${n - 1}`;
        taken.add(key);
      }
      if (key !== cards[i].dedupe_key) out[i] = { ...cards[i], dedupe_key: key };
    }
  }
  return out;
}
