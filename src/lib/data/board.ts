// "The big board": what a television at the entrance shows of a show that is on. One answer for every screen, made of what is public anyway.
//
// WHAT IS NEVER IN IT: a value or a price, or an order that gives one away (newest first, and taking turns); who holds, asks, buys or looks; the
// name of a vendor (a booth is enough, and nobody types words onto a wall with it); a card that is on hold, in a personal collection, at home,
// or BEHIND THE CASE. That last one is how a vendor keeps a card off the board: whoever puts a card behind the glass does not want a room to look
// at it. A slab whose label is covered (./guess) stays off with its grade. Words somebody typed go through ./vouch.ts.
//
// COST: screens ask every 25 seconds, so a day has thousands of questions. The answer is kept in memory for 15 seconds and shared, and behind it
// are the kept lists of the cases, which a quiet hall does not read again.
import "@/lib/search/all";
import type { Board, BoardCard, BoardMap, BoardRow, BoardState, BoardWant } from "@/lib/board/types";
import { oneEach, takeTurns } from "@/lib/board/turns";
import { boothSign, inShop, shapeSign, vocabularyOf, vouched, vouchedName, type Vocabulary } from "./vouch";
import { boothIndex, isNoBooth, LANDMARK_LABEL, matchBooths, type BoothIndex } from "@/lib/floormap";
import { keptFor } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { step } from "@/lib/hall-gaps/words";
import { hoursText } from "@/lib/hours";
import { LAST_CALL_MINUTES } from "@/lib/last-call";
import { norm } from "@/lib/pricing/cardtext";
import { clockText } from "@/lib/route";
import { speciesNames } from "@/lib/search/names";
import { kindLabel, kindsOf, thingOfLine } from "@/lib/sell/kinds";
import { standingLine } from "@/lib/tables/hall";
import { kindCards } from "@/lib/tables/words";
import { townsOf } from "@/lib/taste/towns";
import { instantOf } from "@/lib/trade-night/clock";
import type { Show } from "@/lib/types";
import { linesOf, wordFrom, type Word } from "@/lib/word";
import { askedHere, unansweredKinds } from "./asks";
import { breaksAt } from "./away";
import { buyingAt } from "./buying";
import { calledCards } from "./called";
import { readCovers } from "./covers";
import { cameIn } from "./fresh";
import { guessTables } from "./guess";
import { doorsNow, getShowHours } from "./hours";
import { getShowMap } from "./maps";
import { cardsIn, openCases, type Listed, type OpenCase } from "./sheets";
import { getShowOnly, listShowsOnly } from "./shows";
import { closedTo } from "./standing";
import { nightAt } from "./trade-night";
import { minuteAt } from "./walk";
import { wordAt } from "./word";

/** What was put out longer ago is not "just put out". The screen counts on by itself when it has no network. */
export const FRESH_MINUTES = 90;
/** Five pages of six. */
const MOST_ROWS = 30;
const MOST_WANTS = 6, MOST_BOOTHS = 3, MOST_LAST = 12, MOST_KINDS = 6;
/** As long an answer is shared. */
const KEPT_MS = 15_000;
const MAX_KEPT = 40;
/** Names of one table that a price list is asked about. */
const MOST_ASKED = 60;

const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const DAY = 86_400_000;

/** In sight on the table, and to be had. */
const inSight = (c: Listed) => c.status === "available" && c.location === "on_floor" && c.intent !== "pc";

// ---------------------------------------------------------------- words

/** The same list of a case is asked about again and again: what is in it is worked out once. */
const wordsIn = new WeakMap<readonly Listed[], { name: string; set_name: string }[]>();
function hallWords(show: Show, cases: readonly OpenCase[]): Vocabulary {
  // Who signs up once the show is on may be anybody in the hall, three times.
  return vocabularyOf(cases.filter((c) => showToday(show.timezone, c.created_at) < show.starts_on).map((c) => {
    let cards = wordsIn.get(c.cards);
    if (!cards) wordsIn.set(c.cards, (cards = [...new Map(c.cards.map((l) => [`${l.name}|${l.set_name}`, { name: l.name, set_name: l.set_name }])).values()]));
    return { user_id: c.user_id, cards };
  }));
}

// ---------------------------------------------------------------- what the hall looks for

const species = () => (speciesSet ??= new Set(speciesNames()));
let speciesSet: Set<string> | null = null;
/** Is it a card they mean? Three people who look for a person by name are not put on a wall. */
const isCard = (label: string, category: string) =>
  Boolean(category) || thingOfLine("", label).kinds.length > 0 || norm(label).split(" ").some((w) => species().has(w)) || townsOf(norm(label)).length > 0;

