// The low half of "Give my cards to a vendor for the day" (./lent.ts has its rules): what every other file has to ask or say about a card that is in
// somebody else's case. Nothing here checks who is acting, except where it says so.
import { getDb } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import { nowIso, showToday, type Clock } from "@/lib/format";
import { isNoBooth } from "@/lib/floormap";
import { SAID } from "@/lib/ring/words";
import type { CaseEntry, Intent, ShowCardStatus } from "@/lib/types";
import { NotAllowedError, ValidationError } from "./errors";
import { HANDED_MESSAGE } from "./handed";
import { leavingCase } from "./leaving";
import { notify } from "./notifications";
import { nameAt } from "./old-names";
import { isRinger, ring } from "./ring";
import { tx } from "./util";
import { shownOf } from "./part";

/** 'in': in the case. 'back': with its owner again. */
export type LentState = "in" | "sold" | "traded" | "back";
export interface LentRow {
  id: number; show_id: number; owner_id: number; vendor_id: number; card_id: number | null; show_card_id: number | null; title: string; booth: string; state: LentState;
  at: string; asked_at: string; owner_at: string; vendor_at: string; moved_at: string; no_at: string;
}
/** The record with what both sides read next to it. The booth is where the table is now, for as long as the card is in its case. */
export interface LentFull extends LentRow {
  slug: string; show_name: string; starts_on: string; ends_on: string; timezone: string; owner_name: string; vendor_name: string; table_id: number | null; status: ShowCardStatus | null;
}
const FULL = `SELECT l.id, l.show_id, l.owner_id, l.vendor_id, l.card_id, l.show_card_id, l.title, l.state, l.at, l.asked_at, l.owner_at, l.vendor_at, l.moved_at, l.no_at, COALESCE(${CARD_BOOTH}, l.booth) AS booth,
    s.slug AS slug, s.name AS show_name, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone,
    o.name AS owner_name, v.name AS vendor_name, sv.id AS table_id, sc.status AS status
  FROM lent_cards l JOIN shows s ON s.id = l.show_id JOIN users o ON o.id = l.owner_id JOIN users v ON v.id = l.vendor_id
  LEFT JOIN show_cards sc ON sc.id = l.show_card_id LEFT JOIN show_vendors sv ON sv.id = sc.show_vendor_id`;
export const lentWhere = (where: string, ...params: (string | number)[]): LentFull[] => getDb().prepare(`${FULL} WHERE ${where}`).all(...params) as LentFull[];

/** "Vintage Vault’s table at booth A12" */
export const tableWords = (r: Pick<LentFull, "vendor_name" | "booth">) => `${r.vendor_name}’s table${isNoBooth(r.booth) ? "" : ` at booth ${r.booth}`}`;
const caseWords = (r: Pick<LentFull, "vendor_name" | "booth">) => `${r.vendor_name}’s case${isNoBooth(r.booth) ? "" : ` at booth ${r.booth}`}`;
export const lentHref = (r: Pick<LentFull, "slug" | "id">) => `/shows/${r.slug}/lent#lent-${r.id}`;

/**
 * What anybody may read of an entry in a case. A lent card is shown as the vendor's, who is the one at the table: never whose it is, nor what only
 * the owner wrote. The cert number and the owner's name are for the two people of the record (./lent), and come from nowhere else.
 */
export function asShown<T extends CaseEntry>(e: T): T {
  const vendor_name = nameAt(e.show_id, e.vendor_id, e.vendor_name);
  if (vendor_name !== e.vendor_name) e = { ...e, vendor_name };
  if (e.part) e = { ...e, quantity: shownOf(e.quantity, e.part) };
  return e.lent ? { ...e, owner_id: e.vendor_id, notes: "", cert_number: "", quantity: 1, external_id: "", dedupe_key: "" } : e;
}

// ---------------------------------------------------------------- what may not be done meanwhile

