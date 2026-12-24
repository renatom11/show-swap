// "Send your list along": somebody who stays home picks a few wants, and one friend who goes to the show looks for them. The cards join the
// friend's own walk (./walk asks carriedOn, which costs somebody who carries nothing no row), and at the table one tap says what happened.
//
// WHAT EITHER SEES. The friend: a name and the wants that were sent, as they read now, and nothing else. A want that is paused is not looked
// for, one that is deleted is off the list, and one that is changed is still the one that was sent. The one at home: what the friend taps
// about these cards. Not the table, not the walk, not where the friend is; a question comes without the booth, though it does say that the
// friend has the card in front of them.
//
// ONE FRIEND FOR EACH LINK, and one friend for each want at a show, so that nobody ends up with two of them. A link that does not work says
// so in the same words whether it was used, taken back, is of a show that is over, or of somebody the reader is apart from.
//
// THE FRIEND'S OWN WANTS COME FIRST. Cards at tables they go to anyway always join. Of the tables that are only for friends, at most
// MAX_ONLY_FOR are on the walk at a time; where they go in the order is in ./walk, and forFriendsLine says so on the page.
//
// QUIET. One alert, for a question. No money: what the friend paid and how they settle is not asked, kept or shown.
import { randomBytes } from "node:crypto";
import { copyWords, type AlongReply, type Carried, type CarriedState, type Tell } from "@/lib/along/words";
import { getDb } from "@/lib/db";
import { cardTitle, showPhase, type Clock } from "@/lib/format";
import type { CaseEntry, Show, Want } from "@/lib/types";
import { getCaseEntry } from "./case";
import { NotFoundError, ValidationError } from "./errors";
import { firstName } from "./hunt";
import { hallOf, type Hall } from "./hunt-share";
import { getCaseEntries, marketValues, type MarketValue } from "./market";
import { notify } from "./notifications";
import { getShow } from "./shows";
import { anyApart, assertActive } from "./standing";
import { cleanIds, nowIso, placeholders, tx } from "./util";
import { caseMatcher } from "./want-match";
import { deleteWant } from "./wants";

/** Wants in one list. A handful is what a friend keeps in mind. */
export const MAX_ALONG = 5;
/** Lists one person has out for one show, and friends one person looks for there. */
export const MAX_ALONG_LISTS = 3;
/** Tables on a walk that are there for friends alone. The others come in as these are done. */
export const MAX_ONLY_FOR = 5;
/** Cards listed at one table for one want: with two of them in front of you, the rest is easy to see. */
const PER_TABLE = 2;
export const ALONG_LINK_OFF = "This link does not work any more. Ask your friend for a new one";
const CODE = /^[A-Za-z0-9_-]{16}$/;
const HOUR = 3_600_000;
const newCode = () => randomBytes(12).toString("base64url");

/** to_id: nobody has said yes while NULL. quit: a friend had, and is not looking any more. wants: JSON ids. The names: what they are called on each other's phone. */
interface ListRow { id: number; show_id: number; from_id: number; to_id: number | null; code: string; from_name: string; to_name: string; wants: string; quit: number; created_at: string }
/** What the friend said about one card, and what came back: to "got", what became of the want (done, keep). want_id NULL: it was deleted. asked_at '': said without a question. */
interface CardRow {
  id: number; list_id: number; show_card_id: number | null; want_id: number | null; title: string; says: "ask" | "no" | "got"; reply: "" | AlongReply | "done" | "keep"; asked_at: string; said_at: string; replied_at: string;
}
const all = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).all(...params) as T[];
const one = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const run = (sql: string, ...params: (string | number | null)[]) => getDb().prepare(sql).run(...params);
const idsOf = (l: Pick<ListRow, "wants">) => JSON.parse(l.wants) as number[];
const isGone = (e: CaseEntry | null | undefined) => !e || e.status === "sold" || e.status === "traded";