function wantsOf(show: Show, at: Clock, cases: readonly OpenCase[], sign: (c: OpenCase) => string | null, hall: Vocabulary): BoardWant[] {
  const buying = buyingAt(show, at), away = breaksAt(show, at), closed = closedTo(0);
  const buyers = cases.flatMap((c) => {
    const b = buying.get(c.user_id), booth = sign(c);
    return b?.says && !b.full && booth && !away.has(c.id) && !closed.has(c.user_id) ? [{ booth, kinds: b.says.kinds }] : [];
  });
  // Another table is named first every few minutes.
  const turn = Math.floor(ms(at) / 240_000);
  const line = (what: string, people: number, kinds: readonly string[], i: number): BoardWant => {
    const them = [...new Set(buyers.filter((b) => b.kinds.some((k) => kinds.includes(k))).map((b) => b.booth))], from = them.length ? (turn + i) % them.length : 0;
    return { what, people, booths: [...them.slice(from), ...them.slice(0, from)].slice(0, MOST_BOOTHS), others: Math.max(0, them.length - MOST_BOOTHS) };
  };
  const out: BoardWant[] = [], seen = new Set<string>();
  for (const q of askedHere(show, at)) {
    if (out.length >= MOST_WANTS) return out;
    if (!isCard(q.label, q.category) || !vouchedName(q.label, hall) || q.label.length > 44) continue;
    const said = thingOfLine("", q.label).kinds, kinds = said.length ? said : kindsOf({ name: q.label, category: q.category, set_name: "", year: null }).kinds;
    for (const k of kinds) seen.add(k);
    out.push(line(q.label, step(q.people), kinds, out.length));
  }
  for (const u of unansweredKinds(show, at)) {
    if (out.length >= MOST_WANTS) break;
    if (seen.has(u.kind) ) continue;
    out.push(line(kindCards(u.kind), step(u.people), [u.kind], out.length));
  }
  return out;
}

// ---------------------------------------------------------------- what lies on the tables

/** Kind of card by game and set: a hall has thousands of cards and some hundred of these. */
const kindBy = new Map<string, string | null>();
function kindOf(c: Listed): string | null {
  const key = `${c.category}|${c.set_name}|${/japan|jp/i.test(c.variant + c.name)}`;
  let kind = kindBy.get(key);
  if (kind === undefined) {
    if (kindBy.size > 5000) kindBy.clear();
    kindBy.set(key, (kind = kindsOf({ name: c.name, category: c.category, set_name: c.set_name, year: null, variant: c.variant }).kinds[0] ?? null));
  }
  return kind;
}
function kindsHere(cases: readonly OpenCase[]): Board["kinds"] {
  const by = new Map<string, number>();
  for (const c of cases) for (const l of c.cards) {
    if (!inSight(l)) continue;
    const kind = kindOf(l);
    if (kind) by.set(kind, (by.get(kind) ?? 0) + 1);
  }
  // Only what ShowSwap has a name for: a vendor may write any game they like on a card.
  return [...by].map(([kind, n]) => ({ what: kindLabel(kind), n, kind })).filter((k) => k.n >= 10 && NAMED.has(k.kind)).sort((a, b) => b.n - a.n).slice(0, MOST_KINDS).map(({ what, n }) => ({ what, n }));
}
const NAMED = new Set("pokemon:old|pokemon:mid|pokemon:new|pokemon:jp|pokemon|one piece|magic|yu gi oh|lorcana|flesh and blood|star wars unlimited|star wars|marvel|digimon|football|basketball|baseball|hockey|soccer|racing|wrestling|ufc|non sport".split("|"));

// ---------------------------------------------------------------- when

const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const nextDay = (day: string, n = 1) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const withHours = (day: string, hours: string) => (hours ? `${day}, ${hours}` : day);

/** What stands there once the doors are closed today: tomorrow, or else the next show by the same organizer, and nobody else's. */
function afterOf(show: Show, today: string): Board["after"] {
  const hours = getShowHours(show), tomorrow = nextDay(today), no = Math.round((Date.parse(tomorrow) - Date.parse(show.starts_on)) / DAY);
  if (tomorrow <= show.ends_on) return { title: "Thank you. See you tomorrow", line: hoursText(hours[no] ?? { opens: null, closes: null }) || longDay(tomorrow) };
  const [next] = listShowsOnly({ organizerId: show.organizer_id, upcoming: true, today }).filter((s) => s.id !== show.id && s.starts_on > show.ends_on);
  const line = next ? `Next: ${next.name}, ${longDay(next.starts_on)}${next.city ? `, ${next.city}` : ""}` : "";
  return { title: "Thank you for coming", line };
}

