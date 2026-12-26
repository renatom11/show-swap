import { getDb, keptFor, keptWork } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import { intentsFor, type CardLocation, type CaseEntry, type Intent, type Show, type ShowCard, type ShowCardStatus, type ShowVendor } from "@/lib/types";
import { assertOwnsCards } from "./cards";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { alertWants } from "./want-match";
import { settleBring } from "./bring";
import { settleEyes } from "./eyes-settle";
import { handedOverIds } from "./handed";
import { holdsAgain, holdsWaiting, noteHolds, takeHolds, type LostHold } from "./hold-back";
import { tellHome } from "./hold-news";
import { linksBack, nextEntry, noteTakenOut, wasIn, whereWas } from "./case-out";
import { leavingCase } from "./leaving";
import { settleLoops } from "./loop-settle";
import { cardsAfterAll } from "./no-cards";
import { assertStill, putAside } from "./copies";
import { shownSql } from "./part";
import { undoSale } from "./playset";
import { completeReservation } from "./reservations";
import { asShown, assertOwnEntries, closeSaid, lentNow } from "./lent-settle";
import { assertLoose } from "./lot-guard";
import { alertNewLoops } from "./loops";
import { cardsIn, inOrder, isAtTable, listedAt, listedIn, openCases, sameNocase, type Listed } from "./sheets";
import { shownWith, touchShown } from "./shown";
import { inTurn, firstOf, searchNeedles } from "@/lib/search/match";
import type { Clock } from "@/lib/format";
import {
  INTENTS, LOCATIONS, SHOW_CARD_STATUSES, assertOneOf, chunks, clampLimit, clampOffset, cleanIds,
  nowIso, placeholders, showTodaySql, shownClauses, tx,
} from "./util";
import { assertActive } from "./standing";
import { leftHere, onTheWay, saying } from "./same-day";
import { placeNew } from "./which-table";

/** SELECT producing CaseEntry rows. Aliases: sc show_cards, sv show_vendors, c cards, u users (vendor). */
export const CASE_SELECT = `
  SELECT c.*, sc.id AS show_card_id, sv.show_id AS show_id, sc.show_vendor_id AS show_vendor_id,
         sc.location AS location, sc.status AS status, sc.lent AS lent, u.id AS vendor_id, u.name AS vendor_name, ${CARD_BOOTH} AS booth, sc.at_table AS at_table, sc.part AS part, sc.away AS away
  FROM show_cards sc
  JOIN show_vendors sv ON sv.id = sc.show_vendor_id
  JOIN cards c ON c.id = sc.card_id
  JOIN users u ON u.id = sv.user_id`;

export interface AddToCaseResult {
  added: number;
  alreadyInCase: number;
  /** Left out because the card (quantity 1) is already sold or traded in another of your cases, or was handed over. Or it is in somebody else's case at this show. */
  skippedSold: number;
  /** The table said "We have no cards here", and does not any more (./no-cards.ts). */
  tickOff?: true;
  /** They are in another case on the same day, and the vendor said that they stay there (./same-day.ts). */
  stay?: number;
}

function registration(userId: number, showId: number): ShowVendor {
  const reg = getDb().prepare("SELECT * FROM show_vendors WHERE show_id = ? AND user_id = ?").get(showId, userId) as
    | ShowVendor
    | undefined;
  if (!reg) throw new NotAllowedError("Register for this show before adding cards to your case");
  return reg;
}

/** The show card plus its owner; throws unless userId is the vendor. */
function ownShowCard(userId: number, showCardId: number): ShowCard {
  const row = getDb()
    .prepare(
      `SELECT sc.*, sv.user_id AS vendor_user_id FROM show_cards sc
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ?`,
    )
    .get(showCardId) as (ShowCard & { vendor_user_id: number }) | undefined;
  if (!row) throw new NotFoundError("That card is not in a case");
  if (row.vendor_user_id !== userId) throw new NotAllowedError("That case belongs to another vendor");
  const { vendor_user_id: _v, ...sc } = row;
  void _v;
  return sc;
}

