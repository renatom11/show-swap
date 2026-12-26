// "The ones that got away": when a show has closed for good, the few cards one person came close to and went home without, and what can
// be done about each. Worked out each time from what they did there; nothing is stored for it but their one alert. Card pages they
// opened (card_looks) are not used.
//
// What is said about a card comes from public cases and the public list of who has signed up for a show, never from the vendor's
// collection: "not marked sold" is what the case says. Whether they still have it is not known here, and not hinted at.
import { isLooked } from "@/lib/best/look";
import { kindOf, relation, type PrintedCard } from "@/lib/best/printing";
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { CLOSE, awayText, type Close, type Now, type Where } from "@/lib/got-away/words";
import type { Card, CaseEntry, Show, Want } from "@/lib/types";
import { tellMe } from "./asks";
import { myLooks } from "./best";
import { getCaseEntries } from "./case";
import { sameCardKey } from "./demand";
import { NotFoundError } from "./errors";
import { doorsNow } from "./hours";
import { notify, rowKey } from "./notifications";
import { getShow } from "./shows";
import { SIGHTING_DAYS, askFromSighting, comingUp, type ComingShow } from "./sightings";
import { FEWEST_PEOPLE, counted } from "./small-groups";
import { assertActive, closedTo } from "./standing";
import { showTodaySql } from "./util";
import { caseMatcher, wantMatcher } from "./want-match";
import { MAX_WANT_LENGTH, isVagueWant, openCards } from "./wants";
import { showPlans } from "./worth";

/** A handful. The surest signs first. */
export const MAX_AWAY = 5;
/** Vendor: cards named after the show. */
const MAX_CLOSE = 3;
/** The show's page mentions it for this long after the last day. */
export const AWAY_DAYS = 30;
/** The one alert goes out in the days right after the show, or not at all. */
const ALERT_DAYS = 4;
const MAX_ALERTS = 200;
const DAY_MS = 86_400_000;
const daysBefore = (at: Clock, days: number) => new Date((at instanceof Date ? at : new Date(at)).getTime() - days * DAY_MS).toISOString().slice(0, 10);

/** Over, or the last day's doors have closed. When nobody has said when they close, the day has to be over. */
export function closedForGood(show: Show, at: Clock = new Date()): boolean {
  const phase = showPhase(show, at);
  if (phase !== "live") return phase === "past";
  return showToday(show.timezone, at) === show.ends_on && doorsNow(show, at)?.state === "closed";
}

// ---------------------------------------------------------------- what they came close to

/** Show card -> the surest sign that they wanted it. */
function signs(userId: number, showId: number): Map<number, Close> {
  const db = getDb(), out = new Map<number, Close>();
  const add = (id: number, how: Close) => {
    const had = out.get(id);
    if (!had || CLOSE.indexOf(how) < CLOSE.indexOf(had)) out.set(id, how);
  };
  const HERE = "JOIN show_cards sc ON sc.id = x.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id";
  const all = <T extends { id: number }>(sql: string) => db.prepare(sql).all(userId, showId) as T[];
  for (const r of all<{ id: number; status: string; outcome: string }>(`SELECT sc.id AS id, x.status AS status, x.outcome AS outcome FROM reservations x ${HERE} WHERE x.requester_id = ? AND sv.show_id = ?`)) {
    if (r.status !== "completed") add(r.id, ({ confirmed: "held", pending: "unanswered", declined: "refused" } as Record<string, Close>)[r.status] ?? "off");
    // With '' the vendor did not say how it ended. A card that has gone since may well be theirs: `got` sorts that out.
    else if (r.outcome === "available" || !r.outcome) add(r.id, "came");
  }
  for (const r of all("SELECT c.show_card_id AS id FROM trades t JOIN trade_cards c ON c.trade_id = t.id WHERE t.attendee_id = ? AND t.show_id = ? AND t.status <> 'completed' AND c.side = 'vendor' AND c.show_card_id IS NOT NULL")) add(r.id, "trade");
  for (const r of all(`SELECT sc.id AS id FROM threads x ${HERE} WHERE x.starter_id = ? AND sv.show_id = ? AND EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = x.id AND m.sender_id = x.starter_id)`)) add(r.id, "message");
  for (const r of all("SELECT show_card_id AS id FROM eyes_requests WHERE asker_id = ? AND show_id = ? AND show_card_id IS NOT NULL")) add(r.id, "eyes");
  for (const r of all(`SELECT sc.id AS id FROM bring_requests x ${HERE} WHERE x.user_id = ? AND sv.show_id = ?`)) add(r.id, "bring");
  const looks = myLooks(userId, showId);
  for (const [id, look] of Object.entries(looks)) if (isLooked(look) && look.eye !== 3) add(Number(id), "compared");
  for (const r of all<{ id: number; saved_at: string | null }>(`SELECT sc.id AS id, x.saved_at AS saved_at FROM walk_cards x ${HERE} WHERE x.user_id = ? AND sv.show_id = ? AND (x.saved_at IS NOT NULL OR x.done_at IS NOT NULL)`)) add(r.id, r.saved_at ? "saved" : "walk");
  // What their route showed, from their want list and their sets. It keeps only a number, which another card may have by now.
  for (const r of all(`SELECT sc.id AS id FROM walk_seen x ${HERE} JOIN cards c ON c.id = sc.card_id WHERE x.user_id = ? AND sv.show_id = ? AND sv.id = x.show_vendor_id
       AND x.title = CASE WHEN c.set_name = '' THEN c.name ELSE c.name || ' ' || c.set_name END`)) add(r.id, "walk");
  // Theirs now: that got away from nobody.
  for (const r of all("SELECT show_card_id AS id FROM bought WHERE user_id = ? AND show_id = ?")) out.delete(r.id);
  // "Not for me" is no card that got away, unless they did more about it than walk by.
  for (const [id, look] of Object.entries(looks)) if (look.eye === 3 && !look.off && CLOSE.indexOf(out.get(Number(id)) ?? "held") > CLOSE.indexOf("bring")) out.delete(Number(id));
  return out;
}