/** Of these cards, the ones in somebody else's case at this moment. */
export function lentNow(cardIds: readonly number[]): Map<number, LentRow> {
  if (!cardIds.length) return new Map();
  const rows = getDb().prepare("SELECT l.* FROM json_each(?) j CROSS JOIN lent_cards l ON l.card_id = j.value WHERE l.state = 'in'").all(JSON.stringify(cardIds)) as LentRow[];
  const theirs = rows.some((r) => r.owner_at) ? new Set(saidBack(new Date()).map((r) => r.id)) : null;
  return new Map(rows.filter((r) => !theirs?.has(r.id)).map((r) => [r.card_id!, r]));
}
/** The owner has said that they have it back, and nothing keeps it in the case: it is theirs again, also in the moment before the entry is gone. */
const saidBack = (at: Clock): LentFull[] => lentWhere("l.state = 'in' AND l.owner_at <> ''").filter((r) => !waitsForHold(r, at));
/** Takes those out of their cases. Called where a hold ends, and before anybody can ask for one of them. */
export function closeSaid(at: Clock = new Date()): void {
  const rows = saidBack(at);
  if (rows.length) tx(() => {
    for (const r of rows) {
      endLent(r);
      notify(r.vendor_id, { kind: "lent", dedupeKey: `lent:${r.id}:back`, href: lentHref(r), text: `${r.owner_name} has ${r.title} back. It is out of your case at ${r.show_name}.` });
    }
  });
}
/** Only somebody's hold keeps a card there that its owner has back, and only until the show is over. */
export const waitsForHold = (r: Pick<LentFull, "status" | "timezone" | "ends_on">, at: Clock = new Date()): boolean => r.status === "reserved" && showToday(r.timezone, at) <= r.ends_on;
/** Also the ones that were sold there and have not reached their buyer: until the show is over, the row is the vendor's record of the sale too. */
export function lentLocked(ownerId: number, cardIds?: readonly number[]): Map<number, LentFull> {
  const some = cardIds ? " AND l.card_id IN (SELECT value FROM json_each(?))" : "", today = (r: LentFull) => showToday(r.timezone) <= r.ends_on;
  const rows = lentWhere(
    `l.owner_id = ? AND l.card_id IS NOT NULL AND l.state <> 'back'${some} AND (l.state = 'in' OR NOT EXISTS (SELECT 1 FROM handovers h WHERE h.show_card_id = l.show_card_id AND h.status = 'done'))`,
    ownerId, ...(cardIds ? [JSON.stringify(cardIds)] : []),
  );
  return new Map(rows.filter((r) => (r.state === "in" ? !r.owner_at || waitsForHold(r) : today(r))).map((r) => [r.card_id!, r]));
}
/** Owner: what is written on the card, how many there are of it and the row itself stay as they are for as long as somebody else has the card. */
export function assertNotLent(ownerId: number, cardIds: readonly number[]): void {
  const [r] = lentLocked(ownerId, cardIds).values();
  if (!r) return;
  throw new ValidationError(r.state === "in" ? `${r.title} is ${r.owner_at ? "still on hold for somebody in" : "in"} ${caseWords(r)}. ${r.owner_at ? "The hold has to end first" : "Ask for it back first"}` : `${r.title} was ${r.state} at ${tableWords(r)}, and has not been handed over yet. You can change it when the show is over`);
}
/** Vendor: a card in their case that is not theirs. */
export function assertOwnEntries(entries: readonly { lent: number; name: string }[], instead: string): void {
  const e = entries.find((x) => x.lent);
  if (e) throw new NotAllowedError(`${e.name} is not your card. ${instead}`);
}

/** Owner: for sale, for trade or only to be seen, while it is in the case. Who promised it to somebody hears it, so it waits for a hold to end. */
export function lentIntent(ownerId: number, cardIds: readonly number[], intent: Intent): void {
  const lent = [...lentNow(cardIds).keys()];
  if (!lent.length) return;
  const changed = new Set((getDb().prepare("SELECT id FROM cards WHERE owner_id = ? AND intent <> ? AND id IN (SELECT value FROM json_each(?))").all(ownerId, intent, JSON.stringify(lent)) as { id: number }[]).map((c) => c.id));
  for (const r of lentLocked(ownerId, lent).values()) {
    if (!changed.has(r.card_id!)) continue;
    if (r.status === "reserved") throw new ValidationError(`Somebody has ${r.title} on hold at ${tableWords(r)}. Talk to them before you change it`);
    notify(r.vendor_id, { kind: "lent", dedupeKey: `lent:${r.id}:intent:${intent}:${nowIso().slice(0, 16)}`, href: lentHref(r), text: `${r.owner_name} changed ${r.title}, which is in your case: ${INTENT_WORDS[intent]}.` });
  }
}
const INTENT_WORDS: Record<Intent, string> = { for_sale: "it is for sale", for_trade: "it is for trade", sale_or_trade: "it is for sale or trade", pc: "it is only there to be seen, not for sale" };