/** What a friend calls them: a person by the first name, a table by the name of the table. */
export function calledBy(userId: number): string {
  const u = one<{ name: string; table: number }>('SELECT name, EXISTS (SELECT 1 FROM show_vendors v WHERE v.user_id = users.id) AS "table" FROM users WHERE id = ?', userId)!;
  return u.table ? u.name.replace(/\s+/g, " ").trim().slice(0, 30) || "Friend" : firstName(u.name);
}
function openShow(showId: number, at: Clock): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  return show;
}
/** The wants of these lists that count at the show now, by id. */
function wantsOf(lists: readonly ListRow[], showId: number): Map<number, Want> {
  const owner = new Map(lists.flatMap((l) => idsOf(l).map((id) => [id, l.from_id] as const)));
  if (!owner.size) return new Map();
  const rows = all<Want>(`SELECT * FROM wants WHERE id IN (${placeholders(owner.size)}) AND paused = 0 AND (show_id IS NULL OR show_id = ?)`, ...owner.keys(), showId);
  return new Map(rows.filter((w) => owner.get(w.id) === w.user_id).map((w) => [w.id, w]));
}
const rowsOf = (lists: readonly ListRow[]) => (lists.length ? all<CardRow>(`SELECT * FROM along_cards WHERE list_id IN (${placeholders(lists.length)}) ORDER BY id`, ...lists.map((l) => l.id)) : []);
const carriedBy = (userId: number, showId: number) => all<ListRow>("SELECT * FROM along_lists WHERE to_id = ? AND show_id = ? ORDER BY id", userId, showId);
const sentBy = (userId: number, showId: number) => all<ListRow>("SELECT * FROM along_lists WHERE from_id = ? AND show_id = ? ORDER BY id", userId, showId);

/** `on`: the want still counts. */
function stateOf(r: CardRow, on: boolean): CarriedState {
  if (r.says !== "ask") return r.says;
  if (!on) return "off";
  return r.reply === "yes" || r.reply === "call" ? r.reply : r.reply === "no" ? "declined" : "asked";
}
/** The friend has one already, and the one at home has not said that they want another. */
const settled = (rows: readonly CardRow[], list: number, want: number) => rows.some((r) => r.list_id === list && r.want_id === want && r.says === "got" && r.reply !== "keep");

// ---------------------------------------------------------------- at home

export interface AlongEntry { id: number; query: string; /** "Graded 8 or better" */ copy: string }
const entry = (w: Want): AlongEntry => ({ id: w.id, query: w.query, copy: copyWords(w) });

/** A link with these wants in it, for one friend. Returns the number of the list. */
export function sendAlong(userId: number, showId: number, wantIds: readonly number[], at: Clock = new Date()): number {
  assertActive(userId);
  const show = openShow(showId, at), ids = cleanIds(wantIds);
  if (!ids.length) throw new ValidationError("Tick the cards your friend should look for");
  if (ids.length > MAX_ALONG) throw new ValidationError(`Pick up to ${MAX_ALONG}: that is what a friend can keep in mind`);
  return tx(() => {
    const own = new Map(all<Want>(`SELECT * FROM wants WHERE user_id = ? AND id IN (${placeholders(ids.length)})`, userId, ...ids).map((w) => [w.id, w]));
    const lists = sentBy(userId, showId).filter((l) => !l.quit), out = new Map(lists.flatMap((l) => idsOf(l).map((id) => [id, l] as const)));
    for (const id of ids) {
      const w = own.get(id);
      if (!w || w.paused) throw new ValidationError("One of these is not on your want list any more, or it is paused. Look at the list again");
      if (w.show_id !== null && w.show_id !== showId) throw new ValidationError(`You look for “${w.query}” only at another show. Change that on your want list, or untick it`);
      const with_ = out.get(id);
      if (with_) throw new ValidationError(`“${w.query}” is ${with_.to_id === null ? "in a link you made" : `with ${with_.to_name}`} for this show already. Two friends could come home with the same card`);
    }
    if (lists.length >= MAX_ALONG_LISTS) throw new ValidationError(`You have ${MAX_ALONG_LISTS} lists out for ${show.name}. Take one back first`);
    // Nobody looks for these any more, and there is nothing left to say about them.
    run(`DELETE FROM along_lists WHERE from_id = ? AND show_id = ? AND quit = 1 AND NOT EXISTS (SELECT 1 FROM along_cards c WHERE c.list_id = along_lists.id AND c.says = 'got' AND c.reply NOT IN ('done','keep'))`, userId, showId);
    return Number(run("INSERT INTO along_lists (show_id, from_id, code, from_name, wants, created_at) VALUES (?, ?, ?, ?, ?, ?)", showId, userId, newCode(), calledBy(userId), JSON.stringify(ids), nowIso()).lastInsertRowid);
  });
}
/** "Take it back": off the friend's walk at once, with everything that was said. */
export function takeBackAlong(userId: number, listId: number): void {
  run("DELETE FROM along_lists WHERE id = ? AND from_id = ?", listId, userId);
}