// ---------------------------------------------------------------- all of it

export function boardOf(show: Show, at: Clock = new Date()): Board {
  if (show.called_off && showPhase(show, at) !== "past") {
    const minute = minuteAt(show, at);
    return {
      v: process.env.SHOWSWAP_BUILD ?? "dev", now: ms(at), day: minute * 60_000 + (ms(at) % 60_000), state: "over", opens: null, closes: null, when: "", cards: 0, count: "", came: 0,
      fresh: [], wants: [], last: [], lastAll: 0, lastTables: 0, guess: [], map: null, lit: {}, kinds: [], night: null, word: null, off: true,
      after: { title: "Called off", line: `${show.name} does not take place` },
    };
  }
  const now = ms(at), phase = showPhase(show, at), doors = doorsNow(show, at), cases = openCases(show.id), closed = closedTo(0);
  const minute = minuteAt(show, at), open = cases.filter((c) => !closed.has(c.user_id)), hall = hallWords(show, cases);
  const state: BoardState = phase === "past" ? "over" : phase === "upcoming" ? "soon" : doors!.state === "closed" && doors!.day === show.ends_on ? "over" : doors!.state;
  const hours = getShowHours(show), day = doors?.day ?? show.starts_on, today = hours[Math.round((Date.parse(day) - Date.parse(show.starts_on)) / DAY)] ?? { opens: null, closes: null };
  const map = getShowMap(show.id), index: BoothIndex = boothIndex(map?.booths.map((b) => b.label) ?? []), at_ = new Map<number, string[]>();
  for (const c of cases) at_.set(c.id, map ? matchBooths(c.booth, index) : []);
  const sign = (c: Pick<OpenCase, "id" | "booth">) => (isNoBooth(c.booth) ? null : boothSign(c.booth, at_.get(c.id)?.[0] ?? null));
  const signs = new Map(open.flatMap((c) => { const s = sign(c); return s ? [[c.id, s] as const] : []; }));

  const covered = new Set(open.flatMap((c) => readCovers(c.covers).filter((x) => x.on).map((x) => x.show_card_id)));
  /** Might stand there, as far as the card and its table go. The words come after that. */
  const may = (l: Listed) => inSight(l) && !covered.has(l.id) && signs.has(l.show_vendor_id);
  const fits = (list: readonly Listed[]): Set<number> => {
    const out = new Set<number>(), asked = new Map<number, Listed[]>();
    for (const l of list) {
      if (!may(l)) continue;
      if (vouchedName(l.name, hall) && vouched(l.set_name, hall, 50)) out.add(l.id);
      else asked.set(l.show_vendor_id, [...(asked.get(l.show_vendor_id) ?? []), l]);
    }
    for (const [reg, cards] of asked) {
      const shop = new Map(keptFor<{ card_id: number; url: string }>([`prices ${reg}`],
        "SELECT p.card_id AS card_id, p.url AS url FROM json_each(?) j CROSS JOIN card_prices p ON p.card_id = j.value AND p.source = 'tcgplayer'", JSON.stringify(cards.slice(0, MOST_ASKED).map((l) => l.card_id))).map((r) => [r.card_id, r.url]));
      for (const l of cards) if (shop.has(l.card_id) && inShop(l.name, l.set_name, shop.get(l.card_id)!, hall)) out.add(l.id);
    }
    return out;
  };
  const face = (l: Listed): BoardCard => ({
    name: l.name.trim(), set: l.set_name.trim(), booth: signs.get(l.show_vendor_id)!, shape: shapeSign(l.grader, l.grade, cardsIn(l.show_vendor_id).get(l.card_id)?.condition ?? ""),
  });

  const live = state === "open", away = live ? breaksAt(show, at) : new Map<number, unknown>();
  const news = live ? cameIn(show, null, at, doors).fresh.filter((f) => f.today && inSight(f.card)) : [];
  const late = news.filter((f) => f.at <= now && now - f.at < FRESH_MINUTES * 60_000 && !away.has(f.card.show_vendor_id)), fresh_ = fits(late.map((f) => f.card));
  const recent = late.filter((f) => fresh_.has(f.card.id));
  const { chosen, left } = takeTurns(recent, (f) => f.card.show_vendor_id, MOST_ROWS);
  const fresh: BoardRow[] = chosen.map((f) => {
    const more = left.get(f.card.show_vendor_id) ?? 0;
    left.delete(f.card.show_vendor_id);
    return { id: f.card.id, at: f.at, time: clockText(minuteAt(show, new Date(f.at))), ...face(f.card), more };
  });
  const lit: Board["lit"] = {};
  for (const f of recent) for (const label of at_.get(f.card.show_vendor_id) ?? []) lit[label] = (lit[label] ?? 0) + 1;

  const byId = new Map<number, Listed>();
  const calls = live && (doors!.left === null || doors!.left <= LAST_CALL_MINUTES) ? calledCards(show, at) : [];
  if (calls.length) for (const c of open) for (const l of c.cards) byId.set(l.id, l);
  const theirs = calls.flatMap((c) => { const l = byId.get(c.show_card_id); return l && !away.has(l.show_vendor_id) ? [l] : []; }), last_ = fits(theirs), called = theirs.filter((l) => last_.has(l.id));
  // Another table begins every few minutes.
  const turn = Math.floor(now / 240_000), tables = [...new Set(called.map((l) => l.show_vendor_id))].sort((a, b) => a - b), first = tables.length ? tables[turn % tables.length] : 0;
  const inTurn = [...called].sort((a, b) => Number(a.show_vendor_id < first) - Number(b.show_vendor_id < first) || a.show_vendor_id - b.show_vendor_id);
  const last = oneEach(takeTurns(inTurn, (l) => l.show_vendor_id, MOST_LAST).chosen, (l) => l.show_vendor_id);

  const total = cases.reduce((sum, c) => sum + c.cards.length, 0), n = phase === "live" ? nightAt(show.id, now) : null, word = wordAt(show.slug, at);
  return {
    v: process.env.SHOWSWAP_BUILD ?? "dev", now, day: minute * 60_000 + (now % 60_000), state,
    opens: state === "soon" || state === "before" ? (today.opens === null ? null : instantOf(show, day, doors?.opens ?? today.opens)) : null,
    closes: live ? doors!.closes_at : null,
    when: withHours(longDay(day), hoursText(today)),
    cards: total, count: standingLine({ tables: show.table_count ?? 0, vendors: cases.filter((c) => !c.unlisted).length, cards: total, phase }), came: news.length,
    fresh, wants: live || state === "soon" || state === "before" ? wantsOf(show, at, cases, (c) => signs.get(c.id) ?? null, hall) : [],
    last: last.map(face), lastAll: called.length, lastTables: tables.length,
    guess: live ? guessTables(show, at).flatMap((t) => { const booth = signs.get(t.id); return booth && !away.has(t.id) ? [{ booth, n: t.keys.length }] : []; }).slice(0, 12) : [],
    map: map && Object.keys(lit).length ? plan(map) : null, lit,
    kinds: state === "over" ? [] : kindsHere(open),
    night: n && n.state !== "over" ? { state: n.state === "early" ? "soon" : n.state, round: n.round, rounds: n.rounds, ends: now + n.left, when: n.when, place: n.place } : null,
    word: word && { ...told(word), ...(word.also && { also: told(word.also) }) },
    after: afterOf(show, doors?.day ?? show.ends_on),
  };
}
const told = (w: Word) => ({ from: wordFrom(w, true).replace(/:$/, ""), text: w.text, until: w.until });
const plan = (map: NonNullable<ReturnType<typeof getShowMap>>): BoardMap => ({
  cols: map.cols, rows: map.rows, booths: map.booths.map((b) => [b.label, b.x, b.y]), marks: map.landmarks.map((l) => [LANDMARK_LABEL[l.kind], l.x, l.y, l.w, l.h]),
});

interface Kept { at: number; json: string; /** The organizer's word in it: one that is new, or taken back, waits for nothing. */ word: string }
/** By address. Pages and routes are built apart and share this, like the answers of the database (src/lib/db/kept.ts). */
const answers = ((globalThis as { __showswapBoards?: Map<string, Kept> }).__showswapBoards ??= new Map());

/** The answer as it is sent, or null when there is no such show. The second screen, and the first one again within seconds, cost nothing. */
export function boardAnswer(slug: string, now = Date.now()): string | null {
  const had = answers.get(slug), word = linesOf(wordAt(slug, new Date(now))).map((w) => w.id).join();
  if (had && had.word === word && now >= had.at && now - had.at < KEPT_MS) return had.json;
  answers.delete(slug);
  const show = getShowOnly(slug);
  if (!show) return null;
  const json = JSON.stringify(boardOf(show, new Date(now)));
  if (answers.size >= MAX_KEPT) answers.delete(answers.keys().next().value!);
  answers.set(slug, { at: now, json, word });
  return json;
}
