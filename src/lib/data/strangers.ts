// "Who can write to me first?" Nobody can tell a new account from the last one of the same person, so this does not try. Somebody can say that only
// people they deal with already write to them (users.first_from): '' anybody, 'known' those people, or the moment until which it is those people.
// - They are: whose hold they said yes to, whom they asked for a hold themselves, whom they agreed a trade or a loan with, whom they have
//   answered, and the organizer of a show they have a table at. The other way too: whoever has, or had, a table at a show they run themselves,
//   until it is over. Every page sends a vendor to the organizer for a stolen booth, a closed name or a wrong number, so that door stays open.
// - From everybody else come no free words: no message, no note on a hold or a trade, and a coming time that is a time (src/lib/strangers.ts).
//   A hold, a trade, a card to bring and the fixed question about the shape of a raw card still arrive.
// - What was written before stays. Whoever is new reads that the table takes no messages from new people, and not why, nor since when.
import { getDb } from "@/lib/db";
import { noNewWords, NO_NEW_ORGANIZER, type OtherWay } from "@/lib/strangers";
import { DEFAULT_TIMEZONE, showPhase, showToday, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { ValidationError } from "./errors";
import { dayAgo } from "./util";

export type FirstFrom = "" | "known" | "today";
/** Of users.first_from, as it counts now. */
export const readFirst = (stored: string, at: Clock = new Date()): FirstFrom => (stored === "known" ? "known" : stored && Date.parse(stored) > new Date(at).getTime() ? "today" : "");
const rowOf = (userId: number) => (getDb().prepare("SELECT first_from FROM users WHERE id = ?").get(userId) as { first_from: string } | undefined)?.first_from ?? "";
export const firstFrom = (userId: number, at: Clock = new Date()): FirstFrom => readFirst(rowOf(userId), at);

/** `me` has dealt with `other`, by something `me` did. */
function dealsWith(me: number, other: number): boolean {
  const db = getDb(), dealt = db.prepare(
    `SELECT 1 WHERE EXISTS (SELECT 1 FROM threads t JOIN messages m ON m.thread_id = t.id WHERE ((t.starter_id = @me AND t.vendor_id = @other) OR (t.starter_id = @other AND t.vendor_id = @me))
         AND m.sender_id = @me AND NOT EXISTS (SELECT 1 FROM trade_messages s WHERE s.message_id = m.id))
       OR EXISTS (SELECT 1 FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.requester_id = @other AND sv.user_id = @me AND r.status IN ('confirmed','completed'))
       OR EXISTS (SELECT 1 FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.requester_id = @me AND sv.user_id = @other AND r.status IN ('pending','confirmed','completed'))
       OR EXISTS (SELECT 1 FROM trades WHERE ((attendee_id = @me AND vendor_id = @other) OR (attendee_id = @other AND vendor_id = @me)) AND (status IN ('accepted','completed') OR (status = 'pending' AND proposer_id = @me)))
       OR EXISTS (SELECT 1 FROM show_vendors v JOIN shows s ON s.id = v.show_id WHERE v.user_id = @me AND s.organizer_id = @other)
       OR EXISTS (SELECT 1 FROM lent_cards WHERE (owner_id = @me AND vendor_id = @other) OR (owner_id = @other AND vendor_id = @me))`,
  ).get({ me, other }) !== undefined;
  // Over where the show is: on its last evening in Detroit it is already the next day in Greenwich.
  return dealt || (db.prepare("SELECT s.ends_on, s.timezone FROM shows s JOIN show_vendors v ON v.show_id = s.id WHERE s.organizer_id = ? AND v.user_id = ? AND s.ends_on >= ?")
    .all(me, other, dayAgo()) as { ends_on: string; timezone: string }[]).some((s) => s.ends_on >= showToday(s.timezone));
}
/** No free words from `userId` to `toId`. One row is read while the other one takes messages from anybody. */
export const isNewTo = (userId: number, toId: number): boolean => firstFrom(toId) !== "" && !dealsWith(toId, userId);

/** The tables at a show that take no first message from this person (0: without an account), in one look. */
export const quietFor = (userId: number, showId: number, at: Clock = new Date()): Set<number> =>
  new Set((getDb().prepare("SELECT u.id, u.first_from FROM show_vendors v JOIN users u ON u.id = v.user_id WHERE v.show_id = ? AND v.removed_at = '' AND u.first_from <> ''").all(showId) as { id: number; first_from: string }[])
    .filter((u) => readFirst(u.first_from, at) !== "" && !dealsWith(u.id, userId)).map((u) => u.id));

/** Refused, with the other way to go, and a page for it. */
export class NewPersonError extends ValidationError {
  constructor(message: string, readonly href = "", readonly link = "") { super(message); this.name = "NewPersonError"; }
}
/** What `userId` reads where they would write to this person, about a card, at a show, or null when they can. */
export function whyNoWords(userId: number, toId: number, about: { showId?: number | null; showCardId?: number | null }): NewPersonError | null {
  if (!isNewTo(userId, toId)) return null;
  const db = getDb(), card = about.showCardId
    ? (db.prepare("SELECT sc.status, sc.location, c.intent, iif(sc.at_table = '', sv.booth, sc.at_table) AS booth, sv.show_id, EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.requester_id = ? AND r.status = 'pending') AS asked FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id WHERE sc.id = ? AND sv.user_id = ?")
      .get(userId, about.showCardId, toId) as { status: string; location: string; intent: string; booth: string; show_id: number; asked: number } | undefined) : undefined;
  const show = db.prepare("SELECT * FROM shows WHERE id = ?").get(card?.show_id ?? about.showId ?? 0) as Show | undefined, base = show && `/shows/${show.slug}`;
  const reg = show && (db.prepare("SELECT id, booth FROM show_vendors WHERE show_id = ? AND user_id = ? AND removed_at = ''").get(show.id, toId) as { id: number; booth: string } | undefined);
  if (show && !reg && show.organizer_id === toId) return new NewPersonError(NO_NEW_ORGANIZER, base, "To the show");
  if (!show || !reg) return new NewPersonError("They take no messages from new people");
  return new NewPersonError(noNewWords(card?.booth ?? reg.booth, otherWay(show, card), showPhase(show) === "upcoming"), ...(card ? [`${base}/cards/${about.showCardId}`, "To the card"] : [`${base}/vendors/${reg.id}`, "To their cards"]));
}
/** Of a card, or of a whole table. */
export function otherWay(show: Show, card?: { status: string; location: string; intent: string; asked?: number | boolean }): OtherWay {
  if (showPhase(show) === "past" || show.called_off) return "gone";
  if (!card) return "any";
  if (card.status === "sold" || card.status === "traded" || card.intent === "pc" || card.asked) return "see";
  return card.location === "off_site" ? "bring" : "hold";
}

/** Only their own choice. "today": until midnight where the show is that they have a table at now or next. */
export function setFirstFrom(userId: number, to: FirstFrom, at: Clock = new Date()): void {
  if (to === "today" && firstFrom(userId, at) === "known") return;
  getDb().prepare("UPDATE users SET first_from = ? WHERE id = ?").run(to === "today" ? midnight(userId, at) : to, userId);
}
function midnight(userId: number, at: Clock): string {
  const shows = getDb().prepare("SELECT s.* FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.removed_at = '' ORDER BY s.starts_on").all(userId) as Show[];
  const timezone = shows.find((s) => showPhase(s, at) !== "past")?.timezone || DEFAULT_TIMEZONE;
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at)).split(":").map(Number);
  return new Date(new Date(at).getTime() + (24 * 60 - h * 60 - m) * 60_000).toISOString();
}
/** They blocked somebody within the last half hour, and have a table or run a show. "on": they rest already. null also when only known people may write. */
export function mayRestToday(userId: number, at: Clock = new Date()): "ask" | "on" | null {
  const since = new Date(new Date(at).getTime() - 30 * 60_000).toISOString();
  return getDb().prepare("SELECT 1 FROM blocks WHERE blocker_id = ? AND at > ?").get(userId, since) === undefined || !canBeWrittenTo(userId) ? null : ({ "": "ask", today: "on", known: null } as const)[firstFrom(userId, at)];
}
/** Strangers find a way to write to them: they have a table, or run a show. */
export const canBeWrittenTo = (userId: number): boolean =>
  getDb().prepare("SELECT 1 WHERE EXISTS (SELECT 1 FROM show_vendors WHERE user_id = @me) OR EXISTS (SELECT 1 FROM shows WHERE organizer_id = @me)").get({ me: userId }) !== undefined;