function ownRow(userId: number, rowId: number): { r: CardRow; l: ListRow } {
  const r = one<CardRow>("SELECT * FROM along_cards WHERE id = ?", rowId), l = r && one<ListRow>("SELECT * FROM along_lists WHERE id = ?", r.list_id);
  if (!r || !l || l.from_id !== userId) throw new NotFoundError("Your friend is not asking about that card any more");
  return { r, l };
}
const friendOf = (l: ListRow) => l.to_name || "Your friend";
const YOU_SAID: Record<AlongReply, string> = { yes: "yes", no: "no, thanks", call: "call me" };

/** The answer to a question. The first one counts, on whichever phone it was given; "" takes it back. */
export function answerAlong(userId: number, rowId: number, reply: AlongReply | "", at: Clock = new Date()): void {
  assertActive(userId);
  if (reply !== "" && !Object.hasOwn(YOU_SAID, reply)) throw new ValidationError("Choose one of the answers");
  tx(() => {
    const { r, l } = ownRow(userId, rowId), who = friendOf(l);
    openShow(l.show_id, at);
    // While this was being typed, the friend went on.
    if (r.says === "got") throw new ValidationError(`${who} has just got it. Give them a call`);
    if (r.says === "no") throw new ValidationError(`${who} has just let this one go`);
    if (r.reply === reply) return;
    if (r.reply !== "" && reply !== "") throw new ValidationError(`You have answered that already: ${YOU_SAID[r.reply as AlongReply]}. Tap “Change my answer” first`);
    if (reply === "yes" && isGone(r.show_card_id === null ? null : getCaseEntry(r.show_card_id))) throw new ValidationError(`This card has just been marked sold. Ask ${who} if they got it`);
    run("UPDATE along_cards SET reply = ?, replied_at = ? WHERE id = ?", reply, reply ? nowIso() : "", rowId);
  });
}
/** They have it: is the want done with (`off`), or do they look for another? Only ever their own doing. */
export function closeAlong(userId: number, rowId: number, off: boolean): void {
  assertActive(userId);
  tx(() => {
    const { r, l } = ownRow(userId, rowId);
    if (r.says !== "got") throw new ValidationError(`${friendOf(l)} has taken that back. Look at the list again`);
    if (r.reply === "done" || r.reply === "keep") return;
    if (off && r.want_id !== null && one("SELECT 1 FROM wants WHERE id = ? AND user_id = ?", r.want_id, userId)) deleteWant(userId, r.want_id);
    run("UPDATE along_cards SET reply = ?, replied_at = ? WHERE id = ?", off ? "done" : "keep", nowIso(), rowId);
  });
}

export interface SentCard { id: number; title: string; state: CarriedState; gone: boolean; want: AlongEntry | null; entry: CaseEntry | null; value: MarketValue | null }
export interface SentList {
  id: number;
  /** Only until a friend has said yes. */
  code: string | null;
  /** "" until then. */
  to: string;
  quit: boolean;
  entries: (AlongEntry & { paused: boolean; /** The friend has one, and is not looking for another. */ got: boolean })[];
  /** Questions without an answer, the oldest first: somebody stands at a table. */
  asked: SentCard[];
  /** Theirs now: is the want done with? */
  got: SentCard[];
  /** Everything else that was said. */
  rest: SentCard[];
}
export interface CarriedList { id: number; name: string; entries: (AlongEntry & { /** On a table at this show now. */ listed: boolean })[]; said: { title: string; card: number; carried: Carried }[] }
export interface AlongView { sent: SentList[]; carrying: CarriedList[] }