// ---------------------------------------------------------------- what happens in the case

/**
 * applyShowCardStatus is about to set this status. A single card has one place: while it is in somebody else's case, only that entry can say that it is
 * sold, and only that entry can take it back.
 */
export function lentAllows(entry: { id: number; card_id: number; lent: number; quantity: number }, status: ShowCardStatus, was: ShowCardStatus): void {
  const gone = (s: ShowCardStatus) => s === "sold" || s === "traded", db = getDb();
  if (gone(status) === gone(was)) return;
  if (entry.lent) {
    if (!gone(status) && db.prepare("SELECT 1 FROM handovers WHERE show_card_id = ? AND status = 'done'").get(entry.id)) throw new ValidationError(HANDED_MESSAGE);
    return;
  }
  if (entry.quantity > 1) return;
  const other = db.prepare("SELECT lent AS id FROM show_cards WHERE card_id = ? AND lent > 0 AND id <> ?").get(entry.card_id, entry.id) as { id: number } | undefined, [r] = other ? lentWhere("l.id = ?", other.id) : [];
  if (r) throw new ValidationError(gone(status) ? `${r.title} is in ${caseWords(r)}. It can be sold there, or here once it is back with you` : `${r.title} was ${r.state} at ${tableWords(r)}, so only they can put it back on show`);
}

/** The entry of this record is sold, traded or on show again: the owner hears it at once. */
export function lentMoved(lentId: number, status: ShowCardStatus): void {
  const [r] = lentWhere("l.id = ?", lentId), now = nowIso(), state: LentState = status === "sold" || status === "traded" ? status : "in";
  if (!r || r.state === "back" || r.state === state) return;
  getDb().prepare("UPDATE lent_cards SET state = ?, moved_at = ?, owner_at = '', vendor_at = '', no_at = '' WHERE id = ?").run(state, now, r.id);
  notify(r.owner_id, {
    kind: "lent", dedupeKey: `lent:${r.id}:${state}:${now}`, href: lentHref(r),
    text: state === "in" ? `${r.title} is not ${r.state} after all. It is on show again in ${caseWords(r)}, at ${r.show_name}.` : `${r.title} was marked ${state} at ${tableWords(r)}, at ${r.show_name}. See them there: what you agreed is between the two of you.`,
  });
  if (state !== "in") say(r, SAID.lentSold(isNoBooth(r.booth) ? "" : r.booth));
}
/** A phone that rings when it is locked. No name and no card. */
function say(r: LentFull, words: { t: string; b: string; l: string }): void {
  if (isRinger(r.owner_id)) ring(r.owner_id, `lent:${r.id}`, "said", r.id, { hint: JSON.stringify({ show: r.show_id, ...words, u: lentHref(r).split("#")[0] }) });
}

/** The card is out of the case, and the record is closed. Whoever had it on hold hears it. Run it inside a transaction. */
export function endLent(r: LentRow, at: string = nowIso()): void {
  const db = getDb();
  if (r.show_card_id !== null) {
    leavingCase([r.show_card_id]);
    db.prepare("DELETE FROM show_cards WHERE id = ? AND lent = ?").run(r.show_card_id, r.id);
  }
  db.prepare("UPDATE lent_cards SET state = 'back', moved_at = ? WHERE id = ?").run(at, r.id);
}

/** The owner has a card again that was sold from somebody else's case (./handover): it does not go back into that case by itself. True when it was one. */
export function lentAgain(entryId: number): boolean {
  const entry = getDb().prepare("SELECT lent FROM show_cards WHERE id = ?").get(entryId) as { lent: number } | undefined, [r] = entry?.lent ? lentWhere("l.id = ?", entry.lent) : [];
  if (!entry?.lent) return false;
  // Months after the show the record itself is gone.
  if (!r) return getDb().prepare("DELETE FROM show_cards WHERE id = ?").run(entryId).changes > 0;
  endLent(r);
  notify(r.vendor_id, { kind: "lent", dedupeKey: `lent:${r.id}:again`, href: lentHref(r), text: `${r.owner_name} has ${r.title} again, so it is out of your case. It was ${r.state} at your table at ${r.show_name}.` });
  return true;
}

