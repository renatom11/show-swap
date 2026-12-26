// Which of a shop's several tables a card is on. Only for a vendor whose booth field names two or more (src/lib/booths.ts): for everybody else
// show_cards.at_table stays '' and nothing here is asked, shown or written.
import { tableIn, tablesOf } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { shopMarksOf } from "./shop-marks";
import { assertActive } from "./standing";
import { cleanIds, tx } from "./util";

interface Reg { id: number; user_id: number; booth: string }
function ownTable(userId: number, showVendorId: number): Reg {
  const reg = getDb().prepare("SELECT id, user_id, booth FROM show_vendors WHERE id = ?").get(showVendorId) as Reg | undefined;
  if (!reg) throw new NotFoundError("Registration not found");
  if (reg.user_id !== userId) throw new NotAllowedError("That registration belongs to another vendor");
  return reg;
}
/** "" is "Not said". */
function named(booth: string, table: string): string {
  const at = tableIn(booth, table);
  if (table && !at) throw new ValidationError("Your booth number does not name that table");
  return at;
}

/** After the booth field was written: cards on a table that it no longer names are "Not said" again. No card is lost. */
export function settleTables(showVendorId: number): void {
  const db = getDb(), reg = db.prepare("SELECT booth FROM show_vendors WHERE id = ?").get(showVendorId) as { booth: string } | undefined;
  if (!reg) return;
  const still = JSON.stringify(tablesOf(reg.booth));
  db.prepare("UPDATE show_cards SET at_table = '' WHERE show_vendor_id = ? AND at_table <> '' AND at_table NOT IN (SELECT value FROM json_each(?))").run(showVendorId, still);
  db.prepare("DELETE FROM case_places WHERE show_vendor_id = ? AND at_table NOT IN (SELECT value FROM json_each(?))").run(showVendorId, still);
}

/**
 * Two vendors changed places. A vendor who has as many tables as before keeps their layout: what was at the first is at the first. Otherwise nobody
 * knows which card is where, and it is "Not said". `was`: the booth field before. Returns whether cards went along, or have to be said again.
 */
export function moveTables(showVendorId: number, was: string): "" | "along" | "ask" {
  const db = getDb(), { booth } = db.prepare("SELECT booth FROM show_vendors WHERE id = ?").get(showVendorId) as { booth: string }, from = tablesOf(was), to = tablesOf(booth);
  const said = db.prepare("SELECT 1 FROM show_cards WHERE show_vendor_id = ? AND at_table <> '' LIMIT 1").get(showVendorId) !== undefined, fits = from.length > 0 && from.length === to.length;
  if (fits) {
    // All in one go: a number can be old and new at once.
    const pairs = JSON.stringify(Object.fromEntries(from.map((t, i) => [t, to[i]])));
    for (const t of ["show_cards", "case_places"]) db.prepare(`UPDATE ${t} SET at_table = (SELECT value FROM json_each(?) WHERE key = at_table) WHERE show_vendor_id = ? AND at_table IN (SELECT key FROM json_each(?))`).run(pairs, showVendorId, pairs);
  }
  settleTables(showVendorId);
  return !said ? "" : fits ? "along" : to.length ? "ask" : "";
}

// updated_at stays: of a card that is gone it says when it went.
const SET = "UPDATE show_cards SET at_table = ? WHERE at_table <> ? AND id IN (SELECT value FROM json_each(?))";
const put = (table: string, ids: readonly number[]): number => (ids.length ? getDb().prepare(SET).run(table, table, JSON.stringify(ids)).changes : 0);

/** Vendor only: these entries of their own case are on this table now ("" takes the word back). Returns how many moved. */
export function moveToTable(userId: number, showCardIds: readonly number[], table: string): number {
  assertActive(userId);
  const ids = cleanIds(showCardIds);
  if (!ids.length) return 0;
  const rows = getDb().prepare(
    "SELECT sc.id, sc.show_vendor_id AS reg FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ? AND sc.id IN (SELECT value FROM json_each(?))",
  ).all(userId, JSON.stringify(ids)) as { id: number; reg: number }[];
  if (rows.length !== ids.length) throw new NotFoundError("Those cards are not in your case any more");
  return tx(() => {
    let n = 0;
    for (const [reg, of] of Map.groupBy(rows, (r) => r.reg)) n += put(named(ownTable(userId, reg).booth, table), of.map((r) => r.id));
    return n;
  });
}

