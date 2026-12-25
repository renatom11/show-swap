// "Two binders": two people sit down together, and instead of flipping through every page their phones look through both collections. One
// shows a code, the other types or scans it, and both see only the cards that matter, with one fair swap to start from.
//
// WHAT EITHER SEES OF THE OTHER. A card is only ever shown when its owner marked it for trade AND it is on the other's want list or
// missing from a set of theirs. At most MAX_SHOWN a side, and the page always says so: nobody is told that there are more, how many cards
// somebody has, or that a card they look for is there but kept.
//
// WHO HAS TO SAY YES. The guest by using the code, then the host, who reads the guest's name and compares a number on both phones. Until
// then nothing is looked up, so there is nothing to leak: the guest is not even told whose code it was. A photographed code works once,
// for five minutes, and brings its thief a name-less waiting page and the host a question they can say no to.
//
// FISHING. A want list of everything finds little: a want that says nothing (isVagueWant) is not used, one want or set brings at most
// MAX_PER_WISH cards, and what is found is fixed at the moment of the second yes. Changing a list afterwards needs a new code and two new
// yeses, which the same two people get MOST_PER_PAIR times in three hours, and one person MOST_EACH_PERSON times.
//
// WHAT STAYS: a finished handover for each card (./handover), and nothing here. The row goes three hours after its last step, or with
// either account, and is emptied at once when somebody closes it or by a block.
import { randomInt } from "node:crypto";
import { getDb, kept } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN } from "@/lib/demo/site";
import { showPhase, type Clock } from "@/lib/format";
import { suggestSwap } from "@/lib/binders/suggest";
import { talkAmong, type BroughtCard, type Gets, type Guest, type NightWant } from "@/lib/trade-night/reasons";
import type { Card } from "@/lib/types";
import { NotFoundError, ValidationError } from "./errors";
import { MARKED_GONE } from "./handed";
import { giveBack, handAcross } from "./handover";
import { lotTags } from "./lot-guard";
import type { MarketValue } from "./market";
import { ownValues } from "./own-values";
import { builtSetsWith, type SetChase, type SlotCard } from "./sets";
import { getShow } from "./shows";
import { anyApart, assertActive } from "./standing";
import { openToTrade, unavailableCollectionCards } from "./trades";
import { assertTries, countTry } from "./tries";
import { tx } from "./util";
import { isVagueWant } from "./wants";

const MINUTE = 60_000, HOUR = 60 * MINUTE;
export const CODE_MINUTES = 5;
/** From the second yes, and also how long a finished swap can be looked at. */
export const OPEN_MS = 3 * HOUR;
/** Cards of one person the other can get to see. */
export const MAX_SHOWN = 12;
/** Of those, for one want or one set, while others have something to show too. */
export const MAX_PER_WISH = 4;
export const MOST_PER_PAIR = 3;
export const MOST_EACH_PERSON = 30;
const MAX_WRONG = 10;
/** The demo's people swap back after this, so that the next visitor finds their cards. */
const DEMO_BACK_MS = 15 * MINUTE;
/** Nothing that reads like something else, as on a handover. 594 million codes, and a right one still needs the other person's yes. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
const CODE_LENGTH = 6;
/** The same words whether a code is wrong, used, old, or of somebody they are apart from. */
export const BINDER_CODE_OFF = "That code does not work. Ask the other person to show you a new one";
const GONE = "These two binders are closed. Start again with a new code";

type Status = "code" | "asked" | "open" | "done" | "ended";
interface Row {
  id: number; show_id: number; host_id: number; guest_id: number | null; status: Status; code: string; pin: string; until: number; cards: string;
  rev: number; host_ok: number; guest_ok: number; v: number; opened_at: number;
}
/** A card on both phones, as it was found. `of`: the owner. `wish`: the other's want or set, for the other's eyes only. */
interface Kept { id: number; of: number; why: "want" | "set"; wish: string; value: MarketValue | null; in: boolean }