/**
 * Put cards from your inventory into your case for a show. You must be registered for the show and own every card.
 * Cards already in the case are left untouched (their location/status do not change).
 * A quantity-1 card that is already sold or traded in another of your cases is skipped and counted in `skippedSold`,
 * so a card sold at one show is not offered again at the next.
 * Some are in another of your cases on the same day: SameDayError has the question, and nothing was put in. saying() has the answer (./same-day.ts).
 * People whose want list matches a newly added card get an alert (alertWants never throws, so it cannot undo the add).
 */
export function addCardsToCase(
  userId: number,
  showId: number,
  cardIds: readonly number[],
  location: CardLocation = "on_floor",
  /** One of many that come in one after another (./quick): see alertWants. */
  oneByOne = false,
  /** Which of the vendor's tables (./which-table). Nobody with one table is asked. */
  table = "",
): AddToCaseResult {
  assertActive(userId);
  assertOneOf(location, LOCATIONS, "location");
  const reg = registration(userId, showId);
  const ids = assertOwnsCards(userId, cardIds);
  const db = getDb();
  const inCase = db.prepare("SELECT 1 FROM show_cards WHERE show_vendor_id = ? AND card_id = ?");
  const goneElsewhere = db.prepare(
    `SELECT 1 FROM cards c JOIN show_cards sc ON sc.card_id = c.id
     WHERE c.id = ? AND c.quantity <= 1 AND sc.show_vendor_id != ? AND sc.status IN ('sold','traded')
     UNION ALL SELECT 1 FROM cards c JOIN sales_kept k ON k.card_id = c.id WHERE c.id = ? AND c.quantity <= 1 LIMIT 1`,
  );
  const insert = db.prepare("INSERT OR IGNORE INTO show_cards (id, show_vendor_id, card_id, location, added_at) VALUES (?, ?, ?, ?, ?)");
  const fresh: number[] = [], back: number[] = [];
  const now = nowIso(), before = wasIn(reg.id, ids);
  const handed = handedOverIds(ids), lent = lentNow(ids);
  const gone = (id: number) => handed.has(id) || lent.get(id)?.show_id === showId || goneElsewhere.get(id, reg.id, id) !== undefined;
  // At home is at no show.
  const twice = location === "off_site" ? null : onTheWay(userId, showId, ids, (id) => !inCase.get(reg.id, id) && !gone(id));
  const done = tx(() => {
    const result: AddToCaseResult = { added: 0, alreadyInCase: 0, skippedSold: 0 };
    let next = nextEntry();
    for (const id of ids) {
      if (inCase.get(reg.id, id)) result.alreadyInCase++;
      else if (gone(id)) result.skippedSold++;
      else if (twice?.stay.has(id)) result.stay = (result.stay ?? 0) + 1;
      else {
        const was = before.get(id);
        if (!insert.run(was?.entry ?? next++, reg.id, id, location, was?.at ?? now).changes) continue;
        if (was?.entry) back.push(was.entry);
        result.added++;
        fresh.push(id);
        touchShown(id);
      }
    }
    linksBack(back);
    twice?.settle();
    placeNew(userId, reg.id, fresh, table);
    if (fresh.length && cardsAfterAll(reg.id)) result.tickOff = true;
    return result;
  });
  alertWants(reg.id, fresh, undefined, false, undefined, oneByOne);
  alertNewLoops(userId, showId, fresh);
  return done;
}

/** Add every card of one of your lists to your case for a show in one step. */
export function applyListToCase(
  userId: number,
  showId: number,
  listId: number,
  location: CardLocation = "on_floor",
  table = "",
): AddToCaseResult {
  assertActive(userId);
  const list = getDb().prepare("SELECT owner_id FROM lists WHERE id = ?").get(listId) as { owner_id: number } | undefined;
  if (!list) throw new NotFoundError("List not found");
  if (list.owner_id !== userId) throw new NotAllowedError("That list belongs to someone else");
  const ids = (getDb().prepare("SELECT card_id FROM list_cards WHERE list_id = ?").all(listId) as { card_id: number }[]).map(
    (r) => r.card_id,
  );
  return addCardsToCase(userId, showId, ids, location, false, table);
}

