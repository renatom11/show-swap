// The passport: where a card has been. It belongs to one physical card, so an entry that stands for several copies has none.
//
// Public by design, so it holds only what was public already: shows where the card was in a case and whose booth that was,
// how many people collected its stamp, and that it changed hands. Never an amount, a note, or a private owner's name.
import { getDb } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import { showPhase, showToday, type Clock } from "@/lib/format";
import type { Card } from "@/lib/types";
import { vendorsAt } from "./show-size";
import { MIN_SEEN } from "./stamps";
import { nowIso } from "./util";
import { assertActive } from "./standing";

export const PRIVATE_OWNER = "a collector";

/**
 * Anybody can list a show, so "been to 6 shows" has to say what kind. With fewer vendors than this it is a small show: it is
 * in the passport like any other, called small, and the people who came there are not in the total. That takes nobody to
 * check, and is only the truth about a real small show. Inventing a bigger one takes that many accounts with cards of their own.
 */
export const SMALL_SHOW = 3;

export interface PassportShow {
  kind: "show"; at: string; show_name: string; slug: string | null; timezone: string; booth: string; vendor: string;
  /** People who came to see it there. Null while too few to say in public. */
  people: number | null;
  /** Fewer than SMALL_SHOW vendors had a case there. */
  small: boolean;
}
export interface PassportMove { kind: "move"; at: string; show_name: string; timezone: string; from: string; to: string; /** The giver says that it never happened (./trade-happened.ts). */ disputed?: boolean }
export type PassportPage = PassportShow | PassportMove;
export interface Passport {
  card_id: number;
  name: string;
  /** Oldest first. */
  pages: PassportPage[];
  /** Different shows, how many of them were small, and different people at the others. `people` is null while too few to say in public. */
  shows: number;
  small: number;
  people: number | null;
  moves: number;
}

interface Raw {
  kind: "show" | "move"; at: string; show_id: number | null; show_name: string; timezone: string; booth: string;
  from_name: string; to_name: string; from_id: number | null; to_id: number | null; people: number; vendors: number; disputed?: number;
  /** Whose case it was. Not kept: only for a page of a show that this row's owner may have been at with a table. */ by?: number;
}
type PassportCard = Pick<Card, "id" | "name" | "quantity" | "owner_id" | "created_at">;

const cardRow = (id: number) => getDb().prepare("SELECT id, name, quantity, owner_id, created_at FROM cards WHERE id = ?").get(id) as PassportCard | undefined;