/** The page of both. After the show only what a friend got is left, until ./after-show clears up. */
export function getAlong(userId: number, showId: number, at: Clock = new Date()): AlongView {
  const show = getShow(showId);
  if (!show) return { sent: [], carrying: [] };
  const past = showPhase(show, at) === "past";
  const sent = sentBy(userId, showId), carrying = past ? [] : carriedBy(userId, showId), rows = rowsOf([...sent, ...carrying]);
  const own = sent.length ? new Map(all<Want>("SELECT * FROM wants WHERE user_id = ?", userId).map((w) => [w.id, w])) : new Map<number, Want>();
  const on = wantsOf([...sent, ...carrying], showId);
  const entries = new Map(getCaseEntries(rows.flatMap((r) => r.show_card_id ?? [])).map((e) => [e.show_card_id, e]));
  const values = marketValues([...entries.values()].map((e) => e.id));
  const find = carrying.length ? hallOf(showId).find : null;
  const card = (r: CardRow): SentCard => {
    const e = entries.get(r.show_card_id ?? 0) ?? null, w = own.get(r.want_id ?? 0);
    return { id: r.id, title: e ? cardTitle(e) : r.title, state: stateOf(r, on.has(r.want_id ?? 0)), gone: isGone(e), want: w ? entry(w) : null, entry: e, value: (e && values[e.id]) ?? null };
  };
  return {
    sent: sent.map((l): SentList => {
      const mine = rows.filter((r) => r.list_id === l.id), waits = (r: CardRow) => r.says === "got" && r.reply !== "done" && r.reply !== "keep";
      const asked = past ? [] : mine.filter((r) => stateOf(r, on.has(r.want_id ?? 0)) === "asked"), got = mine.filter(waits);
      return {
        id: l.id, code: l.to_id === null && !l.quit && !past ? l.code : null, to: l.to_name, quit: l.quit === 1,
        entries: idsOf(l).flatMap((id) => { const w = own.get(id); return w ? [{ ...entry(w), paused: !on.has(id), got: settled(mine, l.id, id) }] : []; }),
        asked: asked.map(card), got: got.map(card), rest: past ? [] : mine.filter((r) => !asked.includes(r) && !got.includes(r)).map(card),
      };
    }).filter((l) => !past || l.got.length),
    carrying: carrying.map((l): CarriedList => ({
      id: l.id, name: l.from_name,
      entries: idsOf(l).flatMap((id) => { const w = on.get(id); return w && !settled(rows, l.id, id) ? [{ ...entry(w), listed: Boolean(find?.(w).some((c) => c.owner_id !== userId)) }] : []; }),
      said: rows.filter((r) => r.list_id === l.id).map((r) => ({ title: r.title, card: r.show_card_id ?? 0, carried: carried(l, r, on.get(r.want_id ?? 0), isGone(entries.get(r.show_card_id ?? 0))) })),
    })),
  };
}
const carried = (l: ListRow, r: CardRow, w: Want | undefined, gone: boolean): Carried => ({ list: l.id, row: r.id, name: l.from_name, want: w?.query ?? "", state: stateOf(r, w !== undefined), gone });

export interface AlongNote { slug: string; show: string; to: string; quit: boolean; wants: number; /** Questions, and cards a friend got. */ waiting: number }
/** For the want list: what is out, and whether something waits for a word. */
export function alongNotes(userId: number, at: Clock = new Date()): AlongNote[] {
  const lists = all<ListRow>("SELECT * FROM along_lists WHERE from_id = ? ORDER BY id", userId), rows = rowsOf(lists);
  return lists.flatMap((l) => {
    const show = getShow(l.show_id);
    if (!show) return [];
    const past = showPhase(show, at) === "past", on = wantsOf([l], show.id);
    const waiting = rows.filter((r) => r.list_id === l.id && (r.says === "got" ? r.reply !== "done" && r.reply !== "keep" : !past && stateOf(r, on.has(r.want_id ?? 0)) === "asked")).length;
    return past && !waiting ? [] : [{ slug: show.slug, show: show.name, to: l.to_name, quit: l.quit === 1, wants: idsOf(l).length, waiting }];
  });
}
/** Moves with everything either side can tap: what both phones ask for every few seconds. */
export function alongNews(userId: number, showId: number): string {
  const lists = [...sentBy(userId, showId), ...carriedBy(userId, showId)];
  return [...lists.map((l) => `${l.id}${l.to_id === null ? "" : "+"}`), ...rowsOf(lists).map((r) => `${r.id}${r.says[0]}${r.reply}`)].join(".");
}

