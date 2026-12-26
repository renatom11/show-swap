// "Two behind the table": somebody the vendor trusts (a partner, a brother, a friend) stands at the table while the vendor walks the hall.
// The vendor shows a code, the helper scans it with their own account and says yes. Until the show ends, or either of them stops, the
// helper's phone is a second pair of hands for that one table.
//
// WHO MAY WHAT is one list, helperMay() in src/lib/helping/words.ts, and nothing else in the site knows of helpers. A helper stays who they
// are: no session and no getCurrentUser ever says that they are the vendor. What they do comes in through helpAct() below, which names the
// table each time; actingAt() looks that up, checks it against the list and everything that ends it, and only then gives out whose table it
// is. The ordinary functions do the rest for the vendor, so a sale is the vendor's record like any other, and table_helped says who tapped.
// src/app/helping.test.ts goes through every action and address of the site with a helper: a new one fails there until somebody decides.
//
// ONE SET OF WORDS for a code that does not work, and one for help that has ended, whatever the reason (a block looks like a change of mind).
import { assertStill } from "./copies";
import { randomBytes } from "node:crypto";
import { tablesOf } from "@/lib/booths";
import { layOut } from "@/lib/boxes/layout";
import { shortNumber } from "@/lib/boxes/number";
import { placeWords } from "@/lib/boxes/plan";
import { getDb, keptHere, keptWork } from "@/lib/db";
import { cardTitle, showPhase, showToday, type Clock } from "@/lib/format";
import { ASKS, ASK_FOR_MS, EMPTY_FOR, helperMay, isAsk, type HelpAct, type HelpAsk, type HelpDid, type HelpReply, type HelpTap } from "@/lib/helping/words";
import type { TableLine } from "@/lib/line/words";
import { aboutFees, notOrganizer, notWho } from "@/lib/look-alike";
import type { CaseEntry, Show, ShowCardStatus } from "@/lib/types";
import type { AsideNote } from "@/lib/aside-words";
import { calledBy } from "./along";
import { asideNews, asidesIn, assertAside, backTimes, endWord, letAsideGo, putAsideFor } from "./aside";
import { asidesDue, myAway, tapAway } from "./away";
import { myBoxes } from "./boxes";
import { getCase, getCaseEntry, setLocation, setStatus } from "./case";
import { holdsIn } from "./case-desk";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { isHandedOver, isSoldCopy } from "./handed";
import { handoverDesk, offerCards, type HandoverDesk } from "./handover";
import { callNumber, giveNumber, numberCame, tableLine, takeBackNumber } from "./line";
import { lotTag, lotTags } from "./lot-guard";
import { caseValues } from "./market";
import { stir } from "./news";
import { notify } from "./notifications";
import { groupOf } from "./playset";
import { completeReservation, confirmReservation, declineReservation, getReservation, stockFor, type ReservationView } from "./reservations";
import { shopMarksOf } from "./shop-marks";
import { getShow } from "./shows";
import { OPEN_QUESTION } from "./messages";
import { anyApart, assertActive, closedTo } from "./standing";
import { nowIso, tx } from "./util";
import type { OfferAnswer } from "@/lib/offered/match";
import { offeredCard, type OfferAsk } from "./offered";
import { getRegistration } from "./vendors";
import { isAwayChoice, isNotToday } from "@/lib/away";
import { clockText } from "@/lib/clock";
import { minuteAt } from "./walk";

export const MAX_HELPERS = 2;
export const HELP_CODE_MIN = 15;
export const HELP_CODE_OFF = "This code does not work any more. Ask for a new one at the table";
export const HELP_OVER = "You are not helping at this table any more";
/** Questions of one table that can wait at a time. */
export const MAX_ASKS = 5;
/** Of their own taps on a helper's screen. */
const MAX_DONE = 6;
const MIN = 60_000, HOUR = 60 * MIN;
/** Nobody waits longer than this for an answer. Then the question is gone on both phones. */
const ASK_OPEN_MS = 30 * MIN;
/** A tap can have waited this long for a signal. */
const LATE_MS = 12 * HOUR;
const CODE = /^[A-Za-z0-9_-]{16}$/;

/** helper_id NULL: a code is showing. last_day '': stopped; the row stays, for the names in the vendor's list. */
interface HelperRow { id: number; show_vendor_id: number; helper_id: number | null; code: string; code_until: string; last_day: string; since: string }
interface DidRow { id: number; show_vendor_id: number; by_id: number; show_card_id: number | null; title: string; did: HelpDid; ask: "" | HelpAsk; reply: "" | HelpReply; at: string; saved_at: string; replied_at: string }
interface Reg { id: number; user_id: number; show_id: number; booth: string; removed_at: string }

const all = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).all(...params) as T[];
const one = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const run = (sql: string, ...params: (string | number | null)[]) => getDb().prepare(sql).run(...params);
const msOf = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const isGone = (s: ShowCardStatus) => s === "sold" || s === "traded";
/** "Lugia #9 PSA 9": enough to tell two of them apart. */
const shortTitle = (c: Pick<CaseEntry, "name" | "card_number" | "grader" | "grade">) => [c.name, shortNumber(c.card_number).replace(/^(?=\d)/, "#"), c.grader, c.grade].filter(Boolean).join(" ");
/** Which of several like it: the grade of a slab is in its title. */
const whichOne = (c: Pick<CaseEntry, "condition" | "grader" | "grade">, sku = "") => [!c.grader && !c.grade && c.condition, sku].filter(Boolean).join(", ");
const helpersOf = (reg: number) => all<HelperRow>("SELECT * FROM table_helpers WHERE show_vendor_id = ? ORDER BY id", reg);
/** A show that has moved to other days since takes nobody along. */
const counts = (h: HelperRow, show: Show, at: Clock) => h.helper_id !== null && h.last_day !== "" && showPhase(show, at) === "live" && showToday(show.timezone, at) <= h.last_day;

// ---------------------------------------------------------------- the one door