/** The shows this row's own owner took it to. */
function shown(card: PassportCard, at: Clock, onlyShowCard?: number): Raw[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT sc.id AS sc_id, sc.status AS status, sc.updated_at AS updated_at, sc.added_at AS added_at, ${CARD_BOOTH} AS booth, u.name AS vendor, u.id AS vendor_id,
              s.id AS show_id, s.name AS show_name, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone,
              (sc.location <> 'off_site' OR EXISTS (SELECT 1 FROM pack_marks m WHERE m.show_card_id = sc.id AND m.back_day <> '')
                OR EXISTS (SELECT 1 FROM stamps st WHERE st.card_id = sc.card_id AND st.show_id = s.id)) AS there,
              (SELECT COUNT(*) FROM stamps st WHERE st.card_id = sc.card_id AND st.show_id = s.id) AS people
       FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id JOIN users u ON u.id = sv.user_id
       WHERE sc.card_id = ? AND sv.removed_at = '' ORDER BY s.starts_on, sc.id`,
    )
    .all(card.id) as {
      sc_id: number; status: string; updated_at: string; added_at: string; booth: string; vendor: string; vendor_id: number; show_id: number; show_name: string;
      starts_on: string; ends_on: string; timezone: string; there: number; people: number;
    }[];
  const gone = rows.filter((r) => r.status === "sold" || r.status === "traded").map((r) => r.updated_at).sort()[0];
  // It arrived with its earlier pages, so its trips with this owner start there.
  const arrived = (db.prepare("SELECT MAX(at) AS at FROM passport_pages WHERE card_id = ? AND kind = 'move'").get(card.id) as { at: string | null }).at ?? "";
  return rows
    .filter((r) => {
      if (onlyShowCard !== undefined) return r.sc_id === onlyShowCard;
      if (!r.there || showPhase(r, at) === "upcoming") return false;
      // Put into the case of a show that was over already: it was not there.
      if (r.added_at && showToday(r.timezone, r.added_at) > r.ends_on) return false;
      // Sold before that show opened. (A sale marks the card in every case it is in.)
      return !gone || showToday(r.timezone, gone) >= r.starts_on;
    })
    .map((r): Raw => ({
      kind: "show", at: arrived > r.starts_on ? arrived : r.starts_on, show_id: r.show_id, show_name: r.show_name, timezone: r.timezone, booth: r.booth,
      from_name: r.vendor, to_name: "", from_id: null, to_id: null, people: r.people, vendors: -1, by: r.vendor_id,
    }));
}

const inherited = (cardId: number) => getDb().prepare("SELECT * FROM passport_pages WHERE card_id = ? ORDER BY at, id").all(cardId) as Raw[];
const inOrder = (pages: Raw[]) => pages.map((p, i) => ({ p, i })).sort((a, b) => (a.p.at < b.p.at ? -1 : a.p.at > b.p.at ? 1 : a.i - b.i)).map((x) => x.p);

/** For a card that moved on: its last page says so. */
function lastMove(cardId: number): Raw[] {
  return getDb()
    .prepare(
      `SELECT 'move' AS kind, h.sold_at AS at, h.show_id AS show_id, h.show_name AS show_name, COALESCE(s.timezone, '') AS timezone, h.booth AS booth,
              CASE WHEN h.desk_id IS NULL THEN h.from_name ELSE '' END AS from_name, h.to_name AS to_name, CASE WHEN h.desk_id IS NULL THEN h.from_id END AS from_id, h.to_id AS to_id, 0 AS people, -1 AS vendors
       FROM handovers h LEFT JOIN shows s ON s.id = h.show_id WHERE h.card_id = ? AND h.status = 'done' AND h.whole = 1`,
    )
    .all(cardId) as Raw[];
}

/** Without the pages a card brought from a show that is not over: whose table it was on there before, and that it moved. */
function withoutLive(pages: Raw[], at: Clock): Raw[] {
  const shows = getDb().prepare("SELECT id, starts_on, ends_on, timezone FROM shows WHERE id IN (SELECT value FROM json_each(?))")
    .all(JSON.stringify(pages.flatMap((p) => p.show_id ?? []))) as { id: number; starts_on: string; ends_on: string; timezone: string }[];
  const on = new Set(shows.filter((s) => showPhase(s, at) !== "past").map((s) => s.id));
  return pages.filter((p) => !on.has(p.show_id ?? 0));
}

const isSmall = (r: Raw, vendors: ReadonlyMap<number, number>) => {
  const n = vendors.get(r.show_id ?? 0) ?? r.vendors;
  return n >= 0 && n < SMALL_SHOW;
};

/** SQL: everyone who stood in front of a card, whoever owned it then, leaving out small shows. Binds the card, their ids as JSON, the card. */
const VISITORS = `SELECT user_id FROM stamps WHERE card_id = ? AND COALESCE(show_id, 0) NOT IN (SELECT value FROM json_each(?))
  UNION SELECT user_id FROM passport_visitors WHERE card_id = ?`;
/** Its shows that were small, as JSON. */
function smallShows(cardId: number): string {
  const ids = (getDb().prepare("SELECT DISTINCT show_id AS id FROM stamps WHERE card_id = ? AND show_id IS NOT NULL").all(cardId) as { id: number }[]).map((r) => r.id);
  return JSON.stringify([...vendorsAt(ids)].filter(([, n]) => n < SMALL_SHOW).map(([id]) => id));
}
const visitors = (cardId: number) => (getDb().prepare(`SELECT COUNT(*) AS n FROM (${VISITORS})`).get(cardId, smallShows(cardId), cardId) as { n: number }).n;

/**
 * For whoever looks at a card in a case. While a show is on, what changed hands there is not said yet: "bought here an hour ago" would
 * weigh on the vendor's side of the table, and in a small hall it tells who sold it. The owner reads the whole of it (getPassport).
 */
export const publicPassport = (cardId: number, at: Clock = new Date(), /** Shown for a collector: nothing here says whose it is. */ lent = false): Passport | null => getPassport(cardId, at, true, lent);

/** Null for a card that is gone from ShowSwap, or an entry for several copies. Names nobody who did not ask to be named. */
export function getPassport(cardId: number, at: Clock = new Date(), forVisitors = false, lent = false): Passport | null {
  const card = cardRow(cardId);
  if (!card || card.quantity > 1) return null;
  const db = getDb();
  const before = [...inherited(cardId), ...lastMove(cardId)];
  const raw = inOrder([...(forVisitors ? withoutLive(before, at) : before), ...shown(card, at)]);
  if (lent) for (const r of raw) if (r.kind === "move" && r.to_id === card.owner_id) r.to_name = "";
  const ids = [...new Set(raw.flatMap((r) => [r.from_id, r.to_id]).filter((id): id is number => id !== null))];
  const named = new Map(
    (db.prepare("SELECT u.id AS id, u.name AS name FROM users u JOIN passport_names n ON n.user_id = u.id WHERE u.id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids)) as {
      id: number; name: string;
    }[]).map((u) => [u.id, u.name]),
  );
  if (lent) named.delete(card.owner_id);
  const slugs = new Map(
    (db.prepare("SELECT id, slug FROM shows WHERE removed_at = '' AND id IN (SELECT value FROM json_each(?))").all(JSON.stringify(raw.flatMap((r) => r.show_id ?? []))) as { id: number; slug: string }[]).map((s) => [s.id, s.slug]),
  );
  const vendors = vendorsAt(raw.map((r) => (r.kind === "show" ? r.show_id : null)));
  const who = (name: string, id: number | null) => name || named.get(id ?? 0) || PRIVATE_OWNER;
  const pages = raw.map((r): PassportPage =>
    r.kind === "show"
      ? {
          kind: "show", at: r.at, show_name: r.show_name, slug: slugs.get(r.show_id ?? 0) ?? null, timezone: r.timezone, booth: r.booth,
          vendor: lent && r.by === card.owner_id ? PRIVATE_OWNER : r.from_name, people: r.people >= MIN_SEEN ? r.people : null, small: isSmall(r, vendors),
        }
      : { kind: "move", at: r.at, show_name: r.show_name, timezone: r.timezone, from: who(r.from_name, r.from_id), to: who(r.to_name, r.to_id), ...(r.disputed && { disputed: true }) },
  );
  const people = visitors(cardId);
  // A fair of the same name another year is another show.
  const different = (rows: Raw[]) => new Set(rows.map((r) => (r.show_id === null ? `${r.show_name} ${r.at.slice(0, 7)}` : String(r.show_id)))).size;
  const shows = raw.filter((r) => r.kind === "show");
  return {
    card_id: cardId, name: card.name, pages,
    shows: different(shows),
    small: different(shows.filter((r) => isSmall(r, vendors))),
    people: people >= MIN_SEEN ? people : null,
    moves: raw.filter((r) => r.kind === "move" && !r.disputed).length,
  };
}

/** "This Charizard has been to 6 shows and 41 people have stood in front of it." Null before its first show. */
export function passportLine(p: Passport): string | null {
  const stood = p.people === null ? "" : `${p.people.toLocaleString("en-US")} people have stood in front of it`;
  if (!p.shows) return p.moves ? `This ${p.name} got a new owner at ${p.pages.find((x) => x.kind === "move" && !x.disputed)!.show_name || "a show"}.` : null;
  const kind = p.small === p.shows ? "small show" : "show";
  const some = p.small && p.small < p.shows ? `, ${p.small === 1 ? "one" : p.small} of them small,` : "";
  const been = `This ${p.name} has been to ${p.shows === 1 ? `one ${kind}` : `${p.shows} ${kind}s`}${some}`;
  if (!stood) return `${been.replace(/,$/, "")}.`;
  return stood ? `${been} and ${stood}.` : `${been}.`;
}

export interface Move { at: string; show_id: number | null; show_name: string; timezone: string; booth: string; from_name: string; to_name: string; /** Null: out of somebody else's case. The show says at which table; whose it was is left out. */ from_id: number | null; to_id: number }
/**
 * Write the card's whole history onto the row its new owner gets, and the move itself. A copy: what the old owner does later,
 * and whether they or the show stay on ShowSwap, no longer matters. One of several copies only takes the show it was sold at.
 */
export function sendPassport(fromCardId: number, toCardId: number, move: Move, showCardId: number | null, single: boolean): void {
  const db = getDb();
  const card = cardRow(fromCardId)!;
  const pages = single ? inOrder([...inherited(fromCardId), ...shown(card, nowIso())]) : showCardId === null ? [] : shown(card, nowIso(), showCardId).map((p) => ({ ...p, people: 0 }));
  const vendors = vendorsAt(pages.map((p) => p.show_id));
  writePages(toCardId, [...pages.map((p) => ({ ...p, vendors: vendors.get(p.show_id ?? 0) ?? p.vendors })), { ...move, kind: "move", people: 0, vendors: -1 }]);
  if (single) {
    db.prepare(`INSERT OR IGNORE INTO passport_visitors (card_id, user_id) SELECT ?, user_id FROM (${VISITORS})`).run(toCardId, fromCardId, smallShows(fromCardId), fromCardId);
  }
}
/** The card came back to somebody who had deleted it: everything but its last move, which did not count after all. */
export function returnPassport(fromCardId: number, toCardId: number): void {
  const pages = inherited(fromCardId);
  while (pages.length && pages.pop()!.kind !== "move");
  writePages(toCardId, pages);
  getDb().prepare("INSERT OR IGNORE INTO passport_visitors (card_id, user_id) SELECT ?, user_id FROM passport_visitors WHERE card_id = ?").run(toCardId, fromCardId);
}
function writePages(cardId: number, pages: readonly Raw[]): void {
  const add = getDb().prepare(
    "INSERT INTO passport_pages (card_id, kind, at, show_id, show_name, timezone, booth, from_name, to_name, from_id, to_id, people, vendors, disputed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  for (const p of pages) add.run(cardId, p.kind, p.at, p.show_id, p.show_name, p.timezone, p.booth, p.from_name, p.to_name, p.from_id, p.to_id, p.people, p.vendors, p.disputed ?? 0);
}
/** This one move is disputed, or not any more: in the passport of the card it made, and of whoever that card went on to. */
export function disputeMove(h: { new_card_id: number | null; from_id: number; to_id: number | null; sold_at: string }, on: boolean): void {
  getDb().prepare(
    `WITH RECURSIVE went(id) AS (SELECT @card UNION SELECT h.new_card_id FROM handovers h JOIN went w ON h.card_id = w.id WHERE h.status = 'done' AND h.new_card_id IS NOT NULL)
     UPDATE passport_pages SET disputed = @on WHERE card_id IN (SELECT id FROM went) AND kind = 'move' AND at = @at AND from_id = @from AND to_id = @to`,
  ).run({ card: h.new_card_id, on: on ? 1 : 0, at: h.sold_at, from: h.from_id, to: h.to_id });
}
/** The card came to this person in a trade that whoever gave it says never happened. */
export const isDisputed = (cardId: number, userId: number): boolean => getDb().prepare("SELECT 1 FROM passport_pages WHERE card_id = ? AND disputed = 1 AND to_id = ?").get(cardId, userId) !== undefined;

/** Whether this person is named in passports instead of "a collector". Read when a passport is shown, so it can be taken back. */
export function namedInPassports(userId: number): boolean {
  return getDb().prepare("SELECT 1 FROM passport_names WHERE user_id = ?").get(userId) !== undefined;
}
export function setNamedInPassports(userId: number, named: boolean): void {
  if (named) assertActive(userId);
  getDb().prepare(named ? "INSERT OR IGNORE INTO passport_names (user_id) VALUES (?)" : "DELETE FROM passport_names WHERE user_id = ?").run(userId);
}