const ms = (at: Clock): number => (at instanceof Date ? at.getTime() : Date.parse(at));
const load = (id: number) => getDb().prepare("SELECT * FROM binder_swaps WHERE id = ?").get(id) as Row | undefined;
const isOver = (r: Row) => r.status === "done" || r.status === "ended";
/** Theirs that are not over: one at most, and perhaps some whose time is up. The words of the condition are the index's own. */
const live = (userId: number) => ["host_id", "guest_id"].flatMap((c) => getDb().prepare(`SELECT * FROM binder_swaps WHERE ${c} = ? AND status IN ('code','asked','open')`).all(userId) as Row[]);
/** The one somebody is in, or else what they finished last. Not the newest number: they may join a code that is older than that. */
function mine(userId: number, now: number): Row | null {
  const latest = (rows: Row[]) => rows.sort((a, b) => b.until - a.until)[0];
  return latest(live(userId).filter((r) => r.until > now))
    ?? latest(["host_id", "guest_id"].flatMap((c) => getDb().prepare(`SELECT * FROM binder_swaps WHERE ${c} = ? AND until > ? ORDER BY until DESC LIMIT 1`).all(userId, now) as Row[])) ?? null;
}
/** One that is theirs and stands at this step. */
function at(userId: number, id: number, status: Status, now: number): Row {
  const r = load(id);
  if (!r || r.status !== status || r.until <= now || (r.host_id !== userId && r.guest_id !== userId)) throw new ValidationError(GONE);
  return r;
}
const otherOf = (r: Row, userId: number) => (r.host_id === userId ? r.guest_id! : r.host_id);
const nameOf = (id: number) => (getDb().prepare("SELECT name FROM users WHERE id = ?").get(id) as { name: string }).name;
const isDemo = (id: number) => (getDb().prepare("SELECT email FROM users WHERE id = ?").get(id) as { email: string }).email.endsWith(DEMO_EMAIL_DOMAIN);

/** It stops here. Nobody but the host knows of a code; the rest stays for a while, without its cards: the other phone says so, and it counts (MOST_PER_PAIR). */
function end(r: Row, now: number): void {
  if (isOver(r)) return;
  if (r.status === "code") getDb().prepare("DELETE FROM binder_swaps WHERE id = ?").run(r.id);
  else getDb().prepare("UPDATE binder_swaps SET status = 'ended', cards = '[]', until = ?, v = v + 1 WHERE id = ?").run(now + OPEN_MS, r.id);
}
function endAllOf(userId: number, now: number, withId?: number): void {
  for (const r of live(userId)) if (withId === undefined || otherOf(r, userId) === withId) end(r, now);
}
/** A block, a pause, or an account that is going (./ending). The other person reads what they would have read after a change of mind. */
export function partBinders(userId: number, withId?: number): void {
  tx(() => endAllOf(userId, Date.now(), withId));
}
/** What has run out goes. `demo`: look for swaps to give back too, which reads the finished ones of the last hours. */
export function sweepBinders(when: Clock = new Date(), demo = true): void {
  if (demo) demoSwapsBack(ms(when));
  getDb().prepare("DELETE FROM binder_swaps WHERE until <= ?").run(ms(when));
}

// ---------------------------------------------------------------- two phones find each other

function openShow(showId: number, when: Clock): void {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const phase = showPhase(show, when);
  if (phase !== "live") throw new ValidationError(phase === "past" ? "This show is over" : "This opens on the first day of the show");
}

/** Host: a code to show. Whatever they had open ends. */
export function openBinders(userId: number, showId: number, when: Clock = new Date()): void {
  assertActive(userId);
  openShow(showId, when);
  const now = ms(when), db = getDb();
  tx(() => {
    sweepBinders(when, isDemo(userId));
    endAllOf(userId, now);
    const taken = db.prepare("SELECT 1 FROM binder_swaps WHERE code = ?");
    let code = "";
    do code = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""); while (taken.get(code));
    db.prepare("INSERT INTO binder_swaps (show_id, host_id, status, code, until) VALUES (?, ?, 'code', ?, ?)").run(showId, userId, code, now + CODE_MINUTES * MINUTE);
  });
}

/** Guest: the code, and with it their own yes. It works for the first who uses it. */
export function joinBinders(userId: number, showId: number, raw: string, when: Clock = new Date()): void {
  assertActive(userId);
  openShow(showId, when);
  const now = ms(when), db = getDb(), bucket = `binders:${userId}`;
  assertTries(bucket, MAX_WRONG, "That was a lot of wrong codes", now);
  const code = String(raw ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 20);
  if (!code) throw new ValidationError("Type the code that is on the other phone");
  const r = db.prepare("SELECT * FROM binder_swaps WHERE code = ? AND code <> ''").get(code) as Row | undefined;
  if (r?.host_id === userId) throw new ValidationError("This is your own code. The other person types or scans it on their phone");
  const last = r ? null : mine(userId, now);
  // Tapped twice, or the answer to the first tap was lost on the way.
  if (last?.status === "asked" && last.guest_id === userId) return;
  if (!r || r.show_id !== showId || r.until <= now || anyApart([userId, r.host_id])) {
    countTry(bucket, now);
    throw new ValidationError(BINDER_CODE_OFF);
  }
  tx(() => {
    endAllOf(userId, now);
    db.prepare("UPDATE binder_swaps SET guest_id = ?, status = 'asked', code = '', pin = ?, until = ?, v = v + 1 WHERE id = ?")
      .run(userId, String(randomInt(10, 100)), now + CODE_MINUTES * MINUTE, r.id);
  });
}