type Known = PrintedCard & Pick<Card, "set_name" | "card_number" | "variant">;
const COLUMNS = ["name", "category", "set_name", "card_number", "year", "variant", "condition", "grader", "grade", "cert_number"];
const same = (a: Known, b: Known) => relation(a, b) === "same" || sameCardKey(a) === sameCardKey(b);

/** What this person has got, by any way ShowSwap knows of: show cards, the vendors' cards, and what is in their own collection since the show. */
function got(userId: number, show: Show, close: readonly CaseEntry[]): (e: CaseEntry) => boolean {
  const db = getDb();
  const rows = (sql: string, ...params: (number | string)[]) => db.prepare(sql).all(...params) as { sc: number | null; card: number | null }[];
  const deals = [
    ...rows("SELECT r.show_card_id AS sc, sc.card_id AS card FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id WHERE r.requester_id = ? AND r.status = 'completed' AND (r.outcome IN ('sold','traded') OR (r.outcome = '' AND sc.status IN ('sold','traded')))", userId),
    ...rows(`SELECT c.show_card_id AS sc, c.card_id AS card FROM trades t JOIN trade_cards c ON c.trade_id = t.id WHERE t.attendee_id = ? AND t.status = 'completed' AND c.side = 'vendor'
             AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.id = c.reservation_id AND r.outcome = 'available')`, userId),
    ...rows(`SELECT g.show_card_id AS sc, g.card_id AS card FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.receiver_id = ? AND l.status = 'done'
             AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.id = g.reservation_id AND r.outcome = 'available')`, userId),
    ...rows("SELECT show_card_id AS sc, card_id AS card FROM handovers WHERE to_id = ? AND status = 'done'", userId),
  ];
  const entries = new Set(deals.map((d) => d.sc)), cards = new Set(deals.map((d) => d.card));
  // One of several copies: what they looked at is the line it came from (./copies.ts).
  if (cards.size) for (const c of db.prepare("SELECT copy_of AS id FROM cards WHERE copy_of IS NOT NULL AND id IN (SELECT value FROM json_each(?))").all(JSON.stringify([...cards])) as { id: number }[]) cards.add(c.id);
  // Another copy of the same card, or one bought for cash and added by hand. New cards have higher numbers, so this does not go through a whole collection.
  const first = Math.min(...close.map((e) => e.id));
  // On the show's own clock: its first morning can still be the day before in Greenwich.
  const since = (db.prepare(`SELECT ${COLUMNS.join(", ")}, created_at FROM cards WHERE owner_id = ? AND id > ? AND created_at >= ?`).all(userId, first, daysBefore(show.starts_on, 1)) as (Known & { created_at: string })[])
    .filter((c) => showToday(show.timezone, c.created_at) >= show.starts_on);
  const mine = close.filter((e) => entries.has(e.show_card_id) || cards.has(e.id));
  return (e) => mine.some((m) => m === e || same(m, e)) || since.some((c) => relation(c, e) !== null || sameCardKey(c) === sameCardKey(e));
}