/** Vendor only. Bringing a card that was listed as not at the show alerts the people who want it. */
export function setLocation(userId: number, showCardId: number, location: CardLocation, /** Packed up on the last day: nobody has to hear that. */ quiet = false): ShowCard {
  assertActive(userId);
  assertOneOf(location, LOCATIONS, "location");
  const before = ownShowCard(userId, showCardId);
  const now = nowIso();
  getDb().prepare("UPDATE show_cards SET moved_at = CASE WHEN location <> ? THEN ? ELSE moved_at END, location = ?, updated_at = ? WHERE id = ?").run(location, now, location, now, showCardId);
  if (before.location === "off_site" && location !== "off_site") alertWants(before.show_vendor_id, [before.card_id], undefined, true);
  if (!quiet && (before.location === "off_site") !== (location === "off_site")) tellHome([showCardId], location !== "off_site");
  settleBring([showCardId]); // whoever asked for it to be brought hears the answer
  settleEyes([showCardId]);
  settleLoops([before.card_id]);
  return ownShowCard(userId, showCardId);
}

type SoldEntry = { id: number; reg: number; card: number };
/** Where these cards stand as sold or traded, in every case. */
const soldNow = (cardIds: readonly number[]) =>
  getDb().prepare("SELECT id, show_vendor_id AS reg, card_id AS card FROM show_cards WHERE status IN ('sold','traded') AND card_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(cardIds)) as SoldEntry[];
/** The sale was undone: whoever was told that it is gone and wants it hears that it is there. Nobody else, to them nothing has happened. */
function tellUnsold(sold: readonly SoldEntry[]): void {
  if (!sold.length) return;
  const free = getDb().prepare("SELECT 1 FROM show_cards WHERE id = ? AND status = 'available'");
  for (const [reg, l] of Map.groupBy(sold.filter((e) => free.get(e.id)), (e) => e.reg)) alertWants(reg, l.map((e) => e.card), undefined, false, undefined, false, true);
}

/**
 * Vendor only: live status during the show. Reservations follow (see applyShowCardStatus):
 * sold / traded completes the confirmed hold and declines pending requests; available declines the confirmed hold, and after a sale brings back
 * the holds it ended;
 * a quantity-1 card sold or traded here is marked the same in your other shows' cases.
 * One of several copies put on hold is one copy more: the rest stay on sale.
 * One of several copies sold or traded is one copy: what comes back is that copy's own entry, and the line stays on show (./copies.ts).
 * Use openReservationCounts to warn before a tap that ends someone's reservation.
 */
export function setStatus(userId: number, showCardId: number, status: ShowCardStatus, tappedAt?: string, /** It took somebody else to do it, so it does not say that the vendor is at the table. */ elsewhere = false, /** How many copies the phone showed that was tapped (./copies.ts). */ saw?: number, /** Several copies: the one that went is one put aside by hand. */ aside = false, /** Somebody else took it, not whoever had it on hold. */ other = false, /** Back on sale: everything that went in that one sale (./playset.ts). */ whole = false): ShowCard {
  assertActive(userId);
  assertOneOf(status, SHOW_CARD_STATUSES, "status");
  const sold = status === "available" ? soldNow([ownShowCard(userId, showCardId).card_id]) : [];
  const now = tx(() => {
    const sc = ownShowCard(userId, showCardId);
    assertLoose([showCardId], true);
    if (saw && saw > 1 && (status === "sold" || status === "traded")) assertStill(sc.card_id, saw, showCardId);
    return ownShowCard(userId, undoSale(showCardId, status, whole, { at: tappedAt, elsewhere, aside, holdsToo: true, ...(other && { confirmedTo: "declined" as const }) }));
  });
  closeSaid();
  tellUnsold(sold);
  return now;
}

/** Vendor only: of several copies, so many are put aside by hand, whoever they are for. The rest stay on sale, and nobody else is told. */
export function setAside(userId: number, showCardId: number, copies: number): ShowCard {
  assertActive(userId);
  return tx(() => {
    const sc = ownShowCard(userId, showCardId), card = getDb().prepare(`SELECT c.id AS id, ${shownSql()} AS quantity FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ?`).get(showCardId) as { id: number; quantity: number };
    if (!Number.isInteger(copies) || copies < 0) throw new ValidationError("Nothing to change");
    if (sc.lent || card.quantity < 2) throw new ValidationError("There is only one copy left. Look at the card again");
    if (sc.status === "sold" || sc.status === "traded") throw new ValidationError(`That card is marked ${sc.status}`);
    assertLoose([showCardId], true);
    putAside(showCardId, card, copies);
    settleLoops([card.id]);
    return ownShowCard(userId, showCardId);
  });
}

/** Vendor only: change location and/or status of many case entries at once (same rules as setStatus). Returns how many entries were updated. */
export function bulkUpdateCase(
  userId: number,
  showCardIds: readonly number[],
  patch: { location?: CardLocation; status?: ShowCardStatus; /** Sold or traded: to whoever had each of them on hold, or to somebody else. */ to?: "holder" | "other" },
  /** Is told how many pieces went, and whether any of the cards had several. */
  went?: { pieces: number; several: boolean },
): number {
  assertActive(userId);
  const ids = cleanIds(showCardIds);
  const location = patch.location !== undefined ? assertOneOf(patch.location, LOCATIONS, "location") : undefined;
  const status = patch.status !== undefined ? assertOneOf(patch.status, SHOW_CARD_STATUSES, "status") : undefined;
  if (!ids.length || (location === undefined && status === undefined)) return 0;
  const db = getDb();
  const arrived = new Map<number, number[]>();
  const moved: number[] = [], home: number[] = [], came: number[] = [];
  const sold = status === "available" ? soldNow(ids.map((id) => ownShowCard(userId, id).card_id)) : [];
  const n = tx(() => {
    for (const id of ids) {
      const sc = ownShowCard(userId, id);
      moved.push(sc.card_id);
      if (location && (location === "off_site") !== (sc.location === "off_site")) (location === "off_site" ? home : came).push(id);
      if (location && location !== "off_site" && sc.location === "off_site") arrived.set(sc.show_vendor_id, [...(arrived.get(sc.show_vendor_id) ?? []), sc.card_id]);
    }
    if (location !== undefined) {
      const now = nowIso();
      for (const part of chunks(ids)) {
        db.prepare(`UPDATE show_cards SET moved_at = CASE WHEN location <> ? THEN ? ELSE moved_at END, location = ?, updated_at = ? WHERE id IN (${placeholders(part.length)})`).run(location, now, location, now, ...part);
      }
      if (home.length) tellHome(home, false);
      if (came.length) tellHome(came, true);
      settleBring(ids);
      settleEyes(ids);
      settleLoops(moved);
    }
    if (status !== undefined) {
      assertLoose(ids, true);
      // One that is in a buyer's collection by now does not hold up the rest.
      const kept = status === "sold" || status === "traded" ? new Set<number>() : handedOverIds(moved);
      // Nor does one that is promised at another show on the same day.
      const away = new Set(status === "available" && ids.length > 1 ? (db.prepare("SELECT sc.id AS id FROM json_each(?) j CROSS JOIN show_cards sc ON sc.id = j.value WHERE sc.away = 1 AND sc.status = 'reserved'").all(JSON.stringify(ids)) as { id: number }[]).map((r) => r.id).filter((id) => leftHere(id) < 1) : []);
      const free = ids.filter((id, i) => !kept.has(moved[i]) && (away.size === ids.length || !away.has(id)));
      const holds = db.prepare("SELECT r.id FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id WHERE r.show_card_id = ? AND r.status = 'confirmed' AND sc.status IN ('available','reserved')");
      for (const id of free) {
        const held = patch.to === "holder" && (status === "sold" || status === "traded") ? (holds.all(id) as { id: number }[]) : [];
        const line = went && (status === "sold" || status === "traded") ? getCaseEntry(id) : null, open = line && line.status !== "sold" && line.status !== "traded";
        let n = 1;
        if (held.length === 1) n = completeReservation(userId, held[0].id, status as "sold" | "traded").copies;
        else undoSale(id, status, false, { holdsToo: true, ...(patch.to === "other" && { confirmedTo: "declined" as const }) });
        if (open) { went!.pieces += n; went!.several ||= n > 1 || (line.quantity > 1 && !line.lent); }
      }
      return location === undefined ? free.length : ids.length;
    }
    return ids.length;
  });
  closeSaid();
  for (const [reg, cards] of arrived) alertWants(reg, cards, undefined, true);
  tellUnsold(sold);
  return n;
}

/** Vendor only. The card stays in the inventory; reservations on this entry are deleted with it. */
export function removeFromCase(userId: number, showCardId: number): void {
  const { card_id, lent } = ownShowCard(userId, showCardId);
  if (lent) assertOwnEntries([{ lent, name: getCaseEntry(showCardId)?.name ?? "This" }], "Give it back instead");
  tx(() => {
    noteHolds([showCardId]);
    leavingCase([showCardId]);
    noteTakenOut([showCardId]);
    getDb().prepare("DELETE FROM show_cards WHERE id = ?").run(showCardId);
  });
  settleLoops([card_id]);
}
/** The same for many at once, in one go. Ids that are not in a case of theirs (any more), and cards that are not theirs, are passed over. `soldStay`: sold and traded ones as well, because the show's list of what went is read from the case. Returns how many went. */
export function removeManyFromCase(userId: number, showCardIds: readonly number[], soldStay = false): number {
  const db = getDb();
  const found = db
    .prepare("SELECT sc.id AS id, sc.card_id AS card_id, sc.status AS status FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ? AND sc.lent = 0 AND sc.id IN (SELECT value FROM json_each(?)) ORDER BY sc.id")
    .all(userId, JSON.stringify(cleanIds(showCardIds))) as { id: number; card_id: number; status: ShowCardStatus }[];
  const mine = soldStay ? found.filter((r) => r.status !== "sold" && r.status !== "traded") : found;
  if (!mine.length && found.length) throw new ValidationError("Those are sold or traded, and stay in the list of this show");
  if (!mine.length) throw new NotFoundError("Those cards are not in your case any more");
  tx(() => {
    noteHolds(mine.map((r) => r.id));
    leavingCase(mine.map((r) => r.id));
    noteTakenOut(mine.map((r) => r.id));
    for (const part of chunks(mine.map((r) => r.id))) db.prepare(`DELETE FROM show_cards WHERE id IN (${placeholders(part.length)})`).run(...part);
  });
  settleLoops(mine.map((r) => r.card_id));
  return mine.length;
}

/** "Undo" of taking out: back where each of them was, with the holds and requests that ended with it. Returns how many are in the case again. */
export function backIntoCase(userId: number, showId: number, cardIds: readonly number[], /** Is told how many holds and requests are back, and whose hold is not. */ said?: { back: number; lost: LostHold[] }): number {
  assertActive(userId);
  const reg = registration(userId, showId), at = new Map<string, { location: CardLocation; table: string; ids: number[] }>();
  const own = assertOwnsCards(userId, cardIds);
  for (const id of own) {
    const was = whereWas(reg.id, id), key = `${was.location} ${was.table}`, same = at.get(key);
    if (same) same.ids.push(id); else at.set(key, { ...was, ids: [id] });
  }
  return tx(() => {
    const was = wasIn(reg.id, own), holds = takeHolds([...was.values()].flatMap((w) => w.entry ?? []));
    holdsWaiting(holds, showId, was);
    // It was in this case a moment ago. Is it in another one by now, both say so.
    const n = saying({ do: "later" }, () => [...at.values()].reduce((n, g) => n + addCardsToCase(userId, showId, g.ids, g.location, false, g.table).added, 0));
    const got = holdsAgain(holds, userId, reg.id);
    if (said) Object.assign(said, got);
    return n;
  });
}

/** Everything in one vendor's case for one show (public). */
export function getCase(showVendorId: number): CaseEntry[] {
  const [of] = keptFor<Pick<CaseEntry, "show_id" | "show_vendor_id" | "vendor_id" | "vendor_name" | "booth">>(["show_vendors", "users~"],
    "SELECT sv.show_id AS show_id, sv.id AS show_vendor_id, u.id AS vendor_id, u.name AS vendor_name, sv.booth AS booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ?", showVendorId);
  if (!of) return [];
  const print = cardsIn(showVendorId);
  return inOrder(listedIn(showVendorId, of.vendor_id)).map((l) => asShown({ ...print.get(l.card_id)!, ...of, show_card_id: l.id, location: l.location, status: l.status, lent: l.lent, held: l.held, part: l.part, away: l.away, at_table: l.table, booth: l.table || of.booth }));
}

/** One case entry by show card id (public). Null when missing, or when the site's owner took the case down. */
export function getCaseEntry(showCardId: number): CaseEntry | null {
  const e = getDb().prepare(`${CASE_SELECT} WHERE sc.id = ? AND sv.removed_at = ''`).get(showCardId) as CaseEntry | undefined;
  return e ? asShown(e) : null;
}

/** For "add to case" pickers: which of the user's card ids are already in their case for this show. */
export function cardIdsInCase(userId: number, showId: number): number[] {
  return (
    getDb()
      .prepare(
        `SELECT sc.card_id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id
         WHERE sv.user_id = ? AND sv.show_id = ?`,
      )
      .all(userId, showId) as { card_id: number }[]
  ).map((r) => r.card_id);
}

export interface ShowSearch {
  /**
   * Free text. Every token must match one of name, set, card number, variant, grader, grade, category, year,
   * condition or cert number. Words match by prefix; numbers match whole words ("charizard base psa 9").
   */
  q?: string;
  /** Exact category, case-insensitive (see listShowCategories). */
  category?: string;
  /** "for_sale" and "for_trade" take in the cards that are both (intentsFor). */
  intent?: Intent;
  location?: CardLocation;
  status?: ShowCardStatus;
  /** The vendor's user id. */
  vendorId?: number;
  /** One case, by its registration. */
  table?: number;
  /** Only these show cards (./narrow.ts). */
  among?: ReadonlySet<number>;
  /** Tables nobody is at today, by registration (absentAt in ./away). Nothing is left out: their cards come last, and are none to walk to. */
  absent?: ReadonlySet<number>;
  /** Of these the ones on hold, which come after the others in every order. */
  held?: ReadonlySet<number>;
  limit?: number;  // default 60, max 500
  offset?: number;
}

/** Every match at a show, in the order pages list them: from the lists kept of its cases (./sheets). */
export function listedFor(showId: number, f: ShowSearch): readonly Listed[] {
  const tests: ((l: Listed) => boolean)[] = [];
  if (f.category) { const c = f.category.trim(); tests.push((l) => sameNocase(l.category, c)); }
  if (f.intent) { const any = intentsFor(assertOneOf(f.intent, INTENTS, "intent")); tests.push((l) => any.includes(l.intent)); }
  if (f.location) { const at = assertOneOf(f.location, LOCATIONS, "location"); tests.push((l) => l.location === at); }
  if (f.status) { const as = assertOneOf(f.status, SHOW_CARD_STATUSES, "status"); tests.push((l) => l.status === as); }
  if (f.among) { const these = f.among; tests.push((l) => these.has(l.id)); }
  if (f.vendorId !== undefined) tests.push((l) => l.owner_id === f.vendorId);
  if (f.table !== undefined) tests.push((l) => l.show_vendor_id === f.table);
  const needles = searchNeedles(f.q);
  if (needles) {
    if (!needles.length) return [];
    const found = new Set(shownWith([f.q!]));
    if (!found.size) return [];
    tests.push((l) => found.has(l.card_id));
  }
  const all = listedAt(showId);
  let fit = tests.length ? all.filter((l) => tests.every((t) => t(l))) : all;
  const { absent } = f, parts = firstOf(f.q).map((p) => new Set(shownWith([p])));
  if (parts.length) fit = inTurn(fit, parts.map((ids) => (l) => ids.has(l.card_id)));
  return absent?.size ? [...fit.filter((l) => !absent.has(l.show_vendor_id)), ...fit.filter((l) => absent.has(l.show_vendor_id))] : fit;
}
/** How many of the matches lie at a table nobody is at today. They are the last ones of the list. */
export function countAbsent(showId: number, f: ShowSearch): number {
  return f.absent?.size ? listedFor(showId, f).filter((l) => f.absent!.has(l.show_vendor_id)).length : 0;
}

// The walks of a whole hall lead past the same few hundred cards, and each card is four rows. So what was read of a case stays until that case
// is written. This only says where to look: a card that is not there is read, and the row says which case it is in.
const caseOf = new WeakMap<object, Map<number, number>>();
/** Case entries for these show card ids, in the order given. Unknown ids and those of a case that was taken down are skipped. */
export function getCaseEntries(showCardIds: readonly number[]): CaseEntry[] {
  const db = getDb();
  let where = caseOf.get(db);
  if (!where) caseOf.set(db, (where = new Map()));
  const cases = new Map<number, Map<number, CaseEntry>>(), byId = new Map<number, CaseEntry>();
  const seenIn = (reg: number) => {
    let c = cases.get(reg);
    if (!c) cases.set(reg, (c = keptWork(`entries ${reg}`, [`case ${reg}`, `print ${reg}`, "show_vendors", "users~"], () => new Map<number, CaseEntry>(), { grows: true })));
    return c;
  };
  for (const id of showCardIds) {
    const reg = where.get(id), had = reg !== undefined && seenIn(reg).get(id);
    if (had) byId.set(id, had);
  }
  for (const part of chunks(showCardIds.filter((id) => !byId.has(id)))) {
    const rows = db.prepare(`${CASE_SELECT} WHERE sv.removed_at = '' AND sc.id IN (${placeholders(part.length)})`).all(...part) as CaseEntry[];
    for (const r of rows.map(asShown)) {
      byId.set(r.show_card_id, r);
      where.set(r.show_card_id, r.show_vendor_id);
      seenIn(r.show_vendor_id).set(r.show_card_id, r);
    }
  }
  return showCardIds.flatMap((id) => { const e = byId.get(id); return e ? [{ ...e }] : []; });
}

/** "Is this card at the show?" Every match with its vendor and booth. With no filters it lists the whole show. */
export function searchShow(showId: number, filters: ShowSearch = {}): CaseEntry[] {
  const from = clampOffset(filters.offset);
  return getCaseEntries(listedFor(showId, filters).slice(from, from + clampLimit(filters.limit, 60)).map((l) => l.id));
}

/**
 * Ids of every match for the same filters, in searchShow's order (ignores limit/offset). Light enough to load a
 * whole show: sorting by market value reads these, orders them, then loads only the page it needs.
 */
export function searchShowIds(showId: number, filters: ShowSearch = {}): { show_card_id: number; card_id: number }[] {
  return listedFor(showId, filters).map((l) => ({ show_card_id: l.id, card_id: l.card_id }));
}

/** Total matches for the same filters (ignores limit/offset), for pagination. */
export function countShowSearch(showId: number, filters: ShowSearch = {}): number {
  return listedFor(showId, filters).length;
}

/** For the floor map: per vendor registration, and per table when the vendor said which, the matches for the same filters that are at their booth and not gone. */
export function countBoothMatches(showId: number, filters: ShowSearch = {}): { show_vendor_id: number; booth: string; count: number }[] {
  const counts = new Map<number, Map<string, number>>();
  for (const l of listedFor(showId, filters)) {
    if (!isAtTable(l) || filters.absent?.has(l.show_vendor_id)) continue;
    let at = counts.get(l.show_vendor_id);
    if (!at) counts.set(l.show_vendor_id, (at = new Map()));
    at.set(l.table, (at.get(l.table) ?? 0) + 1);
  }
  return openCases(showId).flatMap((c) => [...counts.get(c.id) ?? []].map(([table, count]) => ({ show_vendor_id: c.id, booth: table || c.booth, count })));
}

/** Categories present at a show with counts, biggest first (for the filter bar). */
export function listShowCategories(showId: number): { category: string; count: number }[] {
  const by = new Map<string, { category: string; count: number }>();
  for (const { category } of listedAt(showId)) {
    if (!category) continue;
    const key = category.toLowerCase(), c = by.get(key);
    if (c) c.count++;
    else by.set(key, { category, count: 1 });
  }
  return [...by.values()].sort((a, b) => b.count - a.count || (a.category < b.category ? -1 : 1));
}

export type GlobalCaseEntry = CaseEntry &
  Pick<Show, "starts_on" | "ends_on" | "city" | "region" | "venue" | "timezone"> & { show_slug: string; show_name: string };

const EVERY_SHOW = `SELECT c.*, sc.id AS show_card_id, sv.show_id AS show_id, sc.show_vendor_id AS show_vendor_id,
              sc.location AS location, sc.status AS status, sc.lent AS lent, u.id AS vendor_id, u.name AS vendor_name, ${CARD_BOOTH} AS booth, sc.at_table AS at_table, sc.part AS part, sc.away AS away,
              s.slug AS show_slug, s.name AS show_name, s.starts_on AS starts_on, s.ends_on AS ends_on,
              s.city AS city, s.region AS region, s.venue AS venue, s.timezone AS timezone
       FROM show_cards sc
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id
       JOIN shows s ON s.id = sv.show_id
       JOIN cards c ON c.id = sc.card_id
       JOIN users u ON u.id = sv.user_id`;
/**
 * "Is this card at any upcoming show?" Searches every show that has not ended (live + upcoming), soonest show first.
 * "Not ended" is judged per show in the show's own time zone, the same rule as showPhase. `today` defaults to now
 * (see Clock: a Date / ISO instant, or a plain YYYY-MM-DD applied to every show).
 * Sold and traded cards are left out. An empty query returns [].
 */
export function searchAllShows(q: string, opts: { limit?: number; offset?: number; today?: Clock } = {}): GlobalCaseEntry[] {
  const t = shownClauses(q, "c");
  if (!t.sql.length) return [];
  const today = showTodaySql(opts.today);
  return (getDb()
    .prepare(
      `${EVERY_SHOW} WHERE sv.removed_at = '' AND s.called_off = '' AND s.ends_on >= ${today.sql} AND sc.status IN ('available', 'reserved') AND ${t.sql.join(" AND ")}
       ORDER BY s.starts_on, s.id, c.name COLLATE NOCASE, sc.id
       LIMIT ? OFFSET ?`,
    )
    .all(...today.params, ...t.params, clampLimit(opts.limit, 60), clampOffset(opts.offset)) as GlobalCaseEntry[]).map(asShown);
}
/** The same search for a page: the first `each` of every show, what is on hold last, and how many there are at each, however many that is. */
export function searchEachShow(q: string, each: number, today?: Clock): { matches: number; entries: GlobalCaseEntry[] }[] {
  const t = shownClauses(q, "c");
  if (!t.sql.length) return [];
  const on = showTodaySql(today), db = getDb();
  const found = db
    .prepare(
      `SELECT sc.id AS id, sv.show_id AS show_id, sc.card_id AS card_id, sc.status AS status, sc.location AS location FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id JOIN cards c ON c.id = sc.card_id
       WHERE sv.removed_at = '' AND s.called_off = '' AND s.ends_on >= ${on.sql} AND sc.status IN ('available', 'reserved') AND ${t.sql.join(" AND ")}
       ORDER BY s.starts_on, s.id, sc.status = 'reserved', c.name COLLATE NOCASE, sc.id`,
    )
    .all(...on.params, ...t.params) as (Pick<Listed, "id" | "card_id" | "status" | "location"> & { show_id: number })[];
  const at = new Map<number, typeof found>(), parts = firstOf(q).map((p) => new Set(shownWith([p])));
  for (const f of found) { const g = at.get(f.show_id); if (g) g.push(f); else at.set(f.show_id, [f]); }
  const by = new Map([...at].map(([id, all]) => [id, (parts.length ? inTurn(all, parts.map((ids) => (l) => ids.has(l.card_id))) : all).map((f) => f.id)]));
  const first = JSON.stringify([...by.values()].flatMap((ids) => ids.slice(0, each)));
  const entries = new Map((db.prepare(`${EVERY_SHOW} WHERE sc.id IN (SELECT value FROM json_each(?))`).all(first) as GlobalCaseEntry[]).map((e) => [e.show_card_id, asShown(e)]));
  return [...by.values()].map((ids) => ({ matches: ids.length, entries: ids.slice(0, each).flatMap((id) => entries.get(id) ?? []) }));
}
