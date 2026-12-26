// "You have 19 cards twice. Keep one of each?" Cards that were saved before the year came out of a name, and pasted again after: the old row and
// the one that was read right. Which ones is written down once (src/lib/db/read-again.ts); here they become one card each, and come apart again
// with Undo. A row that something hangs on (a hold, a sale, a message, somebody's walk) is the one that stays. When both have something, both stay.
import { getDb } from "@/lib/db";
import { SCHEMA } from "@/lib/db/schema";
import { aboutOf, betterOwn } from "@/lib/tables/better";
import type { Card } from "@/lib/types";
import { deleteCard, updateCard, type CardInput } from "./cards";
import { NotAllowedError, ValidationError } from "./errors";
import { MARKED_GONE, isHandedOver } from "./handed";
import { fits, look } from "./same-card";
import { assertActive } from "./standing";
import { tx } from "./util";

/** Goes with the card and says nothing about anybody. */
const PLAIN = new Set(["card_search", "card_slots", "card_prices", "card_price_checks", "list_cards", "list_lines", "show_cards"]), PLAIN_ENTRY = new Set(["link_pictures", "card_looks"]);
/** By the entry in a case, without a reference in the database. */
const LOOSE = ["out_links", "bought", "case_spots", "line_places"];
type Raw = Record<string, string | number | null>;

/** Every table that points at a card or an entry in a case: one that comes later counts as something, too. */
function pointsAt(what: "cards" | "show_cards"): { table: string; col: string }[] {
  return [...SCHEMA.matchAll(/^CREATE TABLE IF NOT EXISTS (\w+) \(\n([\s\S]*?)\n\)/gm)].flatMap(([, table, body]) =>
    [...body.matchAll(/^\s+(\w+)\s[^\n]*?\bREFERENCES (\w+)\(id\)/gm)].filter((m) => m[2] === what).map((m) => ({ table, col: m[1] })));
}
/** Can a card go without anybody missing something? */
export function hangsOn(): (cardId: number) => boolean {
  const db = getDb();
  const card = pointsAt("cards").filter((p) => !PLAIN.has(p.table)).map((p) => db.prepare(`SELECT 1 FROM "${p.table}" WHERE "${p.col}" = ? LIMIT 1`));
  const entry = [...pointsAt("show_cards").filter((p) => !PLAIN_ENTRY.has(p.table)), ...LOOSE.map((table) => ({ table, col: "show_card_id" }))].map((p) => db.prepare(`SELECT 1 FROM "${p.table}" WHERE "${p.col}" IN (SELECT id FROM show_cards WHERE card_id = ?) LIMIT 1`));
  const state = db.prepare("SELECT 1 FROM show_cards WHERE card_id = ? AND (status <> 'available' OR held > 0 OR lent > 0) LIMIT 1");
  return (id) => [...card, ...entry, state].some((q) => q.get(id) !== undefined);
}

export interface Twin { old: number; name: string; about: string; /** Copies on the older one, and on the one from the list. */ was: number; list: number; /** The older one was sold: the other goes. */ sold: boolean }
interface Done { kept: number; /** updated_at of it, afterwards. */ at: string; before: Partial<CardInput>; card: Raw; rows: { table: string; row: Raw }[]; /** Lists it came into. */ lists: number[]; /** It was sold then. */ sold: boolean }
export interface Twice { pairs: Twin[]; /** Answered: this many are one card now, and can come apart again. */ undo: number }
type Pair = { old: Card & { away: number }; now: Card & { away: number } };