/** The cards, the surest first, whatever has become of them. Never more than MAX_AWAY. */
function closeTo(userId: number, show: Show): { entry: CaseEntry; did: Close }[] {
  const did = signs(userId, show.id);
  if (!did.size) return [];
  const closed = closedTo(userId);
  const entries = getCaseEntries([...did.keys()]).filter((e) => e.show_id === show.id && e.vendor_id !== userId && e.intent !== "pc" && !closed.has(e.vendor_id));
  if (!entries.length) return [];
  const has = got(userId, show, entries);
  const out: { entry: CaseEntry; did: Close }[] = [];
  for (const entry of entries.sort((a, b) => CLOSE.indexOf(did.get(a.show_card_id)!) - CLOSE.indexOf(did.get(b.show_card_id)!) || a.show_card_id - b.show_card_id)) {
    if (out.length === MAX_AWAY) break;
    // Three copies of one card on a walk are one card that got away.
    if (!has(entry) && !out.some((o) => kindOf(o.entry) === kindOf(entry) && same(o.entry, entry))) out.push({ entry, did: did.get(entry.show_card_id)! });
  }
  return out;
}

/** For the line on the show's page: how many there are, or 0 when it is too early or too long ago. */
export function countAway(userId: number, show: Show, at: Clock = new Date()): number {
  return closedForGood(show, at) && show.ends_on >= daysBefore(at, AWAY_DAYS) ? closeTo(userId, show).length : 0;
}

// ---------------------------------------------------------------- what can be done about it

export type AwayStep =
  | { do: "open"; href: string; label: string }
  /** `asked`: the want it hangs on, and it can be taken back. */
  | { do: "ask"; show_id: number; asked: number | null }
  /** `covered`: the entry on their want list that will tell them. */
  | { do: "tell"; covered: string };
export interface Away { card: CaseEntry; text: string; gone: boolean; step: AwayStep }