/** Cards that have just been put in the case: on the table that was picked, or on the one that their place in the file is at. */
export function placeNew(userId: number, showVendorId: number, cardIds: readonly number[], table: string): void {
  assertActive(userId);
  const reg = ownTable(userId, showVendorId);
  if (!cardIds.length || !tablesOf(reg.booth).length) return;
  const db = getDb(), at = named(reg.booth, table);
  if (at) {
    db.prepare("UPDATE show_cards SET at_table = ? WHERE show_vendor_id = ? AND card_id IN (SELECT value FROM json_each(?))").run(at, reg.id, JSON.stringify(cardIds));
    return;
  }
  const rules = placeRules(reg.id);
  if (!rules.size) return;
  const marks = shopMarksOf(userId, cardIds), letters = new Map<string, string[]>();
  for (const [place, t] of rules) { const l = shelfLetter(place); if (l) letters.set(l, [...(letters.get(l) ?? []), t]); }
  // A new code: on the table of its letter, when all the others of that letter are on one.
  const atLetter = (place: string) => { const all = letters.get(shelfLetter(place)) ?? []; return all.length > 1 && all.every((t) => t === all[0]) ? all[0] : ""; };
  const tableFor = (place: string) => (place && (rules.get(place) ?? atLetter(place))) || "";
  for (const [t, ids] of Map.groupBy(cardIds, (id) => tableFor(marks.get(id)?.place ?? ""))) {
    if (t) db.prepare("UPDATE show_cards SET at_table = ? WHERE show_vendor_id = ? AND card_id IN (SELECT value FROM json_each(?))").run(t, reg.id, JSON.stringify(ids));
  }
}
const placeRules = (showVendorId: number) =>
  new Map((getDb().prepare("SELECT place, at_table FROM case_places WHERE show_vendor_id = ?").all(showVendorId) as { place: string; at_table: string }[]).map((r) => [r.place, r.at_table]));

/** After an import: a card that the file keeps somewhere else now goes to that place's table, in every case where the place was given one. */
export function followPlaces(userId: number, cardIds: readonly number[]): void {
  assertActive(userId);
  if (!cardIds.length) return;
  getDb().prepare(
    `UPDATE show_cards AS sc SET at_table = (SELECT p.at_table FROM shop_marks m JOIN case_places p ON p.place = m.place AND p.show_vendor_id = sc.show_vendor_id WHERE m.card_id = sc.card_id)
     WHERE sc.card_id IN (SELECT value FROM json_each(?)) AND sc.show_vendor_id IN (SELECT id FROM show_vendors WHERE user_id = ?)
       AND EXISTS (SELECT 1 FROM shop_marks m JOIN case_places p ON p.place = m.place AND p.show_vendor_id = sc.show_vendor_id WHERE m.card_id = sc.card_id AND p.at_table <> sc.at_table)`,
  ).run(JSON.stringify(cardIds), userId);
}

export interface CasePlace { place: string; cards: number; /** The table it is at, "" when that was not said yet. */ table: string }
/** The places in the vendor's file that cards of this case are kept in, the biggest first. [] for a vendor with one table, and when no file had such a column. */
export function casePlaces(userId: number, showVendorId: number): CasePlace[] {
  const reg = ownTable(userId, showVendorId);
  if (!tablesOf(reg.booth).length) return [];
  const rules = placeRules(reg.id);
  const rows = getDb().prepare(
    `SELECT m.place, COUNT(*) AS cards, MIN(sc.at_table) AS least, MAX(sc.at_table) AS most FROM show_cards sc CROSS JOIN shop_marks m ON m.card_id = sc.card_id
     WHERE sc.show_vendor_id = ? AND m.place <> '' AND sc.status IN ('available', 'reserved') GROUP BY m.place ORDER BY cards DESC, m.place`,
  ).all(reg.id) as { place: string; cards: number; least: string; most: string }[];
  return rows.map(({ place, cards, least, most }) => ({ place, cards, table: rules.get(place) ?? (least === most ? least : "") }));
}