/** Host: "yes, that is who sits here". Only now is anything looked up. */
export function answerBinders(userId: number, id: number, when: Clock = new Date()): void {
  assertActive(userId);
  const now = ms(when), db = getDb();
  if (mine(userId, now)?.status === "open") return;
  const r = at(userId, id, "asked", now);
  if (r.host_id !== userId) throw new ValidationError("The other person says yes on their own phone");
  const guest = r.guest_id!;
  if (anyApart([userId, guest])) { end(r, now); throw new ValidationError(GONE); }
  if (!isDemo(userId) || !isDemo(guest)) {
    const recent = db.prepare("SELECT host_id, guest_id FROM binder_swaps WHERE opened_at > ? AND (host_id IN (?, ?) OR guest_id IN (?, ?))").all(now - OPEN_MS, userId, guest, userId, guest) as Pick<Row, "host_id" | "guest_id">[];
    const of = (p: number) => recent.filter((x) => x.host_id === p || x.guest_id === p);
    const pair = of(userId).filter((x) => x.host_id === guest || x.guest_id === guest).length;
    if (pair >= MOST_PER_PAIR || Math.max(of(userId).length, of(guest).length) >= MOST_EACH_PERSON) {
      end(r, now);
      throw new ValidationError(pair >= MOST_PER_PAIR ? `You two have looked ${MOST_PER_PAIR} times in the last three hours. Flip through the binders, or try again later` : "One of you has done this a lot today. Try again in a few hours");
    }
  }
  const cards = findCards(r.show_id, userId, guest);
  db.prepare("UPDATE binder_swaps SET status = 'open', cards = ?, until = ?, opened_at = ?, v = v + 1 WHERE id = ?").run(JSON.stringify(cards), now + OPEN_MS, now, r.id);
}

// ---------------------------------------------------------------- the cards that matter