// ---------------------------------------------------------------- the friend

/** The list behind a link, when this person may say yes to it. */
function behind(userId: number, showId: number, code: string): ListRow | null {
  if (!CODE.test(code)) return null;
  const l = one<ListRow>("SELECT * FROM along_lists WHERE code = ? AND show_id = ? AND to_id IS NULL AND quit = 0", code, showId);
  return !l || l.from_id === userId || anyApart([userId, l.from_id]) ? null : l;
}
/** What the link shows before a yes. Null: it does not work, for whatever reason. */
export function peekAlong(userId: number, showId: number, code: string, at: Clock = new Date()): { name: string; entries: AlongEntry[] } | null {
  const show = getShow(showId), l = show && showPhase(show, at) !== "past" ? behind(userId, showId, code) : null;
  if (!l) return null;
  const on = wantsOf([l], showId), entries = idsOf(l).flatMap((id) => { const w = on.get(id); return w ? [entry(w)] : []; });
  return entries.length ? { name: l.from_name, entries } : null;
}
/** Is this their own list, or one they have said yes to? Then the page is what the link is for. */
export function knowsAlong(userId: number, showId: number, code: string): boolean {
  return CODE.test(code) && one("SELECT 1 FROM along_lists WHERE code = ? AND show_id = ? AND (from_id = ? OR to_id = ?)", code, showId, userId, userId) !== undefined;
}
export function carryAlong(userId: number, showId: number, code: string, at: Clock = new Date()): void {
  assertActive(userId);
  openShow(showId, at);
  tx(() => {
    // Tapped twice.
    if (one("SELECT 1 FROM along_lists WHERE code = ? AND to_id = ?", code, userId)) return;
    const l = behind(userId, showId, code);
    if (!l) throw new NotFoundError(ALONG_LINK_OFF);
    if (carriedBy(userId, showId).length >= MAX_ALONG_LISTS) throw new ValidationError(`You look for ${MAX_ALONG_LISTS} friends at this show already. That is plenty for one walk`);
    run("UPDATE along_lists SET to_id = ?, to_name = ? WHERE id = ? AND to_id IS NULL", userId, calledBy(userId), l.id);
  });
}
/** The friend is out of it. What they got stays until the one at home has seen it, without a name. The link stays dead: another friend gets another list. */
function letGo(l: ListRow): void {
  run("DELETE FROM along_cards WHERE list_id = ? AND says <> 'got'", l.id);
  run("UPDATE along_lists SET to_id = NULL, to_name = '', quit = 1, code = ? WHERE id = ?", newCode(), l.id);
}
/** "Stop looking for Casey". */
export function quitAlong(userId: number, listId: number): void {
  tx(() => { for (const l of all<ListRow>("SELECT * FROM along_lists WHERE id = ? AND to_id = ?", listId, userId)) letGo(l); });
}