/** "A" of "A6-3": the shelf a code begins with. "" for "Case A" and "12". */
export const shelfLetter = (place: string): string => /^([a-z])[\s./-]?\d/i.exec(place.trim())?.[1].toUpperCase() ?? "";
/** The places as they are asked about: by letter where that makes the questions far fewer, and the others one by one. */
export function byShelf(places: readonly CasePlace[]): { shelves: { letter: string; cards: number; /** Null: not all on one. */ table: string | null; places: CasePlace[] }[]; others: CasePlace[] } {
  const at = Map.groupBy(places, (p) => shelfLetter(p.place)), lettered = places.length - (at.get("")?.length ?? 0), letters = at.size - (at.has("") ? 1 : 0);
  if (lettered < 4 || letters * 2 > lettered) return { shelves: [], others: [...places] };
  const shelves = [...at].filter(([l]) => l).sort(([a], [b]) => a.localeCompare(b)).map(([letter, of]) => ({
    letter, cards: of.reduce((n, p) => n + p.cards, 0), table: of.every((p) => p.table === of[0].table) ? of[0].table : null, places: of.toSorted((a, b) => a.place.localeCompare(b.place, "en", { numeric: true })),
  }));
  return { shelves, others: at.get("") ?? [] };
}

const UNSAID = "sc.show_vendor_id = ? AND sc.at_table = '' AND sc.status IN ('available', 'reserved')";
const NO_PLACE = "NOT EXISTS (SELECT 1 FROM shop_marks m WHERE m.card_id = sc.card_id AND m.place <> '')";
const count = (where: string, showVendorId: number) => (getDb().prepare(`SELECT COUNT(*) AS n FROM show_cards sc WHERE ${where}`).get(showVendorId) as { n: number }).n;
/** Cards of this case that have no table yet. 0 for a vendor with one table. */
export function noTableYet(userId: number, showVendorId: number): number {
  const reg = ownTable(userId, showVendorId);
  return tablesOf(reg.booth).length ? count(UNSAID, reg.id) : 0;
}
/** Those of them that no file gives a place: they are asked about as one. */
export function noPlaceNoTable(userId: number, showVendorId: number): number {
  const reg = ownTable(userId, showVendorId);
  return tablesOf(reg.booth).length ? count(`${UNSAID} AND ${NO_PLACE}`, reg.id) : 0;
}

/** "Case A, 40 cards: E01." For the cards of those places in this case, and remembered for the ones that come after. `rest`: the table of the cards that have neither a place nor a table. */
export function sayPlaces(userId: number, showVendorId: number, said: readonly { place: string; table: string }[], rest = ""): number {
  assertActive(userId);
  const reg = ownTable(userId, showVendorId), db = getDb();
  if (!tablesOf(reg.booth).length) throw new ValidationError("Your booth number names one table");
  return tx(() => {
    let n = 0;
    const rules = placeRules(reg.id), tables = new Map(said.slice(0, 1000).map(({ place, table }) => [place, named(reg.booth, table)]));
    for (const [place, at] of tables) {
      if ((rules.get(place) ?? "") === at) continue;
      if (!at) db.prepare("DELETE FROM case_places WHERE show_vendor_id = ? AND place = ?").run(reg.id, place);
      else db.prepare("INSERT INTO case_places (show_vendor_id, place, at_table) VALUES (?, ?, ?) ON CONFLICT (show_vendor_id, place) DO UPDATE SET at_table = excluded.at_table").run(reg.id, place, at);
    }
    // Read once, however many places there are.
    const cards = tables.size ? db.prepare("SELECT sc.id, m.place FROM show_cards sc CROSS JOIN shop_marks m ON m.card_id = sc.card_id WHERE sc.show_vendor_id = ? AND m.place <> ''").all(reg.id) as { id: number; place: string }[] : [];
    for (const [at, of] of Map.groupBy(cards.filter((c) => tables.has(c.place)), (c) => tables.get(c.place)!)) n += put(at, of.map((c) => c.id));
    const at = named(reg.booth, rest);
    if (at) n += put(at, (db.prepare(`SELECT sc.id FROM show_cards sc WHERE ${UNSAID} AND ${NO_PLACE}`).all(reg.id) as { id: number }[]).map((r) => r.id));
    return n;
  });
}