interface Acting { help: HelperRow; helper: number; reg: Reg; show: Show; /** Whose table it is, and whose everything stays. */ owner: number; /** What the vendor is called. */ vendor: string }
/** Whose table this is, for this act, or a refusal. Not exported on purpose: whatever a helper can do is in this file. */
function actingAt(helperId: number, helpId: number, act: HelpAct, at: Clock): Acting {
  if (!helperMay(act)) throw new NotAllowedError("Only the vendor can do that");
  const help = one<HelperRow>("SELECT * FROM table_helpers WHERE id = ? AND helper_id = ?", helpId, helperId);
  const reg = help && one<Reg>("SELECT id, user_id, show_id, booth, removed_at FROM show_vendors WHERE id = ?", help.show_vendor_id), show = reg && getShow(reg.show_id);
  if (!help || !reg || !show || reg.removed_at || !counts(help, show, at) || anyApart([helperId, reg.user_id])) throw new NotAllowedError(HELP_OVER);
  return { help, helper: helperId, reg, show, owner: reg.user_id, vendor: calledBy(reg.user_id) };
}
/** Why the vendor keeps a card to themselves, or "". */
function keptBack(t: Pick<Acting, "vendor">, e: Pick<CaseEntry, "intent" | "location">, lot: boolean): string {
  return e.intent === "pc" ? `${t.vendor} shows this one, but it is not for sale` : e.location === "off_site" ? "This one is not at the show" : lot ? `This one goes together with others. ${t.vendor} answers for them` : "";
}
function cardAt(t: Acting, showCardId: number): CaseEntry {
  const e = getCaseEntry(showCardId);
  if (!e || e.show_vendor_id !== t.reg.id) throw new NotFoundError("That card is not in the case any more");
  const why = keptBack(t, e, lotTag(showCardId) !== null);
  if (why) throw new NotAllowedError(why);
  return e;
}
function write(t: Acting, did: HelpDid, e: { show_card_id: number; title: string } | null, tapped: string, ask: "" | HelpAsk = ""): number {
  // saved_at last of all: what this tap changed is never newer than it (untouched()).
  return Number(run("INSERT INTO table_helped (show_vendor_id, by_id, show_card_id, title, did, ask, at, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    t.reg.id, t.helper, e?.show_card_id ?? null, e?.title ?? "", did, ask, tapped, nowIso()).lastInsertRowid);
}
const changedAt = (showCardId: number) => one<{ at: string }>("SELECT updated_at AS at FROM show_cards WHERE id = ?", showCardId)?.at ?? "";
const lastOn = (reg: number, showCardId: number) => one<DidRow>("SELECT * FROM table_helped WHERE show_card_id = ? AND show_vendor_id = ? AND did NOT IN ('ask','yes','no') ORDER BY id DESC LIMIT 1", showCardId, reg);
/** This helper marked it, and nobody has touched the card since. */
function theirs(r: DidRow | undefined, helper: number, status: ShowCardStatus, changed: string): boolean {
  return r !== undefined && r.by_id === helper && r.did === status && changed <= r.saved_at;
}

// ---------------------------------------------------------------- what a helper does

/** One tap from a helper's phone. The same tap again changes nothing, so a phone without signal can send it until it gets through. */
export function helpAct(helperId: number, tap: HelpTap & { /** How long ago it was tapped. */ ageMs: number }, at: Clock = new Date()): number | void {
  assertActive(helperId);
  const age = Math.min(Math.max(0, tap.ageMs || 0), LATE_MS), tapped = new Date(msOf(at) - age).toISOString();
  const t = actingAt(helperId, tap.help, tap.act, at);
  // Told after everything is written.
  const after = tx((): (() => void) | number | void => {
    switch (tap.act) {
      case "hold": return answerHold(t, tap, tapped);
      case "sold": case "traded": return sell(t, tap.act, tap, tapped);
      // "close red cap": when they are back, and for whom. Nothing of it goes into what the helper did.
      case "aside": { cardAt(t, tap.ref); const [back, ...word] = tap.say.split(" "); return putAsideFor(t.owner, tap.ref, { back, word: word.join(" ") }, t.helper, tap.tap, at); }
      case "free": cardAt(t, tap.ref); if (!Number(tap.say)) throw new ValidationError("Choose which one"); return letAsideGo(t.owner, tap.ref, Number(tap.say));
      case "back": return undo(t, tap.ref, tapped);
      case "floor": case "behind": return move(t, tap.act, tap.ref, tapped);
      case "away": case "here": return table(t, tap, age, tapped, at);
      case "ask": return ask(t, tap, age, tapped, at);
      case "line": return tap.say === "foot" ? giveNumber(t.owner, t.show.id, `h:${tap.tap.slice(0, 40)}`, at) : tap.say === "unfoot" ? takeBackNumber(t.owner, t.show.id, tap.ref, at) : tap.say === "came" ? numberCame(t.owner, t.show.id, tap.ref, at, age) : callNumber(t.owner, t.show.id, { n: tap.ref, tap: `h:${tap.tap.slice(0, 40)}`, ageMs: age }, at, true);
      // Pages, not taps.
      case "look": case "offer": case "give": throw new ValidationError("Choose what happened");
      default: { const never: never = tap.act; throw new NotAllowedError(`Only the vendor can do that ${never}`); }
    }
  });
  if (typeof after === "number") return after;
  after?.();
}

function answerHold(t: Acting, { ref, say }: HelpTap, tapped: string): void {
  // "yes 2": two of the four they asked for (stockFor).
  const [said, many] = say.split(" ");
  if (said !== "yes" && said !== "no") throw new ValidationError("Choose yes or no");
  const r = getReservation(ref);
  if (!r || r.show_vendor_id !== t.reg.id) throw new NotFoundError("That hold is not there any more");
  if (r.requester_id === t.helper) throw new NotAllowedError(`This is your own hold. ${t.vendor} answers it`);
  const e = getCaseEntry(r.show_card_id);
  if (!e || anyApart([t.helper, r.requester_id]) || keptBack(t, e, lotTag(r.show_card_id) !== null)) throw new NotAllowedError(`${t.vendor} answers this one`);
  if (r.status === (said === "yes" ? "confirmed" : "declined")) return;
  if (r.status === "cancelled") throw new ValidationError(`${r.requester_name} does not want ${r.name} held any more`);
  if (r.status !== "pending") throw new ValidationError(`${r.requester_name} has had an answer already: ${r.status === "declined" ? "no" : "yes"}`);
  // Promised at another show of theirs: whose hold that is, is not for the helper.
  if (said === "yes" && e.away) throw new NotAllowedError(`${t.vendor} has put ${e.name} aside. Ask first`);
  if (said === "yes") confirmReservation(t.owner, r.id, false, Number(many) || undefined);
  else declineReservation(t.owner, r.id);
  // For the two of them, who may have a dozen lines of this card: which one it is.
  const mark = shopMarksOf(t.owner, [r.card_id]).get(r.card_id), which = [!r.grader && r.condition, mark?.sku, r.at_table && `table ${r.at_table}`, mark?.place].filter(Boolean).join(", ");
  const kept = said === "yes" ? getReservation(r.id)!.copies : 1;
  write(t, said, { show_card_id: r.show_card_id, title: `${kept > 1 ? `${kept} ` : ""}${shortTitle(r)}${which && ` (${which})`}` }, tapped);
}

function sell(t: Acting, act: "sold" | "traded", { ref, sure, say, tap }: HelpTap, tapped: string): (() => void) | void {
  // Several copies: how many their phone showed, and "held" when it is the one that was put aside (./copies.ts). "held 4": they took four. "other": not to whoever had it on hold.
  const [seen, whose, took] = say.split(" "), other = say.endsWith("other"), saw = Number(seen) || 0;
  const e = cardAt(t, ref), title = shortTitle(e), several = e.quantity > 1 && !e.lent, changed = changedAt(ref), last = lastOn(t.reg.id, ref);
  if ((saw || several) && one("SELECT 1 FROM table_helped WHERE show_vendor_id = ? AND by_id = ? AND tap = ?", t.reg.id, t.helper, tap)) return;
  if (saw) assertStill(e.id, saw, ref);
  if (several) return sellOne(t, act, { ref, tap, title, e, holder: whose === "held", took: Number(took) || undefined, aside: Number(/^aside(\d+)$/.exec(whose ?? "")?.[1]) || 0 }, tapped);
  if (e.status === act) return;
  if (isGone(e.status)) throw new ValidationError(`${e.name} is marked ${e.status} already`);
  // It waited for a signal, and meanwhile somebody else did something with this card. One's own taps before it do not count.
  if (changed > tapped && !(last?.by_id === t.helper && changed <= last.saved_at)) throw new ValidationError(`${e.name} was changed on another phone after you tapped “${act === "sold" ? "Sold" : "Traded"}”. Look at it again, and tap once more if it is gone`);
  if (promised(ref)) throw new NotAllowedError(`${t.vendor} has promised ${e.name} in a trade. Ask first`);
  const open = all<{ id: number; requester_id: number; status: string; name: string }>("SELECT r.id, r.requester_id, r.status, u.name FROM reservations r JOIN users u ON u.id = r.requester_id WHERE r.show_card_id = ? AND r.status IN ('pending','confirmed') ORDER BY r.id", ref);
  const held = open.filter((r) => r.status === "confirmed");
  if (e.status === "reserved" && held.length !== 1 && !asidesIn(t.reg.id, t.show, t.helper).has(ref)) throw new NotAllowedError(`${t.vendor} has put ${e.name} aside. Ask first`);
  if (open.length && !sure) throw new ValidationError(held.length ? `${e.name} is on hold for ${held[0].name}. Tap it again and say who took it` : `Somebody has asked to hold ${e.name}. Tap it again and say if it is gone`);
  // Somebody who sells is there. A break the vendor began is about the vendor, and goes on.
  const elsewhere = one("SELECT 1 FROM booth_breaks WHERE show_vendor_id = ? AND ended_at IS NULL AND last_tap LIKE 'h:%'", t.reg.id) === undefined;
  if (held.length && !other) completeReservation(t.owner, held[0].id, act, elsewhere);
  else setStatus(t.owner, ref, act, tapped, elsewhere, undefined, false, other);
  markedBy(t, ref);
  write(t, act, { show_card_id: ref, title }, tapped);
  // Whoever had it on hold can have the card in their collection, as when the vendor taps it.
  if (held.length && !other) return () => offerCards(held[0].requester_id, "reservation", held[0].id);
}
/** For the vendor's list of the day (./sold-list.ts). */
const markedBy = (t: Acting, showCardId: number) => run("UPDATE show_cards SET gone_by = ? WHERE id = ?", t.helper, showCardId);
/** One of several copies, or as many as somebody with a hold takes. The helper sells one that is free, or says that its holder has come. */
function sellOne(t: Acting, act: "sold" | "traded", { ref, tap, title, e, holder, took, aside }: { ref: number; tap: string; title: string; e: CaseEntry; holder: boolean; took?: number; /** The one that was put aside with this word (./aside.ts). */ aside: number }, tapped: string): (() => void) | void {
  if (isGone(e.status)) throw new ValidationError(`${e.name} is marked ${e.status} already`);
  const held = all<{ id: number; requester_id: number; copies: number }>("SELECT id, requester_id, copies FROM reservations WHERE show_card_id = ? AND status = 'confirmed' ORDER BY id", ref);
  if (aside) assertAside(ref, aside);
  else if (holder ? held.length !== 1 || promised(ref) : e.status === "reserved" || held.reduce((n, r) => n + r.copies, 0) >= e.quantity) throw new NotAllowedError(`${t.vendor} has put ${e.name} aside. Ask first`);
  const elsewhere = one("SELECT 1 FROM booth_breaks WHERE show_vendor_id = ? AND ended_at IS NULL AND last_tap LIKE 'h:%'", t.reg.id) === undefined;
  if (aside) endWord(ref, aside);
  const went = holder ? completeReservation(t.owner, held[0].id, act, elsewhere, took).show_card_id : setStatus(t.owner, ref, act, tapped, elsewhere, undefined, aside > 0, !aside && held.length > 0).id;
  const others = groupOf(went)?.others ?? [];
  for (const id of [went, ...others]) markedBy(t, id);
  run("UPDATE table_helped SET tap = ? WHERE id = ?", tap, write(t, act, { show_card_id: went, title: others.length ? `${others.length + 1} ${title}` : title }, tapped));
  if (holder) return () => offerCards(held[0].requester_id, "reservation", held[0].id);
}
const promised = (showCardId: number) => one("SELECT 1 FROM trade_cards tc JOIN trades d ON d.id = tc.trade_id WHERE tc.show_card_id = ? AND d.status = 'accepted' LIMIT 1", showCardId) !== undefined
  || one("SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.show_card_id = ? AND l.status = 'agreed' LIMIT 1", showCardId) !== undefined;

function undo(t: Acting, ref: number, tapped: string): void {
  const e = cardAt(t, ref);
  // Taken back before it had been sent, or tapped twice.
  if (!isGone(e.status)) return;
  if (isHandedOver(e.id)) throw new NotAllowedError(`The buyer has added ${e.name} to their cards already. Only ${t.vendor} can take that back`);
  if (!theirs(lastOn(t.reg.id, ref), t.helper, e.status, changedAt(ref))) throw new NotAllowedError(`${e.name} was marked on another phone. Only ${t.vendor} can put it back on sale`);
  write(t, "back", { show_card_id: setStatus(t.owner, ref, "available", undefined, undefined, undefined, false, false, true).id, title: shortTitle(e) }, tapped);
}

function move(t: Acting, act: "floor" | "behind", ref: number, tapped: string): void {
  const e = cardAt(t, ref), to = act === "floor" ? "on_floor" : "behind_case";
  if (e.location === to) return;
  if (isGone(e.status)) throw new ValidationError(`${e.name} is marked ${e.status} already`);
  setLocation(t.owner, ref, to);
  write(t, act, { show_card_id: ref, title: shortTitle(e) }, tapped);
}

function table(t: Acting, tap: HelpTap, ageMs: number, tapped: string, at: Clock): void {
  const now = myAway(t.owner, t.show.id, at), name = `h:${tap.tap.slice(0, 40)}`;
  if (tap.act === "here") {
    if (!now || now.state === "here") return;
    tapAway(t.owner, t.show.id, { op: "back", tap: name, ageMs }, at);
    if (myAway(t.owner, t.show.id, at)?.state === "here") write(t, "here", null, tapped);
    return;
  }
  const minutes = Number(tap.say);
  if (!isAwayChoice(minutes) || minutes > EMPTY_FOR[2]) throw new ValidationError("Choose for how long the table is empty");
  if (one("SELECT 1 FROM booth_breaks WHERE show_vendor_id = ? AND last_tap = ?", t.reg.id, name)) return;
  if (now && now.state !== "here") throw new ValidationError(`People read already that the table is empty, until ${isNotToday(now) ? "tomorrow" : `about ${now.about}`}`);
  // The doors are closed or about to, or it was empty a lot today.
  if (!now?.forecast?.options.some((o) => o.minutes >= minutes)) throw new ValidationError(`The table can’t be marked empty for ${minutes} minutes now`);
  tapAway(t.owner, t.show.id, { op: "away", minutes, tap: name, ageMs }, at);
  if (myAway(t.owner, t.show.id, at)?.state === "away") write(t, "away", null, tapped);
}

const openAsks = (reg: number, at: Clock) => all<DidRow>("SELECT * FROM table_helped WHERE show_vendor_id = ? AND did = 'ask' AND reply = '' AND at > ? ORDER BY id", reg, new Date(msOf(at) - ASK_OPEN_MS).toISOString());
function ask(t: Acting, tap: HelpTap, age: number, tapped: string, at: Clock): (() => void) | void {
  // "never mind": the customer has gone.
  if (tap.say === "off") { if (tap.ref) unask(t.reg.id, t.helper, tap.ref); return; }
  if (!isAsk(tap.say)) throw new ValidationError("Choose one of the questions");
  if (age > ASK_FOR_MS) throw new ValidationError("There was no signal for ten minutes, so your question was not sent. Still there? Ask again");
  const say = tap.say, e = getCaseEntry(tap.ref);
  if (!e || e.show_vendor_id !== t.reg.id) throw new NotFoundError("That card is not in the case any more");
  if (isGone(e.status)) throw new ValidationError(`${e.name} is marked ${e.status} already`);
  const open = openAsks(t.reg.id, at);
  if (open.some((r) => r.show_card_id === tap.ref && r.ask === say)) return;
  if (open.length >= MAX_ASKS) throw new ValidationError(`${MAX_ASKS} questions are waiting for ${t.vendor} already`);
  const id = write(t, "ask", { show_card_id: tap.ref, title: shortTitle(e) }, tapped, say);
  return () => notify(t.owner, {
    kind: "helper", href: `/shows/${t.show.slug}/help?mine=1#q${id}`, dedupeKey: `help:${id}`,
    text: `${calledBy(t.helper)} asks from your table, about ${cardTitle(e)}: ${ASKS[say].ask}`,
  });
}

/** The code that hands a card over, for a card this helper marked, and nothing else about it. */
export function helpGive(helperId: number, showId: number, showCardId: number, at: Clock = new Date()): HandoverDesk {
  assertActive(helperId);
  const t = actingAt(helperId, helpRow(helperId, showId, at)?.id ?? 0, "give", at), e = cardAt(t, showCardId), last = lastOn(t.reg.id, showCardId);
  // Several copies: the rest is on sale again once the buyer has theirs, so then the last word on the card is not the helper's.
  if (last?.by_id !== t.helper || (last.did !== "sold" && last.did !== "traded")) throw new NotAllowedError(`You can hand over what you marked sold yourself. For this one, ask ${t.vendor}`);
  if (isGone(e.status) && e.status !== last.did) throw new NotAllowedError(`${e.name} was changed on another phone. Ask ${t.vendor}`);
  const s = handoverDesk(t.owner, showCardId, at);
  // Not who had it on hold, and nothing to take it back with.
  return s.state === "code" ? { ...s, handover_id: 0, known: null } : s.state === "done" ? { ...s, handover_id: 0, can_take_back: false } : { ...s, handover_id: 0 };
}

// ---------------------------------------------------------------- what a helper sees

export interface HelpCard extends Pick<CaseEntry, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url" | "status"> {
  /** Its place in the case. */
  id: number; quantity: number; behind: boolean;
  /** "White box: row 2, about a third in". "" when the vendor has not said. */
  where: string;
  /** The vendor's own number for it, for whoever reads it off the card. */
  sku?: string;
  /** Which of several tables it is on. "" when the vendor has not said. */
  table?: string;
  /** What the vendor's file says it lies in, "Binder 1". */
  place?: string;
  /** Why it is the vendor's to decide. "" for everything else. */
  only: string;
  /** On hold for them; "somebody" for a person the helper is apart from. */
  held: string;
  /** Requests that wait. */
  asked: number;
  /** One of several copies that went: the line it came from is in the list too (./copies.ts). */
  copy?: true;
  /** Several copies, and more than one of them on hold: how many. */
  holds?: number;
  /** Several copies, and more of them on hold than there are people with a hold: how many. */
  kept?: number;
  /** Several copies: how many are put aside. One without a word only the vendor sells. */
  aside?: number;
  /** For whom it is aside. */
  aside_for?: AsideNote[];
}
export interface HelpHold { id: number; card: number; title: string; name: string; /** Their own table here: ReservationView.requester_booth. */ booth: string | null; /** Not the organizer, though the name could be read so (notWho). */ not?: string; note: string; eta: string; /** More than one, or fewer than they ask for: how many (stockFor). */ many?: { asks: number; list: number; offer: number; free: number } }
export interface HelpAsked { id: number; card: number; title: string; ask: HelpAsk; reply: "" | HelpReply; time: string }
export interface HelpLine { id: number; card: number; title: string; /** Its condition and SKU. */ about: string; did: HelpDid; time: string; /** It can be taken back, and handed over. */ mine: boolean; /** The buyer has it. */ given: boolean }
export interface HelpDesk {
  id: number; vendor: string; booth: string; cards: HelpCard[]; holds: HelpHold[];
  /** Requests only the vendor can answer. */
  others: number;
  /** Cards a customer has written about and the vendor has not answered. Not who, and not what: a visitor's messages are read by the vendor alone. */
  questions: number[];
  asked: HelpAsked[]; /** Cards they marked sold or traded themselves. */ sales: number[]; done: HelpLine[];
  /** The table is marked as empty, until about then. */
  empty: string; minutes: number[];
  /** Who comes back for a card that is put aside: in the next hour, and by the minutes above. */
  due: { soon: string[]; by: Record<number, string> };
  /** When somebody can be back for a card that is put aside. */
  backs: string[];
}
const timeOf = (show: Show, at: string) => clockText(minuteAt(show, at));
const today = (show: Show, rows: DidRow[], at: Clock) => { const day = showToday(show.timezone, at); return rows.filter((r) => showToday(show.timezone, r.at) === day); };
const latest = (reg: number) => all<DidRow>("SELECT * FROM table_helped WHERE show_vendor_id = ? ORDER BY id DESC LIMIT 40", reg);
/** For the vendor: the same, and every sale and answer before them. Cards moved about must not push those off the list. */
const record = (reg: number) => {
  const rows = latest(reg);
  return rows.length < 40 ? rows : [...rows, ...all<DidRow>("SELECT * FROM table_helped WHERE show_vendor_id = ? AND id < ? AND did IN ('sold','traded','back','yes','no') ORDER BY id DESC LIMIT 200", reg, rows[39].id)];
};
/** Questions that nobody has answered go, and what they rang the bell for. */
function unask(reg: number, by: number, id = 0): void {
  for (const r of all<{ id: number; owner: number }>("DELETE FROM table_helped WHERE show_vendor_id = ? AND by_id = ? AND did = 'ask' AND reply = '' AND (? = 0 OR id = ?) RETURNING id, (SELECT user_id FROM show_vendors WHERE id = show_vendor_id) AS owner", reg, by, id, id))
    run("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ? AND read_at IS NULL", r.owner, `help:${r.id}`);
}
/** Where somebody helps at a show now. Null for everybody else, after one look into an index. */
function helpRow(helperId: number, showId: number, at: Clock): HelperRow | null {
  const show = getShow(showId);
  if (!show || showPhase(show, at) !== "live") return null;
  return all<HelperRow & { show_id: number }>("SELECT h.*, sv.show_id AS show_id FROM table_helpers h JOIN show_vendors sv ON sv.id = h.show_vendor_id WHERE h.helper_id = ?", helperId).find((h) => h.show_id === showId && counts(h, show, at)) ?? null;
}
function lookAt(helperId: number, showId: number, at: Clock): Acting | null {
  const h = helpRow(helperId, showId, at);
  try { return h && actingAt(helperId, h.id, "look", at); } catch { return null; }
}
/** Somebody wants to sell a card, and the vendor is away: what a visitor could find out too, and how many people look for it. No values. */
export function helpOffer(helperId: number, showId: number, ask: OfferAsk, at: Clock = new Date()): OfferAnswer {
  assertActive(helperId);
  const h = helpRow(helperId, showId, at);
  if (!h) throw new NotAllowedError(HELP_OVER);
  const t = actingAt(helperId, h.id, "offer", at);
  return offeredCard(t.owner, t.show, ask, true, at);
}
const copiesIn = (holds: readonly { copies: number }[]) => holds.reduce((n, r) => n + r.copies, 0);
const manyFor = (r: Pick<ReservationView, "id" | "show_card_id" | "asks">) => { const s = r.asks > 1 ? stockFor(r) : null; return s && !s.one ? { many: { asks: r.asks, list: s.list, offer: s.offer, free: s.free } } : {}; };
export function helpDesk(helperId: number, showId: number, at: Clock = new Date()): HelpDesk | null {
  const t = lookAt(helperId, showId, at);
  if (!t) return null;
  const inCase = getCase(t.reg.id), lots = lotTags(inCase.map((e) => e.show_card_id)), open = holdsIn(t.reg.id).filter((r) => r.status === "pending" || r.status === "confirmed");
  const apart = new Set([...new Set(open.map((r) => r.requester_id))].filter((id) => id !== t.helper && anyApart([t.helper, id])));
  const { boxes } = myBoxes(t.owner), values = boxes.length ? caseValues(t.reg.id, inCase.map((e) => ({ card_id: e.id }))) : {};
  const layout = boxes.length ? layOut(boxes, inCase.filter((e) => !e.lent).map((e) => ({ ...e, card_id: e.id, cents: values[e.id]?.cents ?? null, lot: lots.has(e.show_card_id) }))) : null;
  const marks = shopMarksOf(t.owner, inCase.filter((e) => !e.lent).map((e) => e.id)), tables = tablesOf(t.reg.booth).length > 0;
  const asides = asidesIn(t.reg.id, t.show, t.helper, at);
  const cards = inCase.map((e): HelpCard => {
    const place = layout?.where(e.show_card_id), holds = open.filter((r) => r.show_card_id === e.show_card_id && r.status === "confirmed"), held = holds.at(0);
    return {
      id: e.show_card_id, name: e.name, category: e.category, set_name: e.set_name, card_number: e.card_number, year: e.year, variant: e.variant, condition: e.condition, grader: e.grader, grade: e.grade, image_url: e.image_url,
      quantity: e.lent ? 1 : e.quantity, status: e.status, behind: e.location === "behind_case", only: keptBack(t, e, lots.has(e.show_card_id)),
      // A section by price is a price.
      where: place ? placeWords(place.sort === "price" ? { ...place, part: "" } : place, true) : "",
      ...(marks.get(e.id)?.sku && { sku: marks.get(e.id)!.sku }), ...(tables && { table: e.at_table ?? "" }), ...(marks.get(e.id)?.place && { place: marks.get(e.id)!.place }),
      ...(isSoldCopy(e) && { copy: true }), ...(holds.length > 1 && { holds: holds.length }), ...(copiesIn(holds) > holds.length && { kept: copiesIn(holds) }), ...(e.quantity > 1 && !e.lent && e.held && { aside: e.held }), ...(asides.has(e.show_card_id) && { aside_for: asides.get(e.show_card_id) }),
      held: held ? (apart.has(held.requester_id) ? "somebody" : held.requester_name) : "", asked: open.filter((r) => r.show_card_id === e.show_card_id && r.status === "pending").length,
    };
  });
  const byId = new Map(cards.map((c) => [c.id, c])), waiting = open.filter((r) => r.status === "pending");
  const answers = waiting.filter((r) => r.requester_id !== t.helper && !apart.has(r.requester_id) && !byId.get(r.show_card_id)?.only);
  const rows = today(t.show, latest(t.reg.id), at), since = new Date(msOf(at) - ASK_OPEN_MS).toISOString();
  const said = new Set<number>(), done: HelpLine[] = [];
  for (const r of rows) {
    if (done.length >= MAX_DONE) break;
    if (r.did === "ask" || r.by_id !== t.helper) continue;
    const card = byId.get(r.show_card_id ?? 0), first = card !== undefined && r.did !== "yes" && r.did !== "no" && !said.has(card.id);
    if (first) said.add(card.id);
    const sale = first && (r.did === "sold" || r.did === "traded"), given = sale && one("SELECT 1 FROM handovers WHERE show_card_id = ? AND status = 'done' AND done_at >= ? LIMIT 1", card.id, r.at) !== undefined;
    done.push({ id: r.id, card: r.show_card_id ?? 0, title: r.title, about: card ? whichOne(card, card.sku) : "", did: r.did, time: timeOf(t.show, r.at), given, mine: sale && !given && theirs(lastOn(t.reg.id, card.id), t.helper, card.status, changedAt(card.id)) });
  }
  // Whoever scrolled past the list above still finds the card. What is offered is checked again when it is tapped.
  const newest = new Map<number, DidRow>();
  for (const r of rows) if (r.show_card_id && r.did !== "ask" && r.did !== "yes" && r.did !== "no" && !newest.has(r.show_card_id)) newest.set(r.show_card_id, r);
  const sales = [...newest].filter(([id, r]) => r.by_id === t.helper && byId.get(id)?.status === r.did && !done.some((d) => d.card === id && d.given)).map(([id]) => id);
  const away = myAway(t.owner, t.show.id, at), due = asidesDue(t.reg, t.show, t.helper, at);
  return {
    due: { soon: due.soon, by: Object.fromEntries(EMPTY_FOR.map((m) => [m, due.during(m)])) },
    backs: backTimes(t.show, at), sales, id: t.help.id, vendor: t.vendor, booth: t.reg.booth, cards, others: waiting.length - answers.length, done, questions: openQuestions(t).filter((c) => byId.has(c)),
    holds: answers.map((r) => ({ id: r.id, card: r.show_card_id, title: shortTitle(r), name: r.requester_name, booth: r.requester_booth, not: r.requester_runs ? undefined : notWho(r.requester_name, r.requester_booth, r.show_name) || (!r.vendor_runs && aboutFees(`${r.note} ${r.eta}`) && notOrganizer(r.show_name)) || undefined, note: r.note, eta: r.eta, ...manyFor(r) })),
    asked: rows.filter((r) => r.did === "ask" && r.by_id === t.helper && (r.replied_at || r.at) > since && !isGone(byId.get(r.show_card_id ?? 0)?.status ?? "sold"))
      .slice(0, MAX_ASKS).map((r) => ({ id: r.id, card: r.show_card_id ?? 0, title: r.title, ask: r.ask as HelpAsk, reply: r.reply, time: timeOf(t.show, r.at) })),
    empty: away && away.state !== "here" ? away.about : "", minutes: away?.forecast?.options.map((o) => o.minutes).filter((m) => (EMPTY_FOR as readonly number[]).includes(m)) ?? [],
  };
}
/** The cards with a visitor's question that their vendor has not answered (OPEN_QUESTION). The conversation has to be about the card. */
function openQuestions(t: Acting): number[] {
  const closed = closedTo(t.owner);
  return [...new Set(keptHere<{ card: number; who: number }>(
    `SELECT t.show_card_id AS card, t.starter_id AS who FROM threads t JOIN show_cards sc ON sc.id = t.show_card_id AND sc.show_vendor_id = ? AND sc.status IN ('available','reserved')
     WHERE t.vendor_id = ? AND t.show_id = ? AND ${OPEN_QUESTION}
     ORDER BY t.updated_at, t.id`, t.reg.id, t.owner, t.show.id,
  ).filter((r) => r.who !== t.helper && !closed.has(r.who)).map((r) => r.card))];
}
/** Moves with everything on a helper's screen that somebody else can change. */
export const helpingNews = (helperId: number, showId: number, at: Clock = new Date()): string => helpingNow(helperId, showId, at).v;
/** The same with the line in front of the table: null while nobody waits, and for somebody who does not help. */
export function helpingNow(helperId: number, showId: number, at: Clock = new Date()): { v: string; line: TableLine | null } {
  const t = lookAt(helperId, showId, at);
  if (!t) return { v: "", line: null };
  const n = t.reg.id;
  const seen = keptWork(`helped ${n}`, [`case ${n}`, `asks ${n}`, `print ${n}`, "show_vendors", "shows", "users~"], () => {
    let h = 7;
    for (const s of [...getCase(n).map((e) => `${e.show_card_id}${e.status}${e.location}`), ...holdsIn(n).map((r) => `${r.id}${r.status}${r.updated_at}`)]) for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return h;
  });
  const v = `${t.help.id}.${seen}.${asideNews(n)}.${openQuestions(t).join("-")}.${latest(n).slice(0, 20).map((r) => `${r.id}${r.reply}`).join(".")}.${one<{ v: string }>("SELECT id || COALESCE(ended_at, '') || back_at AS v FROM booth_breaks WHERE show_vendor_id = ? ORDER BY id DESC LIMIT 1", n)?.v ?? ""}`;
  return { v, line: tableLine(n, t.show, at) };
}
/** For the organizer's word to everybody (./word): who helps at a table of this show today, or whether this one person does. Nothing else about the table. */
export const helpersAtShow = (showId: number, day: string, only = 0): number[] =>
  all<{ id: number }>(`SELECT h.helper_id AS id FROM show_vendors sv JOIN table_helpers h ON h.show_vendor_id = sv.id WHERE ${only ? "h.helper_id = ? AND " : ""}sv.show_id = ? AND sv.removed_at = '' AND h.helper_id IS NOT NULL AND h.last_day >= ?`, ...(only ? [only] : []), showId, day).map((r) => r.id);
/** The tables where somebody stands behind the cards today: what a visitor writes down about a table is not for its helper. */
export const helpsAt = (helperId: number, show: Show, at: Clock = new Date()): number[] =>
  all<{ id: number }>("SELECT show_vendor_id AS id FROM table_helpers WHERE helper_id = ? AND last_day >= ?", helperId, showToday(show.timezone, at)).map((r) => r.id);
/** Who that is, at one table. */
export const helpersAt = (table: number, show: Show, at: Clock = new Date()): number[] => helpersOf(table).flatMap((h) => (h.helper_id !== null && counts(h, show, at) ? h.helper_id : []));
/** Every table where they help today, at whatever show. */
export const tablesHelped = (helperId: number, at: Clock = new Date()): number[] =>
  all<HelperRow & { show_id: number }>("SELECT h.*, sv.show_id FROM table_helpers h JOIN show_vendors sv ON sv.id = h.show_vendor_id WHERE h.helper_id = ? AND sv.removed_at = ''", helperId).flatMap((h) => { const show = getShow(h.show_id); return show && counts(h, show, at) ? h.show_vendor_id : []; });
/** The same with their own table. */
export const behindTables = (userId: number, show: Show, at: Clock = new Date()): number[] =>
  [...all<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ? AND show_id = ?", userId, show.id).map((r) => r.id), ...helpsAt(userId, show, at)];
/** The way back, for the pages a helper might open: the table they help at. */
export function helpingAt(helperId: number, showId?: number, at: Clock = new Date()): { slug: string; vendor: string } | null {
  for (const r of all<HelperRow & { show_id: number }>("SELECT h.*, sv.show_id AS show_id FROM table_helpers h JOIN show_vendors sv ON sv.id = h.show_vendor_id WHERE h.helper_id = ?", helperId)) {
    const t = showId === undefined || r.show_id === showId ? lookAt(helperId, r.show_id, at) : null;
    if (t) return { slug: t.show.slug, vendor: t.vendor };
  }
  return null;
}

// ---------------------------------------------------------------- the vendor

function ownTable(userId: number, showId: number, at: Clock): { reg: Reg; show: Show } {
  const show = getShow(showId), reg = show && (getRegistration(userId, showId) as Reg | null);
  if (!show || !reg || reg.removed_at) throw new NotFoundError("You have no table at this show");
  if (showPhase(show, at) !== "live") throw new ValidationError("Somebody can help you on the days of the show");
  return { reg, show };
}
/** A new code for one helper. One that was showing stops working. */
export function openHelp(userId: number, showId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const { reg, show } = ownTable(userId, showId, at), rows = helpersOf(reg.id);
    if (rows.filter((h) => counts(h, show, at)).length >= MAX_HELPERS) throw new ValidationError("Two people help you already. Stop one of them first");
    run("DELETE FROM table_helpers WHERE show_vendor_id = ? AND helper_id IS NULL", reg.id);
    run("INSERT INTO table_helpers (show_vendor_id, code, code_until) VALUES (?, ?, ?)", reg.id, randomBytes(12).toString("base64url"), new Date(msOf(at) + HELP_CODE_MIN * MIN).toISOString());
  });
}
/** Either of the two: "Stop". At once, for whatever is still on its way too. */
export function stopHelp(userId: number, helpId: number): void {
  tx(() => {
    const h = one<HelperRow>("SELECT h.* FROM table_helpers h JOIN show_vendors sv ON sv.id = h.show_vendor_id WHERE h.id = ? AND (h.helper_id = ? OR sv.user_id = ?)", helpId, userId, userId);
    if (h) end(h);
  });
}
function end(h: HelperRow): void {
  if (h.helper_id === null) return void run("DELETE FROM table_helpers WHERE id = ?", h.id);
  run("UPDATE table_helpers SET last_day = '' WHERE id = ?", h.id);
  unask(h.show_vendor_id, h.helper_id);
}
/** "Yes", "No" or "I'm coming" from the aisle. "" takes the answer back, and the question waits again. */
export function answerHelp(userId: number, rowId: number, reply: HelpReply | "", at: Clock = new Date()): void {
  assertActive(userId);
  if (!["", "yes", "no", "coming"].includes(reply)) throw new ValidationError("Choose one of the answers");
  tx(() => {
    const r = one<DidRow & { owner: number }>("SELECT d.*, sv.user_id AS owner FROM table_helped d JOIN show_vendors sv ON sv.id = d.show_vendor_id WHERE d.id = ? AND d.did = 'ask'", rowId);
    if (!r || r.owner !== userId) throw new NotFoundError("Nobody waits for that answer any more");
    if (r.reply === reply) return;
    if (r.reply && reply) throw new ValidationError("You have answered that already. Tap “Change” first");
    if (msOf(at) - Date.parse(r.at) > ASK_OPEN_MS) throw new ValidationError("That was more than half an hour ago. Nobody waits for the answer any more");
    run("UPDATE table_helped SET reply = ?, replied_at = ? WHERE id = ?", reply, reply ? nowIso() : "", rowId);
  });
}