const rowOf = (userId: number) => {
  const r = getDb().prepare("SELECT pairs, undo FROM card_twins WHERE user_id = ?").get(userId) as { pairs: string; undo: string } | undefined;
  return r && { pairs: JSON.parse(r.pairs) as [number, number][], undo: JSON.parse(r.undo) as Done[] };
};
const goneNow = (c: Card & { away: number }) => !c.quantity || c.away > 0 || isHandedOver(c.id);
/** Those that still are one card twice. */
function open(userId: number, pairs: readonly [number, number][]): Pair[] {
  const get = getDb().prepare(`SELECT c.*, ${MARKED_GONE("c")} AS away FROM cards c WHERE c.id = ? AND c.owner_id = ?`);
  return pairs.flatMap(([a, b]) => {
    const old = get.get(a, userId) as Pair["old"] | undefined, now = get.get(b, userId) as Pair["now"] | undefined;
    return old && now && !goneNow(now) && fits(look({ ...old, ...betterOwn(old) }), look(now)) !== null ? [{ old, now }] : [];
  });
}
/** The older cards that wait for that answer. */
export const twinIds = (userId: number): Set<number> => new Set(open(userId, rowOf(userId)?.pairs ?? []).map((p) => p.old.id));

export function twiceFor(userId: number): Twice | null {
  const row = rowOf(userId);
  if (!row) return null;
  const pairs = open(userId, row.pairs).map(({ old, now }): Twin => ({ old: old.id, name: now.name, about: aboutOf(now), was: old.quantity, list: now.quantity, sold: goneNow(old) }));
  return pairs.length || row.undo.length ? { pairs, undo: pairs.length ? 0 : row.undo.length } : null;
}