/** The owner says that the slab is missing, and nobody should walk to a table for it. The vendor hears that from us. */
export function lentMissing(entryIds: readonly number[]): Set<number> {
  const out = new Set<number>(), put = getDb().prepare("UPDATE show_cards SET location = 'off_site', updated_at = ? WHERE id = ?");
  for (const r of entryIds.length ? lentWhere("l.show_card_id IN (SELECT value FROM json_each(?))", JSON.stringify(entryIds)) : []) {
    put.run(nowIso(), r.show_card_id!);
    out.add(r.show_card_id!);
    notify(r.vendor_id, { kind: "lent", dedupeKey: `lent:${r.id}:missing`, href: lentHref(r), text: `${r.owner_name} put up a notice that ${r.title} is missing. It was in your case at ${r.show_name}, where it now says that it is not at the show. If you have it, tell them.` });
  }
  return out;
}

// ---------------------------------------------------------------- leaving

/** What is held out and not answered, between two people or all of somebody's. */
export function partLent(userId: number, withId?: number): void {
  const db = getDb(), rows = db.prepare(
    "SELECT o.id AS id, o.owner_id AS owner, sv.user_id AS vendor FROM lent_offers o LEFT JOIN show_vendors sv ON sv.id = o.show_vendor_id WHERE o.owner_id IN (?, ?) OR o.show_vendor_id IN (SELECT id FROM show_vendors WHERE user_id IN (?, ?))",
  ).all(userId, withId ?? userId, userId, withId ?? userId) as { id: number; owner: number; vendor: number | null }[];
  for (const o of rows) if (withId === undefined ? o.owner === userId || o.vendor === userId : o.vendor !== null && [userId, withId].includes(o.owner) && [userId, withId].includes(o.vendor)) db.prepare("DELETE FROM lent_offers WHERE id = ?").run(o.id);
}

/** An account is being deleted. The cards are where they are, so the record stays open and the other side can close it alone. Run it before cases and cards go. */
export function leavingLent(userId: number): void {
  for (const r of lentWhere("(l.owner_id = ? OR l.vendor_id = ?) AND l.state = 'in'", userId, userId)) {
    if (r.owner_id === userId) {
      notify(r.vendor_id, { kind: "lent", dedupeKey: `lent:${r.id}:left`, href: lentHref(r), text: `Whoever put ${r.title} in your case at ${r.show_name} has deleted their account. The card is still theirs, and it is no longer shown in your case.` });
      if (r.show_card_id !== null) {
        leavingCase([r.show_card_id]);
        getDb().prepare("DELETE FROM show_cards WHERE id = ?").run(r.show_card_id);
      }
    } else notify(r.owner_id, { kind: "lent", dedupeKey: `lent:${r.id}:left`, href: lentHref(r), text: `${r.title} was in ${caseWords(r)}, at ${r.show_name}, and that account has been deleted. When you have the card, say so on this page.` });
  }
}
/** Of these entries, the ones that are somebody else's cards. A vendor cannot take their table away from under them. */
export function assertNoneLent(showVendorId: number): void {
  const { n, here } = getDb().prepare("SELECT COUNT(*) AS n, COALESCE(SUM(status IN ('available','reserved')), 0) AS here FROM show_cards WHERE show_vendor_id = ? AND lent > 0").get(showVendorId) as { n: number; here: number };
  if (here) throw new ValidationError(`${here === 1 ? "A card in your case is" : `${here} cards in your case are`} not yours. Give ${here === 1 ? "it" : "them"} back first`);
  if (n) throw new ValidationError(`You sold ${n === 1 ? "a card" : `${n} cards`} for somebody else at this table, and that stays on record for them. So the table stays too`);
}

/** Closed records go two months after the show, as finished deals do. An open one stays until somebody says that the card is back. */
export function sweepLent(at: Clock = new Date()): void {
  const db = getDb(), now = at instanceof Date ? at.getTime() : Date.parse(at);
  closeSaid(at);
  db.prepare("DELETE FROM lent_offers WHERE until < ?").run(now);
  db.prepare("DELETE FROM lent_cards WHERE state <> 'in' AND show_id IN (SELECT id FROM shows WHERE ends_on < ?)").run(new Date(now - 60 * 86_400_000).toISOString().slice(0, 10));
}