export interface HelpQuestion { id: number; who: string; ask: HelpAsk; time: string; title: string; card: CaseEntry }
export interface MyHelp {
  helpers: { id: number; name: string; time: string }[];
  code: { id: number; code: string; until: string } | null;
  room: boolean;
  asked: HelpQuestion[];
  /** Today, the latest first. */
  done: { id: number; who: string; did: HelpDid; title: string; about: string; time: string; ask: "" | HelpAsk; reply: "" | HelpReply; /** Still time to answer differently. */ change: boolean }[];
}
const namesOf = (ids: number[]) => new Map([...new Set(ids)].map((id) => [id, calledBy(id)]));
/** The vendor's side. Null, after one look into an index, for a table nobody helps at. */
export function myHelp(userId: number, showId: number, at: Clock = new Date()): MyHelp | null {
  const show = getShow(showId), reg = show && getRegistration(userId, showId), rows = reg && !reg.removed_at && show ? helpersOf(reg.id) : [];
  if (!show || !reg || !rows.length) return null;
  const on = rows.filter((h) => counts(h, show, at)), code = rows.find((h) => h.helper_id === null && h.code_until > new Date(msOf(at)).toISOString());
  const log = today(show, record(reg.id), at), since = new Date(msOf(at) - ASK_OPEN_MS).toISOString(), names = namesOf([...on.map((h) => h.helper_id!), ...log.map((r) => r.by_id)]);
  const asked = log.filter((r) => r.did === "ask" && !r.reply && r.at > since).reverse().flatMap((r): HelpQuestion[] => {
    const card = r.show_card_id === null ? null : getCaseEntry(r.show_card_id);
    return card && !isGone(card.status) ? [{ id: r.id, who: names.get(r.by_id)!, ask: r.ask as HelpAsk, time: timeOf(show, r.at), title: r.title, card }] : [];
  });
  const cards = all<{ id: number; card: number; condition: string; grader: string; grade: string }>("SELECT sc.id, c.id AS card, c.condition, c.grader, c.grade FROM json_each(?) j CROSS JOIN show_cards sc ON sc.id = j.value JOIN cards c ON c.id = sc.card_id WHERE c.owner_id = ?", JSON.stringify([...new Set(log.map((r) => r.show_card_id).filter(Boolean))]), userId);
  const marks = shopMarksOf(userId, cards.map((c) => c.card)), about = new Map(cards.map((c) => [c.id, whichOne(c, marks.get(c.card)?.sku)]));
  return {
    helpers: on.map((h) => ({ id: h.id, name: names.get(h.helper_id!)!, time: timeOf(show, h.since) })), asked, room: on.length < MAX_HELPERS,
    code: code ? { id: code.id, code: code.code, until: timeOf(show, code.code_until) } : null,
    done: log.filter((r) => r.did !== "ask" || r.reply).map((r) => ({ id: r.id, who: names.get(r.by_id)!, did: r.did, title: r.title, about: about.get(r.show_card_id ?? 0) ?? "", time: timeOf(show, r.at), ask: r.ask, reply: r.reply, change: r.did === "ask" && r.at > since })),
  };
}
/** Goes with the version of the vendor's own pages (tableNews). "" for a table nobody helps at. */
export function helpNews(userId: number, showId: number): string {
  const rows = all<HelperRow>("SELECT h.* FROM table_helpers h JOIN show_vendors sv ON sv.id = h.show_vendor_id WHERE sv.user_id = ? AND sv.show_id = ? ORDER BY h.id", userId, showId);
  return rows.length ? `${rows.map((h) => `${h.id}${h.helper_id ?? ""}${h.last_day && "+"}`).join(".")}.${latest(rows[0].show_vendor_id).slice(0, 20).map((r) => `${r.id}${r.reply}`).join(".")}.${asideNews(rows[0].show_vendor_id)}` : "";
}