/** One tap at the table. The same tap again changes nothing, so a phone without signal can send it until it gets through. */
export function tellAlong(userId: number, tell: Tell, at: Clock = new Date()): void {
  assertActive(userId);
  if (!["ask", "no", "got", "undo"].includes(tell.says)) throw new ValidationError("Choose what happened");
  const l = one<ListRow>("SELECT * FROM along_lists WHERE id = ? AND to_id = ?", tell.list, userId);
  if (!l) throw new NotFoundError("Your friend has taken this list back");
  const show = openShow(l.show_id, at), who = l.from_name;
  if (showPhase(show, at) !== "live") throw new ValidationError("The show has not started yet");
  const question = tx((): { id: number; title: string; key: string } | null => {
    const r = one<CardRow>("SELECT * FROM along_cards WHERE list_id = ? AND (id = ? OR show_card_id = ?) ORDER BY id = ? DESC LIMIT 1", l.id, tell.row, tell.card, tell.row);
    const now = nowIso();
    if (tell.says === "undo") {
      if (!r) return null;
      if (r.reply === "done" || r.reply === "keep") throw new ValidationError(`${who} has seen that you got it. Tell them yourself`);
      // Back to the question, when there was one.
      if (r.says === "ask" || !r.asked_at) run("DELETE FROM along_cards WHERE id = ?", r.id);
      else run("UPDATE along_cards SET says = 'ask', said_at = ? WHERE id = ?", now, r.id);
      return null;
    }
    if (r?.says === tell.says) return null;
    if (r) {
      if (r.reply === "done" || r.reply === "keep") throw new ValidationError(`${who} has seen that you got it. Tell them yourself`);
      if (r.says === "ask" && r.reply === "no" && tell.says === "got") throw new ValidationError(`${who} has just said: no, thanks`);
      if (tell.says !== "ask") { run("UPDATE along_cards SET says = ?, said_at = ? WHERE id = ?", tell.says, now, r.id); return null; }
    }
    const e = getCaseEntry(r?.show_card_id ?? tell.card);
    if (!e || e.show_id !== show.id) throw new NotFoundError("That card is not in a case any more");
    if (tell.says === "ask" && isGone(e)) throw new ValidationError("That card has just been marked sold");
    if (r) {
      run("UPDATE along_cards SET says = 'ask', reply = '', replied_at = '', asked_at = ?, said_at = ? WHERE id = ?", now, now, r.id);
      return { id: r.id, title: cardTitle(e), key: `${l.id}:${e.show_card_id}` };
    }
    const match = caseMatcher([{ card_id: e.id, owner_id: e.vendor_id, grader: e.grader, grade: e.grade }]), on = wantsOf([l], show.id);
    const want = idsOf(l).find((id) => on.has(id) && match(on.get(id)!).length);
    if (want === undefined || e.vendor_id === userId) throw new ValidationError(`${who} is not looking for this card any more`);
    const id = Number(run(
      "INSERT INTO along_cards (list_id, show_card_id, want_id, title, says, asked_at, said_at) VALUES (?, ?, ?, ?, ?, ?, ?)", l.id, e.show_card_id, want, cardTitle(e), tell.says, tell.says === "ask" ? now : "", now,
    ).lastInsertRowid);
    return tell.says === "ask" ? { id, title: cardTitle(e), key: `${l.id}:${e.show_card_id}` } : null;
  });
  // Once for each card, however often it is asked and taken back.
  if (question) {
    notify(l.from_id, {
      kind: "along", href: `/shows/${show.slug}/along#q${question.id}`, dedupeKey: `along:${question.key}`,
      text: `${friendOf(l)} found ${question.title} at ${show.name} and has it in front of them. Do you want it?`,
    });
  }
}

// ---------------------------------------------------------------- on the friend's walk