type Brought = BroughtCard & { owner_id: number };
/** Cards that cannot change hands here and now: held, promised, sold, part of a lot, left at home, called missing by their owner, or not for trade any more. */
function notFree(showId: number, toId: number, cards: readonly Pick<Card, "id" | "owner_id" | "quantity" | "intent">[], ownerId: number): Set<number> {
  const ids = cards.map((c) => c.id);
  const out = new Set(unavailableCollectionCards(ids, { receiverId: toId }).keys());
  for (const c of cards) if (c.owner_id !== ownerId || c.quantity < 1 || !openToTrade(c.intent)) out.add(c.id);
  // CROSS JOIN: from the few cards, not from all of a table's.
  const listed = getDb()
    .prepare("SELECT sc.id AS id, sc.card_id AS card, sc.location AS location, sc.status AS status, EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.requester_id = ? AND r.status = 'confirmed') AS theirs FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ?")
    .all(toId, JSON.stringify(ids), showId) as { id: number; card: number; location: string; status: string; theirs: number }[];
  for (const m of getDb().prepare("SELECT card_id AS id FROM missing_slabs WHERE status IN ('open','paused') AND card_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids)) as { id: number }[]) out.add(m.id);
  const lots = lotTags(listed.map((l) => l.id));
  // A hold in this very case counts until the last evening is over. unavailableCollectionCards goes by the date in Greenwich.
  const several = new Set(cards.filter((c) => c.quantity > 1).map((c) => c.id));
  for (const l of listed) if (l.location === "off_site" || lots.has(l.id) || (l.status === "reserved" && !l.theirs && !several.has(l.card))) out.add(l.card);
  return out;
}

type Owned = Brought & Pick<Card, "quantity" | "intent">;
/** Everything somebody has, once: what of it is for trade, with its words, and which pockets of their sets are full. Never leaves this file. */
const ownedBy = (userId: number) => kept<Owned & Record<string, unknown>>(
  `SELECT c.id AS card_id, c.owner_id, c.name, c.set_name, c.category, c.variant, c.grader, c.grade, c.quantity, c.intent, COALESCE(sl.set_key, '') AS set_key, COALESCE(sl.slot, '') AS slot, sl.total AS total, COALESCE(t.text, '') AS text
   FROM cards c LEFT JOIN card_slots sl ON sl.card_id = c.id 
     LEFT JOIN card_search t ON t.card_id = CASE WHEN c.intent IN ('for_trade','sale_or_trade') THEN c.id END WHERE c.owner_id = ? AND c.quantity > 0 ORDER BY c.id DESC`, userId,
) as readonly Owned[];
const forTrade = (cards: readonly Owned[]) => cards.filter((c) => openToTrade(c.intent));

function guestOf(userId: number, own: readonly Owned[], others: readonly Owned[], showId: number): Guest<Brought> {
  const db = getDb();
  const wants = db.prepare("SELECT id, query, form, min_grade FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id").all(userId, showId) as NightWant[];
  // Only sets the other one has a card from.
  const keys = new Set(others.map((c) => c.set_key));
  const chases = (db.prepare("SELECT * FROM set_chases WHERE user_id = ? AND status = 'on' ORDER BY id").all(userId) as SetChase[]).filter((c) => keys.has(c.set_key));
  const chased = new Set(chases.map((c) => c.set_key)), full = own.filter((c) => chased.has(c.set_key));
  const sold = new Set((db.prepare(`SELECT c.id AS id FROM cards c WHERE c.id IN (SELECT value FROM json_each(?)) AND ${MARKED_GONE("c")}`).all(JSON.stringify(full.map((c) => c.card_id))) as { id: number }[]).map((c) => c.id));
  // builtSetsWith reads no more of a card than this. The oldest copy fills the pocket.
  const cards = full.filter((c) => c.quantity > 1 || !sold.has(c.card_id)).reverse() as unknown as SlotCard[];
  return {
    id: userId, cards: forTrade(own),
    // The one that says most comes first: a card goes to the first want that means it.
    wants: wants.filter((w) => !isVagueWant(w.query)).sort((a, b) => b.query.length - a.query.length),
    sets: builtSetsWith(chases, cards).filter((s) => s.missing.length).map((s) => ({ key: s.key, name: s.name, total: s.total, printing: s.printing, missing: new Set(s.missing) })),
  };
}

/** What `gets` found and can be had, a few for each want and set in turn, so that one wide want does not push the others out. */
function shown(gets: Gets<Brought> | undefined, free: (ids: readonly number[]) => Set<number>): Omit<Kept, "of" | "value" | "in">[] {
  const wishes = new Map<string, Omit<Kept, "of" | "value" | "in">[]>();
  const add = (key: string, k: Omit<Kept, "of" | "value" | "in">) => { const l = wishes.get(key); if (l) l.push(k); else wishes.set(key, [k]); };
  for (const { card, want } of gets?.want ?? []) add(`w${want.id}`, { id: card.card_id, why: "want", wish: want.query });
  for (const { card, set } of gets?.hole ?? []) add(`s${set}`, { id: card.card_id, why: "set", wish: set });
  const ok = free([...wishes.values()].flat().map((k) => k.id));
  const lists = [...wishes.values()].map((l) => l.filter((k) => ok.has(k.id)).slice(0, MAX_PER_WISH));
  const out: Omit<Kept, "of" | "value" | "in">[] = [];
  for (let i = 0; i < MAX_PER_WISH; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out.slice(0, MAX_SHOWN);
}

function findCards(showId: number, a: number, b: number): Kept[] {
  const [ofA, ofB] = [ownedBy(a), ownedBy(b)];
  const talk = talkAmong([guestOf(a, ofA, forTrade(ofB), showId), guestOf(b, ofB, forTrade(ofA), showId)]);
  const side = (owner: number, looker: number) => shown(talk.gets(looker, owner), (ids) => {
    const cards = cardsById(ids), gone = notFree(showId, looker, cards, owner);
    return new Set(cards.filter((c) => !gone.has(c.id)).map((c) => c.id));
  }).map((k) => ({ ...k, of: owner }));
  const found = [...side(a, b), ...side(b, a)];
  const values = ownValues(found.map((k) => k.id));
  const out = found.map((k): Kept => ({ ...k, value: values[k.id] ?? null, in: false }));
  const weigh = (owner: number) => out.filter((k) => k.of === owner).map((k) => ({ id: k.id, cents: k.value?.cents ?? null }));
  const start = new Set(suggestSwap(weigh(a), weigh(b)));
  // The ones to start from come first, and stay there whatever is tapped.
  return out.map((k) => ({ ...k, in: start.has(k.id) })).sort((x, y) => Number(y.in) - Number(x.in));
}
const cardsById = (ids: readonly number[]) => getDb().prepare("SELECT * FROM cards WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids)) as Card[];

// ---------------------------------------------------------------- the swap

/** Either of them: this card is in, or out. Whoever had said "we swapped" has to say it again. */
export function swapPick(userId: number, id: number, cardId: number, on: boolean, when: Clock = new Date()): void {
  assertActive(userId);
  const r = at(userId, id, "open", ms(when)), cards = JSON.parse(r.cards) as Kept[], k = cards.find((c) => c.id === cardId);
  if (!k) throw new ValidationError("That card is not part of this");
  // Both tapped the same one, or somebody tapped twice.
  if (k.in === on) return;
  k.in = on;
  change(r, cards);
}
function change(r: Row, cards: readonly Kept[]): void {
  getDb().prepare("UPDATE binder_swaps SET cards = ?, rev = rev + 1, host_ok = 0, guest_ok = 0, v = v + 1 WHERE id = ?").run(JSON.stringify(cards), r.id);
}

/**
 * "We swapped", for the cards as they were at `rev`. The second of the two yeses moves them all, or none. False: something is not free
 * any more; it is taken out, and both have to look again. `yes` false takes one's own yes back.
 */
export function weSwapped(userId: number, id: number, rev: number, yes: boolean, when: Clock = new Date()): { ok: true } | { ok: false; message: string } {
  assertActive(userId);
  return tx(() => {
    const now = ms(when), last = load(id);
    // The other phone was a moment quicker, or this one tapped twice.
    if (last?.status === "done" && (last.host_id === userId || last.guest_id === userId)) return { ok: true };
    const r = at(userId, id, "open", now), other = otherOf(r, userId), db = getDb();
    if (r.rev !== rev) return { ok: false, message: "The cards have just changed. Look again before you say yes" };
    const [me, they] = r.host_id === userId ? (["host_ok", "guest_ok"] as const) : (["guest_ok", "host_ok"] as const);
    if (Boolean(r[me]) === yes) return { ok: true };
    if (!yes) { db.prepare(`UPDATE binder_swaps SET ${me} = 0, v = v + 1 WHERE id = ?`).run(id); return { ok: true }; }
    if (anyApart([userId, other])) { end(r, now); return { ok: false, message: GONE }; }
    const all = JSON.parse(r.cards) as Kept[], picked = all.filter((k) => k.in);
    if (!picked.length) return { ok: false, message: "Tap the cards that change hands first" };
    const cards = cardsById(picked.map((k) => k.id)), found = new Set(cards.map((c) => c.id));
    const gone = new Set(picked.filter((k) => !found.has(k.id)).map((k) => k.id));
    for (const owner of [userId, other]) {
      const ids = new Set(picked.filter((k) => k.of === owner).map((k) => k.id));
      for (const c of notFree(r.show_id, owner === userId ? other : userId, cards.filter((x) => ids.has(x.id)), owner)) gone.add(c);
    }
    if (gone.size) {
      change(r, all.filter((k) => !gone.has(k.id)));
      const names = cards.filter((c) => gone.has(c.id)).map((c) => c.name);
      return { ok: false, message: `${names.length ? names.join(" and ") : "A card"} ${names.length > 1 ? "are" : "is"} no longer free to swap, so nothing has changed hands. Look again at what is left` };
    }
    if (!r[they]) { db.prepare(`UPDATE binder_swaps SET ${me} = 1, v = v + 1 WHERE id = ?`).run(id); return { ok: true }; }
    for (const k of picked) handAcross(k.of, k.of === userId ? other : userId, k.id, { showId: r.show_id, deal: `b:${id}:${k.id}`, at: when });
    db.prepare("UPDATE binder_swaps SET status = 'done', cards = '[]', until = ?, v = v + 1 WHERE id = ?").run(now + OPEN_MS, id);
    return { ok: true };
  });
}

/** "No", "Not now" and "Close", at any step and for both. Nothing changes hands. */
export function closeBinders(userId: number, id: number): void {
  const r = load(id);
  if (r && (r.host_id === userId || r.guest_id === userId)) end(r, Date.now());
}

interface Moved { id: number; from_id: number; to_id: number | null; new_card_id: number | null; title: string }
const movesOf = (id: number) => getDb()
  // Everything between "b:12:" and "b:12;". The first condition is the index's own.
  .prepare("SELECT id, from_id, to_id, new_card_id, title FROM handovers WHERE deal <> '' AND deal > ? AND deal < ? AND status = 'done' ORDER BY id")
  .all(`b:${id}:`, `b:${id};`) as Moved[];

/** Demo accounts are everybody's: what they swapped goes back quietly, so that the cards are there for the next two browsers. */
function demoSwapsBack(now: number): void {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM binder_swaps WHERE status = 'done' AND until <= ?").all(now + OPEN_MS - DEMO_BACK_MS) as Row[];
  for (const r of rows) {
    if (!isDemo(r.host_id) || !isDemo(r.guest_id!)) continue;
    for (const m of movesOf(r.id)) {
      // A visitor may have done something with the card since. Then it stays where it is.
      try { if (m.to_id && m.new_card_id) giveBack(m.to_id, m.new_card_id, new Date(now)); } catch (e) { if (!(e instanceof ValidationError)) throw e; }
      db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?").run(m.from_id, `handover:${m.id}:back`);
    }
    db.prepare("DELETE FROM binder_swaps WHERE id = ?").run(r.id);
  }
}

// ---------------------------------------------------------------- what a phone shows

/** What is on the card itself. Never its owner's notes, value or story. */
export type BinderFace = Pick<Card, "id" | "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url">;
const faceOf = ({ id, name, category, set_name, card_number, year, variant, condition, grader, grade, image_url }: Card): BinderFace => ({ id, name, category, set_name, card_number, year, variant, condition, grader, grade, image_url });
export interface BinderCard {
  card: BinderFace;
  /** For the one who looks for it: their own words. For its owner only that it is on a list, or missing from a set. */
  why: "want" | "set"; wish: string | null;
  value: MarketValue | null;
  in: boolean;
}
export type BinderView =
  | { state: "none"; /** They had one, and it was closed. */ closed: boolean }
  | { state: "code"; id: number; code: string }
  /** `guest`: only for the host. */
  | { state: "asked"; id: number; pin: string; guest: string | null }
  | { state: "open"; id: number; rev: number; other: string; mine: BinderCard[]; theirs: BinderCard[]; me: boolean; they: boolean }
  | { state: "done"; id: number; other: string; got: { card_id: number | null; title: string }[]; gave: string[] };

/** Their own, at this show. Reads only: safe for a page. */
export function getBinders(userId: number, showId: number, when: Clock = new Date()): BinderView {
  const r = mine(userId, ms(when));
  if (!r || r.show_id !== showId) return { state: "none", closed: false };
  // Said for a few minutes: whoever opens this an hour later wants to start.
  if (r.status === "ended") return { state: "none", closed: r.until - OPEN_MS > ms(when) - CODE_MINUTES * MINUTE };
  if (r.status === "code") return { state: "code", id: r.id, code: r.code };
  if (r.status === "asked") return { state: "asked", id: r.id, pin: r.pin, guest: r.host_id === userId ? nameOf(r.guest_id!) : null };
  const other = otherOf(r, userId), name = nameOf(other);
  if (r.status === "done") {
    const moves = movesOf(r.id);
    return { state: "done", id: r.id, other: name, got: moves.filter((m) => m.to_id === userId).map((m) => ({ card_id: m.new_card_id, title: m.title })), gave: moves.filter((m) => m.from_id === userId).map((m) => m.title) };
  }
  const all = JSON.parse(r.cards) as Kept[], cards = new Map(cardsById(all.map((k) => k.id)).map((c) => [c.id, c]));
  const side = (owner: number): BinderCard[] => {
    const own = all.filter((k) => k.of === owner && cards.has(k.id));
    // Sold or kept after all a minute ago: it is off both phones, and weSwapped says so if somebody was quicker.
    const gone = notFree(showId, owner === userId ? other : userId, own.map((k) => cards.get(k.id)!), owner);
    return own.filter((k) => !gone.has(k.id)).map((k) => ({ card: faceOf(cards.get(k.id)!), why: k.why, wish: owner === userId ? null : k.wish, value: k.value, in: k.in }));
  };
  return { state: "open", id: r.id, rev: r.rev, other: name, mine: side(userId), theirs: side(other), me: Boolean(r.host_id === userId ? r.host_ok : r.guest_ok), they: Boolean(r.host_id === userId ? r.guest_ok : r.host_ok) };
}

/** Moves whenever the other phone has done something, or the time is up. Asked for every four seconds: two rows. */
export function binderNews(userId: number, when: Clock = new Date()): string {
  const r = mine(userId, ms(when));
  return r ? `${r.id}.${r.v}` : "";
}