const FIELDS = ["category", "set_name", "card_number", "year", "variant", "condition", "notes", "image_url"] as const;
/** `ids`: the older cards that were on the screen. `copies`: whose number is right where the two differ. Returns how many are one now, and how many stay two. */
export function keepOne(userId: number, ids: readonly number[], copies: "was" | "list"): { one: number; both: number } {
  assertActive(userId);
  const db = getDb(), row = rowOf(userId), hangs = hangsOn(), done: Done[] = [];
  if (!row) return { one: 0, both: 0 };
  return tx(() => {
    let both = 0;
    for (const p of open(userId, row.pairs)) {
      if (!ids.includes(p.old.id)) continue;
      const sold = goneNow(p.old), here = hangs(p.now.id);
      if (here && (sold || hangs(p.old.id))) { both++; continue; }
      const [keep, drop] = here ? [p.now, p.old] : [p.old, p.now];
      try {
        // Each pair by itself: one that is in somebody else's case just now changes nothing for the others.
        tx(() => {
          const rows = [...PLAIN].flatMap((table) => (db.prepare(`SELECT * FROM "${table}" WHERE card_id = ?`).all(drop.id) as Raw[]).map((r) => ({ table, row: r })));
          const card = db.prepare("SELECT * FROM cards WHERE id = ?").get(drop.id) as Raw, before: Partial<CardInput> = {}, lists: number[] = [];
          deleteCard(userId, drop.id);
          const line = db.prepare("INSERT OR REPLACE INTO list_lines (user_id, words, card_id) VALUES (?, ?, ?)");
          for (const { table, row: r } of rows) if (table === "list_lines") line.run(userId, r.words, keep.id);
          if (!sold) {
            const next: Partial<CardInput> = { ...betterOwn(keep) }, from = { ...drop, ...betterOwn(drop) };
            for (const f of FIELDS) if (!(next[f] ?? keep[f]) && from[f] && !(f === "condition" && keep.grade)) Object.assign(next, { [f]: from[f] });
            const n = copies === "was" ? p.old.quantity : p.now.quantity;
            if (n !== keep.quantity) next.quantity = n;
            for (const f of Object.keys(next) as (keyof CardInput)[]) Object.assign(before, { [f]: keep[f as keyof Card] });
            if (Object.keys(next).length) updateCard(userId, keep.id, next);
            for (const { table, row: r } of rows) {
              if (table === "show_cards" && !db.prepare("SELECT 1 FROM show_cards WHERE show_vendor_id = ? AND card_id = ?").get(r.show_vendor_id, keep.id)) put(table, { ...r, card_id: keep.id });
              if (table === "list_cards" && db.prepare("INSERT OR IGNORE INTO list_cards (list_id, card_id) VALUES (?, ?)").run(r.list_id, keep.id).changes) lists.push(Number(r.list_id));
            }
          }
          const { at } = db.prepare("SELECT updated_at AS at FROM cards WHERE id = ?").get(keep.id) as { at: string };
          done.push({ kept: keep.id, at, before, card, rows, lists, sold });
        });
      } catch (e) {
        if (!(e instanceof ValidationError || e instanceof NotAllowedError)) throw e;
        both++;
      }
    }
    if (done.length) db.prepare("UPDATE card_twins SET pairs = '[]', undo = ? WHERE user_id = ?").run(JSON.stringify(done), userId);
    else db.prepare("DELETE FROM card_twins WHERE user_id = ?").run(userId);
    return { one: done.length, both };
  });
}
function put(table: string, row: Raw): number {
  const cols = Object.keys(row);
  return Number(getDb().prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...cols.map((c) => row[c])).lastInsertRowid);
}
/** "Undo": two cards again, each as it was. One that was changed or sold since stays one. Returns how many came apart. */
export function twoAgain(userId: number): number {
  assertActive(userId);
  const db = getDb(), row = rowOf(userId), hangs = hangsOn();
  if (!row?.undo.length) return 0;
  return tx(() => {
    const back: [number, number][] = [];
    const taken = (table: "cards" | "show_cards", id: unknown) => db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id) !== undefined;
    for (const d of row.undo) {
      const kept = db.prepare(`SELECT c.*, ${MARKED_GONE("c")} AS away FROM cards c WHERE c.id = ? AND c.owner_id = ?`).get(d.kept, userId) as (Card & { away: number }) | undefined;
      const moved = d.rows.filter((r) => r.table === "show_cards" && db.prepare("SELECT 1 FROM show_cards WHERE id = ? AND card_id = ?").get(r.row.id, d.kept));
      if (!kept || kept.updated_at !== d.at || goneNow(kept) !== d.sold || (moved.length && hangs(d.kept))) continue;
      for (const m of moved) db.prepare("DELETE FROM show_cards WHERE id = ?").run(m.row.id);
      for (const list of d.lists) db.prepare("DELETE FROM list_cards WHERE list_id = ? AND card_id = ?").run(list, d.kept);
      // Its number may be another card's by now.
      const card = { ...d.card };
      if (taken("cards", card.id)) delete card.id;
      const id = put("cards", card);
      for (const { table, row: r } of d.rows) {
        if (table === "show_cards" && !db.prepare("SELECT 1 FROM show_vendors WHERE id = ?").get(r.show_vendor_id)) continue;
        if (table === "list_cards" && !db.prepare("SELECT 1 FROM lists WHERE id = ?").get(r.list_id)) continue;
        if (table === "list_lines") { db.prepare("INSERT OR REPLACE INTO list_lines (user_id, words, card_id) VALUES (?, ?, ?)").run(userId, r.words, id); continue; }
        const again: Raw = { ...r, card_id: id };
        if (table === "show_cards" && taken("show_cards", again.id)) delete again.id;
        put(table, again);
      }
      if (Object.keys(d.before).length) updateCard(userId, d.kept, d.before);
      back.push(kept.created_at <= String(d.card.created_at) ? [d.kept, id] : [id, d.kept]);
    }
    db.prepare("UPDATE card_twins SET pairs = ?, undo = '[]' WHERE user_id = ?").run(JSON.stringify(back), userId);
    if (!back.length) db.prepare("DELETE FROM card_twins WHERE user_id = ?").run(userId);
    return back.length;
  });
}
/** "They are two cards each", or done with looking at what became of them. */
export function leaveTwice(userId: number): void {
  assertActive(userId);
  getDb().prepare("DELETE FROM card_twins WHERE user_id = ?").run(userId);
}