// ---------------------------------------------------------------- saying yes

export type HelpOffer = { vendor: string; booth: string; show: Show };
function behind(userId: number, showId: number, code: string, at: Clock): { h: HelperRow; reg: Reg; show: Show } | null {
  if (!CODE.test(code)) return null;
  const h = one<HelperRow>("SELECT * FROM table_helpers WHERE code = ? AND helper_id IS NULL", code), reg = h && one<Reg>("SELECT id, user_id, show_id, booth, removed_at FROM show_vendors WHERE id = ?", h.show_vendor_id), show = getShow(showId);
  if (!h || !reg || !show || reg.show_id !== showId || reg.removed_at || showPhase(show, at) !== "live" || h.code_until <= new Date(msOf(at)).toISOString() || reg.user_id === userId || anyApart([userId, reg.user_id])) return null;
  return { h, reg, show };
}
/** What the code shows before a yes. Null: it does not work, for whatever reason. */
export function peekHelp(userId: number, showId: number, code: string, at: Clock = new Date()): HelpOffer | null {
  const b = behind(userId, showId, code, at);
  return b && { vendor: calledBy(b.reg.user_id), booth: b.reg.booth, show: b.show };
}
/** Opened on the vendor's own phone. */
export const isOwnHelpCode = (userId: number, code: string) => CODE.test(code) && one("SELECT 1 FROM table_helpers h JOIN show_vendors sv ON sv.id = h.show_vendor_id WHERE h.code = ? AND sv.user_id = ?", code, userId) !== undefined;
export function joinHelp(userId: number, showId: number, code: string, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    if (isOwnHelpCode(userId, code)) throw new ValidationError("This is your own code. Whoever helps you scans it with their phone");
    const b = behind(userId, showId, code, at), now = helpRow(userId, showId, at);
    // Tapped twice.
    if (!b) { if (now) return; throw new NotFoundError(HELP_CODE_OFF); }
    if (now && now.show_vendor_id !== b.reg.id) throw new ValidationError("You help at another table at this show. Stop there first");
    if (now) return void end(b.h);
    if (helpersOf(b.reg.id).filter((h) => counts(h, b.show, at)).length >= MAX_HELPERS) throw new NotFoundError(HELP_CODE_OFF);
    // Somebody who helped before and comes back.
    run("DELETE FROM table_helpers WHERE show_vendor_id = ? AND helper_id = ?", b.reg.id, userId);
    run("UPDATE table_helpers SET helper_id = ?, code = '', code_until = '', last_day = ?, since = ? WHERE id = ? AND helper_id IS NULL", userId, b.show.ends_on, new Date(msOf(at)).toISOString(), b.h.id);
  });
  stir(userId);
}

// ---------------------------------------------------------------- what others call

/** A block, or an account that is paused or deleted (./ending): what a change of mind looks like. */
export function partHelp(userId: number, withId?: number): void {
  const rows = all<HelperRow & { owner: number }>("SELECT h.*, sv.user_id AS owner FROM table_helpers h JOIN show_vendors sv ON sv.id = h.show_vendor_id WHERE h.helper_id = ? OR sv.id IN (SELECT id FROM show_vendors WHERE user_id = ?)", userId, userId);
  for (const h of rows) if (withId === undefined || h.owner === withId || h.helper_id === withId) end(h);
}
/** Two days after a show nothing is left of who helped, and what they did. The sales are the vendor's, and stay. */
export function sweepHelp(at: Clock = new Date()): void {
  const over = new Date(msOf(at) - 48 * HOUR).toISOString().slice(0, 10);
  run("DELETE FROM table_helpers WHERE EXISTS (SELECT 1 FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.id = table_helpers.show_vendor_id AND s.ends_on < ?)", over);
  run("DELETE FROM table_helped WHERE show_vendor_id NOT IN (SELECT show_vendor_id FROM table_helpers)");
}