export interface Load {
  /** Show card -> whom it is for. `since`: when an answer came, which is worth going back for. */
  cards: Map<number, { for: Carried[]; since: string; vendor: number }>;
  names: string[];
  /** Tables with something for them that are not on the walk yet. */
  more: number;
}
/** What somebody carries for friends. `own`: what is on their list already, and the tables they go to. Null, and not a row read, for everybody else. */
export function carriedOn(userId: number, show: Show, hall: () => Hall, own: { cards: ReadonlySet<number>; tables: ReadonlySet<number> }, isDone: (card: number, since: string) => boolean): Load | null {
  const lists = carriedBy(userId, show.id);
  if (!lists.length) return null;
  const rows = rowsOf(lists), on = wantsOf(lists, show.id);
  const out: Load = { cards: new Map(), names: [], more: 0 }, tables = new Set(own.tables);
  let room = MAX_ONLY_FOR;
  const put = (card: number, vendor: number, c: Carried, since = "") => {
    const have = out.cards.get(card) ?? { for: [], since: "", vendor };
    have.for.push(c);
    if (since > have.since) have.since = since;
    out.cards.set(card, have);
  };
  // What has been said about a card stays on the list until they are done at the table, and comes back with an answer.
  const entries = new Map(getCaseEntries(rows.flatMap((r) => r.show_card_id ?? [])).map((e) => [e.show_card_id, e]));
  for (const r of rows) {
    const e = entries.get(r.show_card_id ?? 0), l = lists.find((x) => x.id === r.list_id)!;
    if (!e || e.vendor_id === userId || e.location === "off_site") continue;
    const c = carried(l, r, on.get(r.want_id ?? 0), isGone(e)), since = c.state === "yes" || c.state === "call" ? r.replied_at : "";
    if (isDone(e.show_card_id, since)) continue;
    const closed = c.state !== "asked" && !since;
    if (closed && Date.now() - Date.parse(r.replied_at > r.said_at ? r.replied_at : r.said_at) > HOUR) continue;
    put(e.show_card_id, e.show_vendor_id, c, since);
    if (!tables.has(e.show_vendor_id)) { tables.add(e.show_vendor_id); room--; }
  }
  // Each want's cards by table, the first listed first, so that a new one joins at the end and moves nothing.
  const byWant = lists.flatMap((l) => idsOf(l).flatMap((id) => {
    const w = on.get(id);
    if (!w || settled(rows, l.id, id)) return [];
    const at = new Map<number, number[]>();
    for (const c of hall().find(w)) {
      if (c.owner_id === userId || (c.status !== "available" && !own.cards.has(c.id)) || isDone(c.id, "")) continue;
      if (rows.some((r) => r.list_id === l.id && r.show_card_id === c.id)) continue;
      at.set(c.show_vendor_id, [...(at.get(c.show_vendor_id) ?? []), c.id]);
    }
    return [{ l, w, at }];
  }));
  const waiting = byWant.map(({ at }) => [...at.keys()].filter((v) => !tables.has(v)));
  // One table for each want in turn: five tables with the same card are no use while another card waits.
  for (let k = 0; room > 0 && waiting.some((t) => t.length > k); k++) {
    for (const t of waiting) if (room > 0 && t[k] !== undefined && !tables.has(t[k])) { tables.add(t[k]); room--; }
  }
  out.more = new Set(waiting.flat().filter((v) => !tables.has(v))).size;
  for (const { l, w, at } of byWant) {
    for (const [v, cards] of at) if (tables.has(v)) for (const id of cards.slice(0, PER_TABLE)) put(id, v, { list: l.id, row: 0, name: l.from_name, want: w.query, state: "look", gone: false });
  }
  out.names = [...new Set(lists.filter((l) => idsOf(l).some((id) => on.has(id) && !settled(rows, l.id, id)) || rows.some((r) => r.list_id === l.id)).map((l) => l.from_name))];
  return out;
}

// ---------------------------------------------------------------- what others call

/** A want is deleted: its number may be the next one's, and nobody was sent that one. For ./wants. */
export function unsendWant(userId: number, wantId: number): void {
  for (const l of all<ListRow>("SELECT * FROM along_lists WHERE from_id = ?", userId)) {
    const ids = idsOf(l);
    if (!ids.includes(wantId)) continue;
    run("UPDATE along_lists SET wants = ? WHERE id = ?", JSON.stringify(ids.filter((id) => id !== wantId)), l.id);
    run("UPDATE along_cards SET want_id = NULL WHERE list_id = ? AND want_id = ?", l.id, wantId);
  }
}
/** A block, or an account that is paused or deleted (./ending). Theirs are taken back, and they stop looking: what a change of mind looks like. */
export function partAlong(userId: number, withId?: number): void {
  const apart = (other: number | null) => withId === undefined || other === withId;
  tx(() => {
    for (const l of all<ListRow>("SELECT * FROM along_lists WHERE from_id = ?", userId)) if (apart(l.to_id)) takeBackAlong(userId, l.id);
    for (const l of all<ListRow>("SELECT * FROM along_lists WHERE to_id = ?", userId)) if (apart(l.from_id)) letGo(l);
  });
}
/** A list is for one show. Two days after it, nothing is left. */
export function sweepAlong(at: Clock = new Date()): void {
  const over = new Date((at instanceof Date ? at.getTime() : Date.parse(at)) - 48 * HOUR).toISOString().slice(0, 10);
  run("DELETE FROM along_lists WHERE show_id IN (SELECT id FROM shows WHERE ends_on < ?)", over);
}
