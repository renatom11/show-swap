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
  const marks = shopMarksOf(userId, cardIds);
  for (const [t, ids] of Map.groupBy(cardIds, (id) => rules.get(marks.get(id)?.place ?? "") ?? "")) {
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
    for (const { place, table } of said.slice(0, 200)) {
      const at = named(reg.booth, table);
      if (!at) db.prepare("DELETE FROM case_places WHERE show_vendor_id = ? AND place = ?").run(reg.id, place);
      else db.prepare("INSERT INTO case_places (show_vendor_id, place, at_table) VALUES (?, ?, ?) ON CONFLICT (show_vendor_id, place) DO UPDATE SET at_table = excluded.at_table").run(reg.id, place, at);
      const ids = db.prepare("SELECT sc.id FROM show_cards sc CROSS JOIN shop_marks m ON m.card_id = sc.card_id WHERE sc.show_vendor_id = ? AND m.place = ?").all(reg.id, place) as { id: number }[];
      n += put(at, ids.map((r) => r.id));
    }
    const at = named(reg.booth, rest);
    if (at) n += put(at, (db.prepare(`SELECT sc.id FROM show_cards sc WHERE ${UNSAID} AND ${NO_PLACE}`).all(reg.id) as { id: number }[]).map((r) => r.id));
    return n;
  });
}

/** Whether any of their cases names several tables: only then does the import speak of the places in a file. */
export const hasSeveralTables = (userId: number): boolean =>
  (getDb().prepare("SELECT booth FROM show_vendors WHERE user_id = ? AND removed_at = ''").all(userId) as { booth: string }[]).some((r) => tablesOf(r.booth).length > 0);