/** What to put on a want list for this card: the narrowest words that find it. */
function wordsFor(card: Pick<Card, "name" | "set_name" | "card_number" | "grader" | "grade">, text: string): string {
  const find = wantMatcher([{ owner_id: 0, text, grader: card.grader, grade: card.grade }]);
  const tries = [[card.name, card.set_name, card.card_number], [card.name, card.card_number], [card.name, card.set_name], [card.name]].map((w) => w.filter(Boolean).join(" ").replace(/\s+/g, " ").trim());
  return tries.find((query) => query.length <= MAX_WANT_LENGTH && !isVagueWant(query) && find({ user_id: -1, query, form: "any", min_grade: null }).length) ?? "";
}
const textsOf = (cardIds: readonly number[]) => new Map((getDb().prepare("SELECT card_id AS id, text FROM card_search WHERE card_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(cardIds)) as { id: number; text: string }[]).map((r) => [r.id, r.text]));
const activeWants = (userId: number) => getDb().prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND show_id IS NULL ORDER BY id").all(userId) as Want[];
const where = (s: Pick<Show, "name" | "city" | "starts_on" | "ends_on" | "timezone">, at: Clock): Where => ({ name: s.name, city: s.city, starts_on: s.starts_on, ends_on: s.ends_on, live: showPhase(s, at) === "live" });
const upcoming = (s: ComingShow): Where => ({ name: s.name, city: s.city, starts_on: s.starts_on, ends_on: s.ends_on, live: false });

/** The cards that got away from one person at one show that has closed for good. */
export function gotAway(userId: number, show: Show, at: Clock = new Date()): Away[] {
  const close = closedForGood(show, at) ? closeTo(userId, show) : [];
  if (!close.length) return [];
  const db = getDb(), closed = closedTo(userId), plans = showPlans(userId);
  const cards = close.map((c) => c.entry), ids = JSON.stringify(cards.map((c) => c.id));
  const today = showTodaySql(at);
  const listed = db.prepare(
    `SELECT sc.id AS id, sc.card_id AS card, sc.location AS location, sc.status AS status, s.slug AS slug, s.id AS show_id, s.name AS name, s.city AS city, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone,
            EXISTS (SELECT 1 FROM bring_requests b WHERE b.show_card_id = sc.id AND b.user_id = ? AND b.status IN ('waiting','coming')) AS brought
     FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
     WHERE sc.card_id IN (SELECT value FROM json_each(?)) AND s.id <> ? AND s.ends_on >= ${today.sql} AND sv.removed_at = '' AND s.removed_at = '' AND sc.status IN ('available','reserved') ORDER BY s.starts_on, s.id`,
  ).all(userId, ids, show.id, ...today.params) as (Where & { id: number; card: number; location: string; status: string; slug: string; show_id: number; timezone: string; brought: number })[];
  const coming = comingUp(cards.map((c) => c.vendor_id), at);
  const on = db.prepare(`SELECT sv.user_id AS vendor, s.name AS name, s.city AS city, s.starts_on AS starts_on, s.ends_on AS ends_on FROM show_vendors sv JOIN shows s ON s.id = sv.show_id
     WHERE sv.user_id IN (SELECT value FROM json_each(?)) AND s.id <> ? AND sv.removed_at = '' AND s.removed_at = '' AND s.starts_on <= ${today.sql} AND s.ends_on >= ${today.sql} ORDER BY s.id`)
    .all(JSON.stringify(cards.map((c) => c.vendor_id)), show.id, ...today.params, ...today.params) as (Omit<Where, "live"> & { vendor: number })[];
  // The rule of a sighting: a card that was marked as staying home was not seen there, unless that came with packing up.
  const packed = new Set((db.prepare("SELECT show_card_id AS id FROM pack_marks WHERE back_day <> '' AND show_card_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(cards.map((c) => c.show_card_id))) as { id: number }[]).map((r) => r.id));
  const asks = db.prepare("SELECT want_id, card_id, show_id FROM sighting_asks WHERE user_id = ?").all(userId) as { want_id: number; card_id: number; show_id: number }[];
  const recent = show.ends_on >= daysBefore(at, SIGHTING_DAYS);
  const wants = activeWants(userId), texts = textsOf(cards.map((c) => c.id));
  const words = new Map(cards.map((c) => [c.id, wordsFor(c, texts.get(c.id) ?? "")]));

  const others = openCards([...words.values()].filter(Boolean).map((query) => ({ query })), at);
  const find = caseMatcher(others);
  /** The same card in a case at a show that is on or to come: another copy of this vendor's before anybody else's. */
  const elsewhere = (card: CaseEntry, theirs = false): { show: Show; entry: CaseEntry } | null => {
    const query = words.get(card.id);
    if (!query) return null;
    const hits = find({ user_id: userId, query, form: "any", min_grade: null }).filter((c) => c.card_id !== card.id && c.show_id !== show.id && !closed.has(c.owner_id) && plans.get(c.show_id) !== "far" && (!theirs || c.owner_id === card.vendor_id))
      .sort((a, b) => Number(b.owner_id === card.vendor_id) - Number(a.owner_id === card.vendor_id));
    const entry = getCaseEntries(hits.slice(0, 20).map((c) => c.show_card_id)).find((e) => e.intent !== "pc" && e.location !== "off_site" && e.status === "available" && kindOf(e) === kindOf(card) && same(e, card));
    const there = entry && getShow(entry.show_id);
    return there ? { show: there, entry: entry! } : null;
  };

  return close.map(({ entry: card, did }): Away => {
    const gone = card.status === "sold" || card.status === "traded";
    const say = (now: Now, other: (Where & { vendor: string }) | null, step: AwayStep): Away => ({ card, gone, text: awayText(did, now, card.vendor_name, other), step });
    if (!gone) {
      const own = listed.filter((l) => l.card === card.id && plans.get(l.show_id) !== "far");
      const there = own.find((l) => plans.get(l.show_id) === "going") ?? own[0];
      if (there) {
        const home = there.location === "off_site", href = `/shows/${there.slug}/cards/${there.id}`;
        return say({ is: "listed", show: where(there, at), home, held: there.status === "reserved" }, null,
          { do: "open", href: home ? `${href}#bring` : href, label: !home ? `See it at ${there.name}` : there.brought ? "You asked them to bring it" : "Ask them to bring it" });
      }
      const next = (coming.get(card.vendor_id) ?? []), near = next.filter((s) => plans.get(s.id) !== "far");
      const asked = asks.find((a) => a.card_id === card.id && near.some((s) => s.id === a.show_id));
      const to = near.find((s) => s.id === asked?.show_id) ?? near.find((s) => plans.get(s.id) === "going") ?? near[0];
      const copy = elsewhere(card, true);
      if (copy) return see(copy, { is: "quiet", on: null, far: false });
      if (to && words.get(card.id) && recent && (card.location !== "off_site" || packed.has(card.show_card_id))) {
        return say({ is: "coming", show: upcoming(to) }, null, { do: "ask", show_id: to.id, asked: asked?.want_id ?? null });
      }
      if (to) return rest({ is: "coming", show: upcoming(to) });
      const here = on.find((s) => s.vendor === card.vendor_id);
      return rest({ is: "quiet", on: here ? { ...here, live: true } : null, far: next.length > 0 });
    }
    return rest({ is: "gone", how: card.status as "sold" | "traded" });

    function see({ show: s, entry }: NonNullable<ReturnType<typeof elsewhere>>, now: Now): Away {
      return say(now, { ...where(s, at), vendor: entry.vendor_name }, { do: "open", href: `/shows/${s.slug}/cards/${entry.show_card_id}`, label: `See it at ${s.name}` });
    }
    function rest(now: Now): Away {
      const other = now.is === "coming" ? null : elsewhere(card);
      if (other) return see(other, now);
      const text = texts.get(card.id) ?? "", self = wantMatcher([{ card_id: card.id, owner_id: card.owner_id, text, grader: card.grader, grade: card.grade }]);
      return say(now, null, { do: "tell", covered: wants.find((w) => self(w).length)?.query ?? "" });
    }
  });
}

/** The card, as long as anybody may read about it, and the words that find it. */
function open(userId: number, showCardId: number): { card: CaseEntry; query: string; text: string } {
  const [card] = getCaseEntries([showCardId]);
  if (!card || card.intent === "pc" || card.vendor_id === userId || closedTo(userId).has(card.vendor_id)) throw new NotFoundError("That card is not on ShowSwap any more");
  const text = textsOf([card.id]).get(card.id) ?? "", query = wordsFor(card, text);
  return { card, query: query || card.name, text };
}

/** An entry on their want list, which is what tells them when a vendor puts one out. */
export function tellOfAnother(userId: number, showCardId: number): Want {
  return tellMe(userId, open(userId, showCardId).query, null);
}

/** Ask the vendor to bring it to a show they are signed up for: a sighting's question (./sightings), which hangs on a want. */
export function askToBring(userId: number, showCardId: number, showId: number, at: Clock = new Date()): void {
  assertActive(userId);
  const { card, text } = open(userId, showCardId);
  const db = getDb(), self = wantMatcher([{ card_id: card.id, owner_id: card.owner_id, text, grader: card.grader, grade: card.grade }]);
  // One question per want, vendor and show. A want that has asked this vendor for another card leaves this one to a want of its own.
  const busy = new Set((db.prepare("SELECT want_id AS id FROM sighting_asks WHERE user_id = ? AND vendor_id = ? AND show_id = ? AND card_id <> ?").all(userId, card.vendor_id, showId, card.id) as { id: number }[]).map((r) => r.id));
  const want = activeWants(userId).find((w) => !busy.has(w.id) && self(w).length) ?? tellOfAnother(userId, showCardId);
  askFromSighting(userId, want.id, showCardId, showId, at);
}

// ---------------------------------------------------------------- the vendor's line

export interface CloseCall { name: string; people: number }
/**
 * After a show: this vendor's cards that are not marked sold and that at least FEWEST_PEOPLE people held, asked about, offered a trade for
 * or put on their walk. Numbers only. Copies somebody compared are left out: that page says no vendor hears of it.
 */
export function closeCalls(vendorId: number, show: Show, showVendorId: number, at: Clock = new Date()): CloseCall[] {
  if (!closedForGood(show, at)) return [];
  const db = getDb(), people = new Map<number, Set<number>>();
  const add = (sql: string) => {
    for (const r of db.prepare(sql).all(showVendorId) as { id: number; who: number }[]) people.set(r.id, (people.get(r.id) ?? new Set()).add(r.who));
  };
  const from = (table: string, who: string, and = "") =>
    add(`SELECT sc.id AS id, x.${who} AS who FROM show_cards sc JOIN ${table} x ON x.show_card_id = sc.id WHERE sc.show_vendor_id = ? AND sc.status IN ('available','reserved')${and}`);
  from("reservations", "requester_id", " AND x.outcome NOT IN ('sold','traded')");
  from("walk_cards", "user_id", " AND (x.saved_at IS NOT NULL OR x.done_at IS NOT NULL)");
  from("threads", "starter_id", " AND EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = x.id AND m.sender_id = x.starter_id)");
  from("eyes_requests", "asker_id");
  from("bring_requests", "user_id");
  add("SELECT sc.id AS id, t.attendee_id AS who FROM show_cards sc JOIN trade_cards x ON x.show_card_id = sc.id JOIN trades t ON t.id = x.trade_id WHERE sc.show_vendor_id = ? AND sc.status IN ('available','reserved') AND x.side = 'vendor' AND t.status <> 'completed'");
  const closed = closedTo(vendorId);
  const sums = [...people].flatMap(([id, who]) => {
    const n = who.size < FEWEST_PEOPLE ? 0 : counted(vendorId, [...who].filter((p) => p !== vendorId && !closed.has(p))).size;
    return n >= FEWEST_PEOPLE ? [{ id, n }] : [];
  }).sort((a, b) => b.n - a.n || a.id - b.id);
  const cards = new Map(getCaseEntries(sums.map((s) => s.id)).map((e) => [e.show_card_id, e]));
  return sums.flatMap(({ id, n }) => { const e = cards.get(id); return e && e.intent !== "pc" ? [{ name: e.name, people: n }] : []; }).slice(0, MAX_CLOSE);
}

// ---------------------------------------------------------------- the one alert

/**
 * One alert per person and show, in the days after it, to people who did more than save a card, and only when there is something to do
 * about one of them. Looked at once a day at most, on somebody's visit to any show (./after-show).
 */
export function sweepAway(at: Clock = new Date()): number {
  const db = getDb(), day = daysBefore(at, 0);
  if ((db.prepare("SELECT value FROM db_state WHERE key = 'got-away'").get() as { value: string } | undefined)?.value === day) return 0;
  db.prepare("INSERT OR REPLACE INTO db_state (key, value) VALUES ('got-away', ?)").run(day);
  const today = showTodaySql(at);
  const shows = db.prepare(`SELECT s.* FROM shows s WHERE s.removed_at = '' AND s.ends_on >= ? AND s.ends_on < ${today.sql} ORDER BY s.id`).all(daysBefore(at, ALERT_DAYS), ...today.params) as Show[];
  let told = 0;
  for (const show of shows) {
    const key = `got-away:show:${rowKey(show)}`;
    const people = db.prepare(
      `SELECT p.id AS id FROM (
         SELECT r.requester_id AS id FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN reservations r ON r.show_card_id = sc.id WHERE sv.show_id = @show AND r.outcome NOT IN ('sold','traded')
         UNION SELECT h.starter_id FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN threads h ON h.vendor_id = sv.user_id AND h.show_card_id = sc.id WHERE sv.show_id = @show
         UNION SELECT e.asker_id FROM eyes_requests e WHERE e.show_id = @show) p
       WHERE NOT EXISTS (SELECT 1 FROM accounts_off o WHERE o.user_id = p.id) AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = p.id AND n.dedupe_key = @key) ORDER BY p.id`,
    ).all({ show: show.id, key }) as { id: number }[];
    for (const { id } of people) {
      if (told >= MAX_ALERTS) return told;
      const cards = gotAway(id, show, at), [first] = cards.filter((c) => c.step.do !== "tell");
      if (!first) continue;
      const more = cards.length - 1;
      if (notify(id, {
        kind: "got-away", href: `/shows/${show.slug}/got-away`, dedupeKey: key,
        text: `The ones that got away at ${show.name}: the ${first.card.name}${more ? ` and ${more} more` : ""}. See what you can still do about ${more ? "them" : "it"}.`,
      })) told++;
    }
  }
  return told;
}
