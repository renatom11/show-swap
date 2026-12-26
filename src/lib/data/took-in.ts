// "What did you get?": the card that came in for one that was traded away at the table. One line, typed or skipped. It is an ordinary card
// from then on, in My cards and in the case it came to. What is kept besides is only which card went for it, so that the end of the day can
// say "Clemente out, Koufax in" and taking the trade back can ask what to do with the new card. Nothing here is about money.
import { getDb } from "@/lib/db";
import type { Clock } from "@/lib/format";
import type { Card, ShowCard, ShowCardStatus } from "@/lib/types";
import { addCardsToCase, getCaseEntry, setStatus } from "./case";
import { createCard, deleteCard } from "./cards";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { dealCards, type DealCard } from "./handover";
import { cardOf } from "./quick";
import { assertActive } from "./standing";
import { tx } from "./util";

export interface Came { card_id: number; name: string }

/** Of these cards of theirs, the ones that were traded and what came for them. By the card that went. */
export function cameFor(userId: number, cardIds: readonly number[]): Map<number, Came> {
  if (!cardIds.length) return new Map();
  const rows = getDb().prepare("SELECT t.card_id AS went, c.id AS card_id, c.name AS name FROM json_each(?) j CROSS JOIN took_in t ON t.card_id = j.value JOIN cards c ON c.id = t.came_id WHERE c.owner_id = ?")
    .all(JSON.stringify(cardIds), userId) as (Came & { went: number })[];
  return new Map(rows.map((r) => [r.went, { card_id: r.card_id, name: r.name }]));
}

/**
 * What came for each of these cards of theirs, in words, for the end of the day: the card typed above, or what was agreed in a trade through the
 * site that is done, between two or three. By the card that went. "Maddux", "Maddux and Glavine", "Maddux (one trade, with Aaron)" when others went too.
 */
export function tradedFor(userId: number, cardIds: readonly number[]): Map<number, string> {
  const out = new Map<number, string>();
  if (!cardIds.length) return out;
  const db = getDb(), ids = JSON.stringify(cardIds), names = "SELECT json_group_array(name) FROM (SELECT o.name AS name FROM trade_cards o WHERE o.trade_id = t.id AND";
  const trades = db.prepare(
    `SELECT mine.card_id AS went, (${names} o.side <> mine.side ORDER BY o.id)) AS got, (${names} o.side = mine.side AND o.id <> mine.id ORDER BY o.id)) AS along
     FROM json_each(?) j CROSS JOIN trade_cards mine ON mine.card_id = j.value JOIN trades t ON t.id = mine.trade_id AND t.status = 'completed'
     WHERE CASE mine.side WHEN 'vendor' THEN t.vendor_id ELSE t.attendee_id END = ? ORDER BY t.updated_at, t.id`,
  ).all(ids, userId) as { went: number; got: string; along: string }[];
  for (const t of trades) {
    const got = JSON.parse(t.got) as string[], along = JSON.parse(t.along) as string[];
    if (got.length) out.set(t.went, `${allOf(got)}${along.length ? ` (one trade, with ${allOf(along)})` : ""}`);
  }
  const loops = db.prepare(
    `SELECT g.card_id AS went, o.title AS got FROM json_each(?) j CROSS JOIN loop_legs g ON g.card_id = j.value JOIN loops l ON l.id = g.loop_id JOIN loop_legs o ON o.loop_id = l.id AND o.receiver_id = g.giver_id
     WHERE g.giver_id = ? AND (l.status = 'done' OR l.status = 'agreed' AND g.says = 'yes') ORDER BY l.updated_at, l.id`,
  ).all(ids, userId) as { went: number; got: string }[];
  for (const l of loops) out.set(l.went, l.got);
  for (const [went, c] of cameFor(userId, cardIds)) out.set(went, c.name);
  return out;
}
const allOf = (names: readonly string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** What came in through a trade at this show and is not in My cards yet, until they add it or say that they do not want to (claimDeal, leaveDeal). */
export function cameToAdd(userId: number, showId: number, at?: Clock): DealCard[] {
  const here = (table: "trades" | "loops", id: number) => getDb().prepare(`SELECT 1 FROM ${table} WHERE id = ? AND show_id = ?`).get(id, showId) !== undefined;
  return dealCards(userId, at).filter((d) => d.card_id === null && !d.added && d.kind !== "reservation" && here(d.kind === "trade" ? "trades" : "loops", d.ref));
}

/** A card from one typed line, for somebody in the middle of something else. In My cards, and nowhere else. */
export function addFromLine(userId: number, showId: number, line: string, intent?: Card["intent"]): Card {
  assertActive(userId);
  return createCard(userId, { ...cardOf(showId, { key: "", text: line }, undefined, userId), ...(intent && { intent }) });
}

/** Vendor only: what they got for this card. Said twice, the first one stands. */
export function takeIn(userId: number, showCardId: number, line: string): Came {
  assertActive(userId);
  const e = getCaseEntry(showCardId);
  if (!e) throw new NotFoundError("That card is not in your case any more");
  if (e.vendor_id !== userId || e.lent) throw new NotAllowedError("That card is not yours");
  if (e.status !== "traded") throw new ValidationError("That card is not marked traded");
  const had = cameFor(userId, [e.id]).get(e.id);
  if (had) return had;
  if (!line.trim()) throw new ValidationError("Say which card you got, or tap Skip");
  return tx(() => {
    const card = addFromLine(userId, e.show_id, line);
    addCardsToCase(userId, e.show_id, [card.id], e.location === "off_site" ? "on_floor" : e.location);
    getDb().prepare("INSERT OR REPLACE INTO took_in (card_id, came_id) VALUES (?, ?)").run(e.id, card.id);
    return { card_id: card.id, name: card.name };
  });
}

/** Vendor only: the trade did not happen. `out`: the card that came for it goes too, unless it was sold or put on hold since. */
export function tradeBack(userId: number, showCardId: number, status: Extract<ShowCardStatus, "available" | "reserved">, out: boolean): ShowCard {
  assertActive(userId);
  return tx(() => {
    const e = getCaseEntry(showCardId), came = e && e.vendor_id === userId && e.status === "traded" ? cameFor(userId, [e.id]).get(e.id) : undefined;
    const back = setStatus(userId, showCardId, status, undefined, false, undefined, false, false, true);
    if (out && came && !getDb().prepare("SELECT 1 FROM show_cards WHERE card_id = ? AND status <> 'available' LIMIT 1").get(came.card_id)) deleteCard(userId, came.card_id);
    return back;
  });
}
