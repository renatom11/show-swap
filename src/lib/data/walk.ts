// "Walk my list": every booth at a show that matters to one person, in the order to walk them.
// The stops are never stored. They are worked out from the want list, reservations, agreed trades and saved cards each
// time, so a card that sells, a new match or a confirmed hold changes the route by itself. What is stored is only what
// the person did: cards seen to, booths put off, where they are standing, and what they have been shown so far.
import { backWords, isNotToday } from "@/lib/away";
import { cardTable, shopOf, stopAt } from "@/lib/booths";
import { getDb, keptHere } from "@/lib/db";
import { boothIndex, isNoBooth, matchBooths, type BoothIndex, type FloorMap } from "@/lib/floormap";
import { cardTitle, showPhase, showToday, type Clock, type ShowPhase } from "@/lib/format";
import { LAST_CALL_PHRASE } from "@/lib/last-call";
import { arrivals, putOff } from "@/lib/route/arrive";
import { stepsFrom } from "@/lib/route/steps";
import { Nearby } from "@/lib/route/near";
import { clockText, detour, parseEta, planRoute, reachable, type Cell, type Eta, type TimeWindow } from "@/lib/route";
import type { Card, CardLocation, CaseEntry, Intent, Reservation, Show, ShowCardStatus, Want } from "@/lib/types";
import type { Carried } from "@/lib/along/words";
import { carriedOn } from "./along";
import { breaksAt, noteCame, reminded, type BoothBreak } from "./away";
import { buyerPlaces } from "./boxes";
import { calledCards, matchCalled, type CalledCard } from "./called";
import { getCaseEntry } from "./case";
import { crowdFor, noteRoute } from "./crowd";
import { digStops, type DigStop } from "./dig";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { cameIn, type CameIn, type Since } from "./fresh";
import { doorsNow, opensOn } from "./hours";
import { hallOf, huntWalked, shareWalk, type ForFriends, type Hall } from "./hunt-share";
import { loopOutcome, loopStops, type LoopStop } from "./loops";
import { boothWas } from "./moved";
import { lotTags, type LotTag } from "./lot-guard";
import { lotOutcome, lotStops, type LotStop } from "./lots";
import { getShowMap } from "./maps";
import { getCaseEntries } from "./market";
import { noteSaid } from "./note";
import { gotSince, isSettled, stillWanted } from "./have-now";
import { fillsHole, holesAt } from "./set-room";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { getTrade, type TradeView } from "./trades";
import { chunks, cleanIds, nowIso, placeholders, tx } from "./util";
import { once } from "./once";
import { digWords, type WalkDig } from "@/lib/dig/boxes";
import { MINUTES_PER_TALK } from "@/lib/route/loop";
import { getRegistration } from "./vendors";
import { setWords, type caseMatcher } from "./want-match";
import { listedAt, type Listed } from "./sheets";

/** Booths on one route. The rest come in as the first ones are done. */
export const MAX_WALK_STOPS = 40;
/** Booths on a walk for nothing but a box to dig through. More are under My sets: a walk is not a tour of every box. */
export const MAX_DIGS = 3;
/** Cards one person can add to a walk by hand. */
export const MAX_WALK_CARDS = 100;
/** Before this nobody is on the floor yet, so times are planned from here. For shows that have not said when they open. */
const DOORS = 9 * 60;
/** Longer before a time than this, how early somebody is says nothing. */
const EARLY = 4 * 60;
/** In walks.here: they said they are at the entrance. Never a booth label. */
const ENTRANCE = "@";

/** Why a card is on the walk, strongest first. A card has one reason, the strongest that applies. */
export type WalkReason = "loop" | "lot" | "trade" | "held" | "asked" | "offer" | "saved" | "want" | "friend" | "call";
const RANK: Record<WalkReason, number> = { loop: -1, lot: -0.5, trade: 0, held: 1, asked: 2, offer: 3, saved: 4, want: 5, friend: 5.5, call: 6 };

export type WalkCard = Pick<
  Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url"
> & { show_card_id: number; location: CardLocation; intent: Intent; status: ShowCardStatus };

/** A want as somebody chooses it when they have bought the card. */
type WantOn = Pick<Want, "id" | "query" | "note" | "copies">;
const wantOn = ({ id, query, note, copies }: Want): WantOn => ({ id, query, note, copies });

export interface WalkItem {
  /** "loop:5", "lot:3", "trade:12" or "card:34". */
  key: string;
  reason: WalkReason;
  /** The vendor's cards to look at or pick up. One, except for a trade. */
  cards: WalkCard[];
  /** What it is: "2000 Neo Genesis Lugia #9/111 …", or "Trade agreed: bring your Typhlosion". */
  title: string;
  /** What to do about it, in one or two plain sentences. */
  ask: string;
  /** The person's own cards to have with them. */
  bring: string[];
  /** Their own words about when they are coming, from the reservation. */
  eta: string;
  /** Where to read more: the card, or the conversation the trade is in. */
  href: string;
  /** Behind the sentences, for ./what-now: the time given for this day, what the card is to them, the want's words, whether it is
   *  on last call, whether it is the only card at the show for that want, and who meets for what. */
  window: TimeWindow | null;
  tie: "saved" | "want" | "set" | "looked" | null;
  want: string;
  called: boolean;
  only: boolean;
  meet: { who: string; what: string } | null;
  /** Friends they walk with look for this card too, or only they do (reason "friend", ./hunt-share). */
  friends?: ForFriends;
  /** Friends who stayed home sent this want along (./along). Alone or on top of a reason of their own. */
  carried?: Carried[];
  /** The wants of theirs it is one of, whatever else it is here for: one of them ends when they buy it (./bought). */
  wants?: WantOn[];
}

export interface WalkStop {
  /** The number of this stop: the vendor's, or of one table when they have several (stopAt in src/lib/booths.ts). What finishStop, skipStop, reopenStop and goNext take. */
  id: number;
  show_vendor_id: number;
  vendor_name: string;
  /** As the vendor typed it, or the booth on the map the route goes to. */
  booth: string;
  /** "B10": where it was earlier today (./moved). */
  was?: string;
  /** Position in the whole walk, counting the stops already done. */
  number: number;
  /** Empty at a booth that is only on the walk for its boxes. */
  items: WalkItem[];
  /** Boxes here with sets they are missing numbers from ("Dig here", ./dig). Nobody knows what is in them. */
  digs: WalkDig[];
  /** "You said “Saturday around 2”. That is in 40 minutes." Null when no time was given for today. */
  timing: string | null;
  /** A time given for today that has come or gone. */
  due: boolean;
  skipped: boolean;
  /** Squares to walk from the stop before. Empty when the booth is not on the map. */
  path: Cell[];
  directions: string[];
  /** False: not on the map, or the show has none. */
  on_map: boolean;
  /** Nobody is at the table right now (./away). */
  away: BoothBreak | null;
  /** No use being there before this, in minutes after midnight: the time given, or when the vendor is back. */
  not_before: number | null;
  /** They have been here, and something on this stop came in after that. */
  since?: Since;
}
/** Another booth to see while somebody is away. */
export interface WalkInstead { show_vendor_id: number; vendor_name: string; booth: string; /** On foot, when the map knows. */ steps: number | null }
export interface WalkDone { /** As in WalkStop. */ id: number; show_vendor_id: number; vendor_name: string; booth: string; number: number; cards: string[]; /** Its cards, and when the last of them was ticked, in ms. */ seen?: { at: number; cards: WalkCard[]; /** By card: the wants it is one of. */ wants: Record<number, WantOn[]> }; /** New here since, though nothing of it is on their list. */ since?: Since }
/** Something the route showed before that is no longer to be had. */
export interface WalkGone { show_card_id: number; text: string }
/** Something on the person's list that is no reason to walk anywhere today. */
export interface WalkAside { key: string; title: string; text: string; href: string; /** An open hold for another day: they can go there today all the same. */ hold?: { card: number; day: string; /** The booth, or whose table. */ at: string } }

export interface Walk {
  phase: ShowPhase;
  /** The day of the show this is for. */
  day: string;
  map: FloorMap | null;
  start: { kind: "entrance" | "booth"; label: string; at: Cell } | null;
  /** The booth they said they are at. "" when they have not. */
  here: string;
  stops: WalkStop[];
  done: WalkDone[];
  total: number;
  /** Booths left out because the walk is full. */
  more: number;
  gone: WalkGone[];
  aside: WalkAside[];
  /** Their own cards to carry. `sure`: for an agreed trade; otherwise only in case one comes off. */
  bring: { name: string; vendor_name: string; booth: string; sure: boolean }[];
  /** Cards on last call that are for this person, on the route or not. */
  called: number;
  /** Cards here that are missing from their sets, when working out the walk took looking (./set-room). Null: not looked. */
  holes: number | null;
  /** Why the order is not the shortest: "Vintage Vault is back about 2:15, so you’ll see Paldea Pulls first." */
  note: string | null;
  /** The same for a full aisle: "Aisle C is packed right now, so you’ll do rows F and G first." (./crowd) */
  crowd_note: string | null;
  /** The person stands at a table nobody is at. */
  empty: { stop: WalkStop; away: BoothBreak; reminded: boolean; instead: WalkInstead | null } | null;
  /** The booth they are on their way to is empty. It stays the next one until they say otherwise. */
  left: { stop: WalkStop; away: BoothBreak; instead: WalkInstead | null } | null;
  /** For friends who stayed home: whose cards, how many stops nothing of one's own is at and for whom, whether those come after the rest, and tables still to join. */
  along: { names: string[]; stops: number; only: string[]; late: boolean; more: number } | null;
  /** "Go here first" (goFirst): the stops they put first, in that order, and those that come later for it than on the shortest way. */
  chosen: number[];
  moved: number[];
}

interface WalkRow { here: string; next_vendor: number | null; day: string; dug: string; chosen?: string }
const idsOf = (text: string | undefined) => (text ?? "").split(",").filter(Boolean).map(Number);
const dugAt = (row: Pick<WalkRow, "dug"> | undefined) => new Set(idsOf(row?.dug));
interface CardMark { show_card_id: number; saved_at: string | null; hole: number; done_at: string | null; /** Name of the later show a vendor wants it for. */ for_show?: string | null }
type MyReservation = Pick<Reservation, "id" | "show_card_id" | "eta" | "status" | "updated_at">;

/** One reason to see one booth, before it is put in words. */
interface Reason {
  entry: CaseEntry;
  reason: WalkReason;
  /** When it came to be, for reasons that can come back after a visit. */
  since: string;
  /** Worth walking to the booth for. Others are mentioned only when the person is there anyway. */
  pulls: boolean;
  eta: string;
  when: Eta;
  query: string;
  trade: TradeView | null;
  /** The trade loop that meets at this booth. */
  loop?: LoopStop;
  /** The group splitting a lot at this booth. */
  lot?: LotStop;
  /** On last call right now (./called). */
  called?: boolean;
  tie?: "set" | "looked";
  /** No other card at the show is for the same want. */
  only?: boolean;
  friends?: ForFriends;
  carried?: Carried[];
  /** What they wrote beside the wants it is for. */
  note?: string;
  wants?: Want[];
}

const isGone = (s: ShowCardStatus) => s === "sold" || s === "traded";
/** "Lugia Neo Genesis": enough to ask for it by. */
const shortName = (c: Pick<Card, "name" | "set_name">) => [c.name, c.set_name].filter(Boolean).join(" ");
const list = (names: readonly string[]) =>
  names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const zoneClocks = new Map<string, Intl.DateTimeFormat>();
/** Minutes after midnight where the show is. A plain date counts as the start of that day. */
export function minuteAt(show: Pick<Show, "timezone">, at: Clock): number {
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime()) || (typeof at === "string" && at.length === 10)) return 0;
  let f = zoneClocks.get(show.timezone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: show.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    zoneClocks.set(show.timezone, f);
  }
  const part = (type: string) => Number(f.formatToParts(d).find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 60 + part("minute");
}

function marksFor(userId: number, showId: number): Map<number, CardMark> {
  const rows = keptHere<CardMark>(
      `SELECT w.show_card_id, w.saved_at, w.hole, w.done_at, f.name AS for_show FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id LEFT JOIN shows f ON f.id = w.for_show WHERE w.user_id = ? AND sv.show_id = ? AND sv.removed_at = ''`, userId, showId);
  return new Map(rows.map((r) => [r.show_card_id, r]));
}

/** What the person's active wants match at this show: show card id -> the wants, newest first. */
function wantHits(userId: number, showId: number, finder: () => ReturnType<typeof caseMatcher<Listed>>, cards: Map<number, Listed>): Map<number, Want[]> {
  const wants = keptHere<Want>("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC", userId, showId);
  const out = new Map<number, Want[]>();
  if (!wants.length) return out;
  const find = finder();
  for (const w of wants) for (const c of find(w)) { cards.set(c.id, c); const had = out.get(c.id); if (had) had.push(w); else out.set(c.id, [w]); }
  return out;
}

interface Collected { reasons: Reason[]; /** Cards that are off their walk because they have one now. */ have: ReadonlySet<number>; marks: Map<number, CardMark>; aside: WalkAside[]; called: number; holes: number | null; along: { names: string[]; more: number } | null }

/**
 * What one step of a walk cannot change: what is at the show and what somebody wants, has on hold or has agreed. Only their own marks,
 * skips and place move while a step is taken, so the rest is read once for all of it. Good for one person, show and moment.
 */
class Read {
  private readonly kept = new Map<string, unknown>();
  once<T>(key: string, read: () => T): T {
    if (!this.kept.has(key)) this.kept.set(key, read());
    return this.kept.get(key) as T;
  }
}

/** Every reason this person has to see a booth at the show, one per card. */
function collect(userId: number, show: Show, day: string, at: Clock, lastCall?: readonly CalledCard[], read = new Read()): Collected {
  const db = getDb();
  const called = lastCall ?? read.once("called", () => calledCards(show, at));
  const marks = marksFor(userId, show.id);
  const hall = () => read.once("hall", () => hallOf(show.id)), finder = () => hall().find;
  const matched = read.once("matched", () => new Map<number, Listed>()), wants = read.once("wants", () => wantHits(userId, show.id, finder, matched));
  // What they own by now is no reason to go anywhere (./have-now).
  const got = read.once("got", () => gotSince(userId)), owned = new Set<number>();
  const mine = read.once("holds", () => db
    .prepare(
      `SELECT r.id, r.show_card_id, r.eta, r.status, r.updated_at FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id
       WHERE r.requester_id = ? AND sv.show_id = ? AND sv.removed_at = '' AND r.status IN ('pending','confirmed') ORDER BY r.id`,
    )
    .all(userId, show.id) as MyReservation[]);
  // Only the attendee's side: a vendor's own trades are settled at their own booth.
  const trades = read.once("trades", () => (db
    .prepare("SELECT id FROM trades WHERE attendee_id = ? AND show_id = ? AND status IN ('accepted','pending') ORDER BY status = 'pending', id")
    .all(userId, show.id) as { id: number }[]).map((t) => getTrade(userId, t.id)));

  // A trade loop meets at one booth. The holds behind it are at others, and nobody has to walk to those.
  const loops = read.once("loops", () => loopStops(userId, show.id));
  // They say that these have changed hands: nothing takes them back there while the other side has not answered.
  const swapped = read.once("swapped", () => db.prepare(
    `SELECT tc.show_card_id AS id FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id WHERE t.attendee_id = @me AND t.show_id = @show AND t.status = 'accepted' AND t.says = 'yes' AND tc.show_card_id IS NOT NULL
     UNION SELECT g.show_card_id FROM loop_legs m JOIN loops l ON l.id = m.loop_id JOIN loop_legs g ON g.loop_id = l.id AND g.receiver_id = m.giver_id WHERE m.giver_id = @me AND l.show_id = @show AND l.status = 'agreed' AND m.says = 'yes' AND g.show_card_id IS NOT NULL`,
  ).all({ me: userId, show: show.id }) as { id: number }[]);
  const loopHolds = new Set(loops.map((l) => l.gets_card));

  // A lot is one stop too, however many of its cards are held in this person's name.
  const lots = read.once("lots", () => lotStops(userId, show.id));
  const lotHolds = new Set(lots.flatMap((l) => l.cards));

  const found = new Map<number, Omit<Reason, "entry">>();
  const nothing = { eta: "", when: { day: null, window: null } as Eta, query: "", trade: null, since: "" };
  const add = (id: number, r: Pick<Reason, "reason" | "pulls"> & Partial<Reason>) => {
    const have = found.get(id);
    if (!have || RANK[r.reason] < RANK[have.reason]) found.set(id, { ...nothing, ...r });
  };
  const alike = new Map<string, number>();
  const open = read.once("open", () => [...wants].flatMap(([id, ws]) => { const left = stillWanted(ws, matched.get(id)!, got); return left.length ? [[id, left] as const] : []; }));
  for (const [, [{ query }]] of open) alike.set(query, (alike.get(query) ?? 0) + 1);
  for (const [id, [{ query }]] of open) add(id, { reason: "want", pulls: true, query, only: alike.get(query) === 1 });
  let saved = [...marks.values()].filter((m) => m.saved_at);
  // A card added from "Finish my set" says which hole it is for.
  const holes = saved.length ? read.once("holes", () => holesAt(userId, show.id)) : null;
  if (holes) {
    const settled = read.once("settled", () => settledOf(show.id, saved, holes.sets, got));
    saved = saved.filter((m) => !settled.has(m.show_card_id));
    for (const id of settled) owned.add(id);
  }
  for (const [id] of wants) if (!found.has(id)) owned.add(id);
  for (const m of saved) add(m.show_card_id, { reason: "saved", pulls: true, since: m.saved_at!, query: m.for_show ? `To buy for ${m.for_show}.` : holes?.notes.get(m.show_card_id) ?? "" });
  for (const t of trades) {
    for (const c of t.get) {
      if (c.show_card_id === null) continue;
      add(c.show_card_id, { reason: t.status === "accepted" ? "trade" : "offer", pulls: t.status === "accepted", since: t.updated_at, trade: t });
    }
  }
  for (const r of mine) {
    if (loopHolds.has(r.show_card_id) || lotHolds.has(r.show_card_id)) continue;
    const written = { writtenOn: showToday(show.timezone, r.updated_at), writtenAt: minuteAt(show, r.updated_at) };
    const when = r.eta ? parseEta(r.eta, { ...written, starts_on: show.starts_on, ends_on: show.ends_on }) : nothing.when;
    // Seen to on a day before the one they gave: later than that visit, so it is open again.
    const visit = marks.get(r.show_card_id)?.done_at, since = visit && when.day && when.day <= day && showToday(show.timezone, visit) < when.day ? `${visit}~` : r.updated_at;
    add(r.show_card_id, { reason: r.status === "confirmed" ? "held" : "asked", pulls: true, since, eta: r.eta, when });
    // The reservation behind an agreed trade still says when they are coming.
    const have = found.get(r.show_card_id)!;
    if (have.reason === "trade" && r.eta) Object.assign(have, { eta: r.eta, when });
  }
  for (const id of loopHolds) if (id !== null) found.delete(id);
  for (const l of loops) {
    if (found.get(l.host_card)?.loop) continue; // two loops around the same card cannot both be agreed
    found.set(l.host_card, { ...nothing, reason: "loop", pulls: true, since: l.since, loop: l, when: { day: l.day, window: { from: l.minute, to: null } } });
  }
  for (const id of lotHolds) if (!found.get(id)?.loop) found.delete(id);
  for (const l of lots) if (!found.get(l.card)?.loop) found.set(l.card, { ...nothing, reason: "lot", pulls: true, since: l.since, lot: l, when: { day: l.day, window: { from: l.minute, to: null } } });

  // On last call: what fills a set is worth the walk, what they only looked at is mentioned when they are there anyway.
  const matches = matchCalled(show, called, [userId]).get(userId) ?? [];
  for (const m of matches) {
    if (m.kind === "set" || m.kind === "looked") add(m.show_card_id, { reason: "call", pulls: m.kind === "set", since: m.called_at, query: m.why, tie: m.kind });
  }
  for (const { id } of swapped) if (!found.get(id)?.loop) found.delete(id);
  for (const c of called) { const r = found.get(c.show_card_id); if (r) r.called = true; }

  const aside: WalkAside[] = [];
  const reasons: Reason[] = [];
  const entries = read.once("entries", () => new Map<number, CaseEntry>());
  for (const e of getCaseEntries([...found.keys()].filter((id) => !entries.has(id)))) entries.set(e.show_card_id, e);
  for (const entry of [...found.keys()].flatMap((id) => entries.get(id) ?? [])) {
    const met = wants.get(entry.show_card_id);
    const r: Reason = { ...found.get(entry.show_card_id)!, entry, wants: met, note: met && [...new Set(met.map((w) => w.note).filter(Boolean))].join(", ") };
    if (entry.vendor_id === userId || isGone(entry.status) && r.reason !== "trade") continue;
    const href = `/shows/${show.slug}/cards/${entry.show_card_id}`;
    if (entry.location === "off_site" && !r.loop && !r.lot) {
      if (r.reason !== "offer") {
        aside.push({ key: `off:${entry.show_card_id}`, title: cardTitle(entry), text: `${entry.vendor_name} does not have it at the show. Message them to arrange a look.`, href });
      }
      // An agreed trade is completed at the booth even if one of its cards has to come later.
      if (r.reason !== "trade" || r.trade!.get.every((c) => c.location === "off_site")) continue;
    }
    if (r.reason === "trade" && r.trade!.get.every((c) => c.gone)) continue;
    // Kept for somebody else: worth a question when you are there, not a walk. A card they picked themselves stays.
    if (r.reason === "want" && entry.status === "reserved") r.pulls = false;
    if (r.loop && r.loop.day > day) {
      r.pulls = false;
      aside.push({
        key: `later:${entry.show_card_id}`, title: `${tradeTitle(r.loop.size)}: bring your ${r.loop.give}`,
        text: `Meet at ${entry.booth ? `booth ${entry.booth}, ` : ""}${entry.vendor_name}, tomorrow at ${clockText(r.loop.minute)}.`, href: `/shows/${show.slug}/loops#loop-${r.loop.id}`,
      });
    }
    if (r.lot && r.lot.day > day) {
      r.pulls = false;
      aside.push({
        key: `later:${entry.show_card_id}`, title: `Split the lot “${r.lot.name}”`,
        text: `Meet at ${entry.booth ? `booth ${entry.booth}, ` : ""}${entry.vendor_name}, tomorrow at ${clockText(r.lot.minute)}.`, href: `/shows/${show.slug}/lots/${r.lot.lot_id}`,
      });
    }
    // For another day, unless they have put it on this walk themselves.
    if (r.when.day && r.when.day > day && (r.reason === "held" || r.reason === "asked") && !marks.get(entry.show_card_id)?.saved_at) {
      r.pulls = false;
      aside.push({
        key: `later:${entry.show_card_id}`, title: cardTitle(entry),
        text: `${entry.vendor_name}${entry.booth ? `, booth ${entry.booth}` : ""}. You said “${r.eta}”.`, href, hold: { card: entry.show_card_id, day: r.when.day, at: entry.booth || entry.vendor_name },
      });
    }
    reasons.push(r);
  }

  // Friends who walk this show together share the tables (./hunt-share): some of these are somebody else's now, and some cards are for them.
  // What friends at home sent along (./along) is this person's to look at, so its tables are nobody else's turn.
  const seen = (card: number, since: string) => { const done = marks.get(card)?.done_at; return Boolean(done && done >= since); };
  const load = carriedOn(userId, show, hall, { cards: new Set(reasons.map((r) => r.entry.show_card_id)), tables: new Set(reasons.filter((r) => r.pulls && !isDone(r, marks)).map((r) => r.entry.show_vendor_id)) }, seen);
  const walked = reasons.map((r) => ({ card: r.entry.show_card_id, vendor: r.entry.show_vendor_id, reason: r.reason as string, pulls: r.pulls, done: isDone(r, marks) }));
  for (const [card, { vendor }] of load?.cards ?? []) walked.push({ card, vendor, reason: "along", pulls: true, done: false });
  const shared = shareWalk(userId, show, day, at, walked, hall, () => boxTables(userId, show, at, read), read.once("settle", () => false));
  if (shared) {
    const looksFor = (r: Reason) => r.reason === "want" || r.reason === "saved" || r.reason === "call";
    for (const r of reasons) if (looksFor(r) && shared.off.has(r.entry.show_card_id)) r.pulls = false;
    const kept = reasons.filter((r) => !looksFor(r) || !shared.drop.has(r.entry.show_card_id));
    reasons.splice(0, reasons.length, ...kept);
    const own = new Map(reasons.map((r) => [r.entry.show_card_id, r]));
    for (const e of getCaseEntries([...shared.friends.keys()].filter((id) => !entries.has(id)))) entries.set(e.show_card_id, e);
    for (const [id, friends] of shared.friends) {
      const entry = entries.get(id), have = own.get(id);
      if (have) { have.friends = friends; have.pulls ||= friends.says === null; }
      else if (entry) reasons.push({ ...nothing, reason: "friend", pulls: true, friends, entry });
    }
    const listed = new Map(reasons.map((r) => [r.entry.show_card_id, r]));
    for (const e of getCaseEntries([...shared.sets.keys()].filter((id) => !entries.has(id)))) entries.set(e.show_card_id, e);
    for (const [id, query] of shared.sets) {
      const entry = entries.get(id), have = listed.get(id);
      if (!have && entry) reasons.push({ ...nothing, reason: "call", pulls: true, query, tie: "set", entry });
      // A friend looks for it too. It is on this walk once, as their own.
      else if (have?.reason === "friend") Object.assign(have, { reason: "call", query, tie: "set" });
    }
  }
  if (load) {
    const listed = new Map(reasons.map((r) => [r.entry.show_card_id, r]));
    for (const e of getCaseEntries([...load.cards.keys()].filter((id) => !entries.has(id)))) entries.set(e.show_card_id, e);
    for (const [id, c] of load.cards) {
      const have = listed.get(id), entry = entries.get(id);
      if (have) { have.carried = c.for; have.pulls = true; if (c.since > have.since) have.since = c.since; }
      else if (entry) reasons.push({ ...nothing, reason: "friend", pulls: true, since: c.since, carried: c.for, entry });
    }
  }
  return { reasons, have: owned, marks, aside, called: matches.length, holes: holes && holes.here, along: load && { names: load.names, more: load.more } };
}

/** The cards somebody added that they have by now, or that are no longer missing from the set they were for. */
function settledOf(showId: number, saved: readonly CardMark[], sets: Parameters<typeof isSettled>[2], got: Parameters<typeof isSettled>[3]): Set<number> {
  const marks = new Map(saved.map((m) => [m.show_card_id, m]));
  return new Set(listedAt(showId).filter((c) => { const m = marks.get(c.id); return m && isSettled(c, { ...m, saved_at: m.saved_at! }, sets, got); }).map((c) => c.id));
}
/** What counts towards MAX_WALK_CARDS: a card that left the walk by itself does not, and can be put on it again. */
function savedNow(userId: number, showId: number, marks: ReadonlyMap<number, CardMark>): Set<number> {
  const saved = [...marks.values()].filter((m) => m.saved_at), off = saved.length ? settledOf(showId, saved, holesAt(userId, showId).sets, gotSince(userId)) : null;
  return new Set(saved.flatMap((m) => (off!.has(m.show_card_id) ? [] : [m.show_card_id])));
}
/** The tables where a box is still to be gone through, no more than a walk has. */
function boxTables(userId: number, show: Show, at: Clock, read: Read): number[] {
  const dug = dugAt(getDb().prepare("SELECT dug FROM walks WHERE user_id = ? AND show_id = ?").get(userId, show.id) as Pick<WalkRow, "dug"> | undefined);
  return read.once("digs", () => digStops(userId, show.id)).map((d) => d.show_vendor_id).filter((id) => !dug.has(id)).slice(0, Math.max(0, MAX_DIGS - dug.size));
}
/** For ./hunt, before the tables are split: writes down which ones somebody goes to whatever their friends do. Read once for all of them. */
export function ownStops(show: Show, at: Clock, hall: Hall): (userId: number) => void {
  const called = calledCards(show, at), day = showPhase(show, at) === "live" ? showToday(show.timezone, at) : show.starts_on;
  return (userId) => {
    const read = new Read();
    read.once("hall", () => hall); read.once("settle", () => true);
    collect(userId, show, day, at, called, read);
  };
}
/** The vendors somebody's walk goes to, without a route. `own`: not only for friends. */
export function tablesAhead(userId: number, show: Show, at: Clock, hall: Hall): { id: number; own: boolean }[] {
  const live = showPhase(show, at) === "live", day = live ? showToday(show.timezone, at) : show.starts_on, read = new Read();
  read.once("hall", () => hall);
  const { reasons, marks } = collect(userId, show, day, at, undefined, read);
  const row = getDb().prepare("SELECT dug FROM walks WHERE user_id = ? AND show_id = ?").get(userId, show.id) as Pick<WalkRow, "dug"> | undefined;
  const breaks = live ? breaksAt(show, at) : new Map<number, BoothBreak>(), here = (id: number) => !isNotToday(breaks.get(id));
  const stops = draftStops(reasons.filter((r) => here(r.entry.show_vendor_id)), marks, day, live ? minuteAt(show, at) : null, null, read.once("digs", () => digStops(userId, show.id)).filter((d) => here(d.show_vendor_id)), dugAt(row))
    .drafts.map((d) => ({ id: d.id, own: d.digs.length > 0 || d.reasons.some((r) => r.pulls && r.reason !== "friend") }));
  // Friends share vendors: several tables of one shop are one.
  const shops = new Map<number, boolean>();
  for (const d of stops) shops.set(shopOf(d.id), d.own || (shops.get(shopOf(d.id)) ?? false));
  return [...shops].map(([id, own]) => ({ id, own }));
}

/** Seen to, unless the reason came up again since: a hold confirmed after the visit is worth going back for. */
function isDone(r: Reason, marks: Map<number, CardMark>): boolean {
  const done = marks.get(r.entry.show_card_id)?.done_at;
  return Boolean(done && done >= r.since);
}

/** Stops: one for each vendor, or for each table of a vendor who said what is on which. What is not said goes with the first of those. */
function groupByStop<T extends { entry: CaseEntry }>(items: readonly T[]): Map<number, T[]> {
  const first = new Map<number, number>(), out = new Map<number, T[]>();
  for (const { entry: e } of items) if (e.at_table && !first.has(e.show_vendor_id)) first.set(e.show_vendor_id, stopAt(e.show_vendor_id, e.at_table));
  for (const i of items) {
    const id = i.entry.at_table ? stopAt(i.entry.show_vendor_id, i.entry.at_table) : first.get(i.entry.show_vendor_id) ?? i.entry.show_vendor_id, had = out.get(id);
    if (had) had.push(i); else out.set(id, [i]);
  }
  return out;
}
/** Is this stop meant? By its own number, or by its vendor's, which stands for all of their tables. */
const isStop = (id: number, asked: number) => id === asked || shopOf(id) === asked;

const WHERE: Record<CardLocation, string> = {
  on_floor: "In the case: take a look.",
  behind_case: "Behind the case: ask for it.",
  off_site: "Not at the show.",
};
const TERMS: Record<Intent, string> = {
  for_sale: "", sale_or_trade: "They would also trade for it.", for_trade: "They want a trade for it, not cash.", pc: "Personal collection, not for sale: ask to see it.",
};

/** What ./what-now goes by, from the reasons behind one line of the walk. */
function facts(rs: readonly Reason[], day: string): Pick<WalkItem, "window" | "tie" | "want" | "called" | "only" | "meet"> {
  const [r] = rs;
  return {
    window: rs.find((o) => o.when.window && o.when.day === day)?.when.window ?? null, meet: null,
    tie: r.reason === "saved" || r.reason === "want" ? r.reason : r.tie ?? null, want: r.reason === "want" ? r.query : "", called: Boolean(r.called), only: Boolean(r.only),
  };
}

function toItem(r: Reason, show: Show, day: string, lots: ReadonlyMap<number, LotTag>): WalkItem {
  const item = itemOf(r, show, day, lots);
  // Their tables are named, and not which of them this card is on.
  const where = cardTable(r.entry.booth), more = [where !== r.entry.booth && r.entry.location !== "off_site" ? `Booth ${where}.` : "", r.note ? noteSaid(r.note) : ""].filter(Boolean).join(" ");
  return more ? { ...item, ask: `${item.ask} ${more}`.trim() } : item;
}
function itemOf(r: Reason, show: Show, day: string, lots: ReadonlyMap<number, LotTag>): WalkItem {
  const e = r.entry;
  const base = {
    key: `card:${e.show_card_id}`, reason: r.reason, cards: [e as WalkCard], title: cardTitle(e), bring: [] as string[], eta: r.eta,
    href: `/shows/${show.slug}/cards/${e.show_card_id}`, ...facts([r], day), ...(r.friends && { friends: r.friends }), ...(r.carried && { carried: r.carried }),
    ...(r.wants && { wants: r.wants.map(wantOn) }),
  };
  const where = WHERE[e.location], home = [...new Set(r.carried?.map((c) => c.name))];
  switch (r.reason) {
    case "friend": {
      const here = r.friends?.names ?? [], sold = isGone(e.status);
      return {
        ...base, title: `For ${list([...here, ...home])}: ${base.title}`,
        ask: [
          here.length ? `${list(here)} ${here.length > 1 ? "are" : "is"} looking for this ${e.name}. Have a look for them.` : "",
          ...(r.carried ?? []).map((c) => (c.want ? `${c.name} wants “${c.want}”.` : "")), sold ? "Marked sold." : home.length || e.location === "behind_case" ? where : "", home.length && !sold ? TERMS[e.intent] : "",
        ].filter(Boolean).join(" "),
      };
    }
    case "held": return { ...base, ask: `Held for you. Give your name and ask to see it. ${TERMS[e.intent]}`.trim() };
    case "asked": return { ...base, ask: `You asked them to hold it and they have not answered yet. ${e.status === "reserved" ? "It is held for someone else right now." : where}` };
    default: {
      if (e.status === "reserved") return { ...base, ask: "Held for someone else right now. Ask what happens if they do not come." };
      const pc = e.intent === "pc";
      const why = [r.reason === "want" ? `You want “${r.query}”. ${setWords(r.query, e)}`.trim() : r.query, r.friends ? `${list(r.friends.names)} ${r.friends.names.length > 1 ? "are" : "is"} looking for it too.` : "", home.length ? `${list(home)} ${home.length > 1 ? "want" : "wants"} it too.` : ""].filter(Boolean).join(" ");
      const lot = lots.get(e.show_card_id);
      if (lot) return { ...base, href: `/shows/${show.slug}/lots/${lot.lot_id}`, ask: `${why} It goes together with others in a lot of ${lot.size}: ask about the lot, or look for somebody to split it with.`.trim() };
      return { ...base, ask: [pc ? (e.location === "behind_case" ? "Behind the case." : "") : where, TERMS[e.intent], why, r.called ? `They say: ${LAST_CALL_PHRASE}.` : ""].filter(Boolean).join(" ") };
    }
  }
}

function tradeItem(t: TradeView, reasons: Reason[], reason: "trade" | "offer", day: string): WalkItem {
  const give = t.give.map(shortName);
  const get = t.get.filter((c) => !c.gone).map(shortName);
  const eta = reasons.find((r) => r.eta)?.eta ?? "";
  const base = { key: `trade:${t.id}`, reason, cards: reasons.map((r) => r.entry as WalkCard), bring: give, eta, href: `/inbox/${t.thread_id}#trade-${t.id}`, ...facts(reasons, day) };
  if (reason === "offer") {
    return {
      ...base, title: `Trade still open: bring your ${list(give)} in case`,
      ask: `${t.i_proposed ? `${t.vendor_name} has not answered your proposal` : "They are waiting for your answer"}: your ${list(give)} for their ${list(get)}. You can settle it at the table.`,
    };
  }
  const problems = [
    ...t.get.filter((c) => c.gone).map((c) => `Their ${shortName(c)} ${c.gone}.`),
    ...t.get.filter((c) => !c.gone && c.location === "off_site").map((c) => `Their ${shortName(c)} is not at the show.`),
    ...t.give.filter((c) => c.gone).map((c) => `Your ${shortName(c)} ${c.gone}.`),
  ];
  return {
    ...base, title: `Trade agreed: bring your ${list(give)}`,
    ask: [`You get their ${list(get)}.`, ...problems, problems.length ? "Talk it over before you hand anything over." : ""].filter(Boolean).join(" "),
  };
}

/** Between two it is a swap. */
const tradeTitle = (size: number) => (size === 2 ? "Swap" : "Three-way trade");
function loopItem(l: LoopStop, r: Reason, show: Show, day: string): WalkItem {
  return {
    key: `loop:${l.id}`, reason: "loop", cards: [r.entry as WalkCard], bring: [l.give], eta: "", href: `/shows/${show.slug}/loops#loop-${l.id}`,
    ...facts([r], day), meet: { who: list([l.host_name, ...l.others]), what: `you leave with ${l.get} for your ${l.give}` },
    title: `${tradeTitle(l.size)}: bring your ${l.give}`,
    ask: `Meet ${list([l.host_name, ...l.others])} here at ${clockText(l.minute)}. You leave with ${l.get}.`,
  };
}

function lotItem(l: LotStop, r: Reason, show: Show, day: string): WalkItem {
  return {
    key: `lot:${l.id}`, reason: "lot", cards: [r.entry as WalkCard], bring: [], eta: "", href: `/shows/${show.slug}/lots/${l.lot_id}`,
    ...facts([r], day), meet: { who: list(l.others), what: `you share the lot “${l.name}”` },
    title: `Split the lot “${l.name}”: ${l.mine} of ${l.size} cards are yours`,
    ask: `Meet ${list(l.others)} here at ${clockText(l.minute)}. ${l.held ? "The lot is held for you all." : "The vendor has not said yet whether they hold it."}`,
  };
}

/** One line per card, and one per trade however many cards it has. */
function toItems(reasons: Reason[], show: Show, day: string, lots: ReadonlyMap<number, LotTag>): WalkItem[] {
  // What is for another day, or held for somebody else, goes under what they came for.
  const place = (r: Reason) => RANK[r.reason] + (r.pulls || r.trade ? 0 : 10);
  const sorted = [...reasons].sort((a, b) => place(a) - place(b));
  const out: WalkItem[] = [];
  const seen = new Set<number>();
  for (const r of sorted) {
    if (r.loop) { out.push(loopItem(r.loop, r, show, day)); continue; }
    if (r.lot) { out.push(lotItem(r.lot, r, show, day)); continue; }
    if (!r.trade) { out.push(toItem(r, show, day, lots)); continue; }
    if (seen.has(r.trade.id)) continue;
    seen.add(r.trade.id);
    out.push(tradeItem(r.trade, sorted.filter((o) => o.trade?.id === r.trade!.id), r.reason as "trade" | "offer", day));
  }
  return out;
}

function span(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.floor(m / 60);
  const rest = Math.round((m % 60) / 5) * 5;
  if (rest === 60) return `${h + 1} hours`;
  return `${h} hour${h === 1 ? "" : "s"}${rest ? ` ${rest} minutes` : ""}`;
}

/** The earliest time given for this day at one booth, and what to say about it. */
function timeAt(reasons: readonly Reason[], day: string, now: number | null): { window: TimeWindow; text: string; due: boolean } | null {
  const timed = reasons
    .filter((r) => r.when.window && r.when.day === day)
    .sort((a, b) => (a.when.window!.to ?? a.when.window!.from!) - (b.when.window!.to ?? b.when.window!.from!));
  if (!timed.length) return null;
  const { eta, when } = timed[0];
  const w = when.window!;
  const said = timed[0].loop || timed[0].lot ? `You all meet at ${clockText(w.from!)}.` : `You said “${eta}”.`;
  if (now === null) return { window: w, text: said, due: false };
  if (w.from !== null && now < w.from) return { window: w, text: w.from - now > EARLY ? said : `${said} You are ${span(w.from - now)} early.`, due: false };
  if (w.to !== null && now > w.to) return { window: w, text: `${said} It is ${clockText(now)} now.`, due: true };
  if (w.from !== null) return { window: w, text: `${said} That is about now.`, due: true };
  return { window: w, text: `${said} You have ${span(w.to! - now)}.`, due: w.to! - now <= 15 };
}

interface WalkSeen { show_card_id: number; show_vendor_id: number; title: string; vendor: string; booth: string }
const LEFT = "left";
const hasTable = (showId: number, s: WalkSeen) =>
  getDb().prepare("SELECT 1 FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' AND (sv.id = ? OR u.name = ?)").get(showId, s.show_vendor_id, s.vendor) !== undefined;
/**
 * What a card that was on the route is now. The number alone does not say: a vendor who leaves the show and comes back has the same card there under
 * another one, and a number of long ago can be another card's by now. So it is this card at this table, and one that can be had before one that is sold.
 */
function sameCardNow(showId: number, seen: readonly WalkSeen[], wanted: (showCardId: number) => boolean): (s: WalkSeen) => CaseEntry | null {
  const under = new Map(getCaseEntries(seen.map((s) => s.show_card_id)).map((e) => [e.show_card_id, e]));
  const isIt = (s: WalkSeen, e: CaseEntry) => shortName(e) === s.title && (e.show_vendor_id === s.show_vendor_id || e.vendor_name === s.vendor);
  const good = (s: WalkSeen) => { const e = under.get(s.show_card_id); return e && e.show_id === showId && isIt(s, e) && !isGone(e.status) ? e : null; };
  const rest = seen.filter((s) => !good(s));
  const others = !rest.length ? [] : getCaseEntries((getDb().prepare(
    `SELECT sc.id AS id FROM show_vendors sv CROSS JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id
     WHERE sv.show_id = ? AND sv.removed_at = '' AND CASE WHEN c.set_name = '' THEN c.name ELSE c.name || ' ' || c.set_name END IN (SELECT value FROM json_each(?))`,
  ).all(showId, JSON.stringify(rest.map((s) => s.title))) as { id: number }[]).map((r) => r.id));
  const rank = (e: CaseEntry, s: WalkSeen) => (wanted(e.show_card_id) ? 0 : !isGone(e.status) ? 1 : e.show_card_id === s.show_card_id ? 2 : 3);
  return (s) => good(s) ?? others.filter((e) => isIt(s, e)).sort((a, b) => rank(a, s) - rank(b, s) || b.show_card_id - a.show_card_id)[0] ?? null;
}

/** What a card that was on the route turned into. Null when the person already knows, because it was their own doing. */
function whatHappened(userId: number, e: CaseEntry | null, seen: WalkSeen, showId: number): string | null {
  const db = getDb();
  if (!e) return hasTable(showId, seen) ? `is no longer in ${seen.vendor}’s case` : LEFT;
  const loop = loopOutcome(userId, e.show_card_id);
  if (loop === "done") return null;
  if (loop === "off") return "is off your list: the trade fell through";
  const lot = lotOutcome(userId, e.show_card_id);
  if (lot === "done") return null;
  if (lot === "off") return "is off your list: the group splitting the lot fell through";
  const last = db.prepare("SELECT status FROM reservations WHERE show_card_id = ? AND requester_id = ? ORDER BY id DESC LIMIT 1").get(e.show_card_id, userId) as { status: string } | undefined;
  const trade = db
    .prepare("SELECT t.status FROM trades t JOIN trade_cards c ON c.trade_id = t.id WHERE c.show_card_id = ? AND t.attendee_id = ? ORDER BY t.id DESC LIMIT 1")
    .get(e.show_card_id, userId) as { status: string } | undefined;
  if (isGone(e.status)) return last?.status === "completed" || trade?.status === "completed" ? null : `has been ${e.status}`;
  if (e.location === "off_site") return "is no longer at the show";
  if (last?.status === "declined") return `is not being held for you: ${seen.vendor} turned the reservation down`;
  if (trade?.status === "cancelled") return "is off: the trade was stopped";
  if (e.status === "reserved" && last?.status !== "confirmed") return "is now held for someone else";
  return null;
}

function openShow(showId: number, at: Clock): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (showPhase(show, at) === "past") throw new ValidationError("This show has ended");
  return show;
}

const byBooth = (a: { booth: string; id: number }, b: { booth: string; id: number }) =>
  Number(isNoBooth(a.booth)) - Number(isNoBooth(b.booth)) || a.booth.localeCompare(b.booth, "en", { numeric: true, sensitivity: "base" }) || a.id - b.id;

interface Draft { id: number; /** show_vendors.id */ shop: number; vendor: string; digs: WalkDig[]; reasons: Reason[]; booth: string; labels: string[]; time: ReturnType<typeof timeAt>; weight: number }
/** The booths of one walk, before they are put in order. */
function draftStops(reasons: readonly Reason[], marks: Map<number, CardMark>, day: string, now: number | null, map: FloorMap | null, digs: readonly DigStop[], dug: ReadonlySet<number>, /** Chosen to come first: never left out. */ keep: readonly number[] = []): { drafts: Draft[]; more: number } {
  const todo = groupByStop(reasons.filter((r) => !isDone(r, marks)));
  const index = map && indexOf(map);
  const boxes = new Map(digs.filter((d) => !dug.has(d.show_vendor_id)).map((d) => [d.show_vendor_id, d]));
  let drafts = [...todo].filter(([, rs]) => rs.some((r) => r.pulls)).map(([id, rs]): Draft => {
    const { booth, vendor_name: vendor, show_vendor_id: shop } = (rs.find((r) => r.entry.at_table) ?? rs[0]).entry, dig = boxes.get(shop);
    boxes.delete(shop); // with the first of their tables
    // A hold for tomorrow is listed at the booth, and does not set a time for today.
    return {
      id, shop, vendor, digs: dig?.boxes ?? [], reasons: rs, booth, labels: index ? matchBooths(booth, index) : [], time: timeAt(rs, day, now),
      weight: Math.min(...rs.filter((r) => r.pulls).map((r) => RANK[r.reason])) - rs.length / 1000,
    };
  });
  // A table done for its box alone still counts, or the next box would come up for as long as there is one.
  const own = new Set(drafts.map((d) => d.shop)), visited = new Set(reasons.map((r) => r.entry.show_vendor_id));
  const room = MAX_DIGS - digs.filter((d) => dug.has(d.show_vendor_id) && !visited.has(d.show_vendor_id)).length;
  for (const d of [...boxes.values()].filter((b) => !own.has(b.show_vendor_id)).slice(0, Math.max(0, room))) {
    drafts.push({ id: d.show_vendor_id, shop: d.show_vendor_id, vendor: d.vendor, digs: d.boxes, reasons: [], booth: d.booth, labels: index ? matchBooths(d.booth, index) : [], time: null, weight: RANK.call + 1 });
  }
  const more = Math.max(0, drafts.length - MAX_WALK_STOPS);
  if (more) drafts = drafts.sort((a, b) => Number(keep.some((k) => isStop(b.id, k))) - Number(keep.some((k) => isStop(a.id, k))) || a.weight - b.weight || a.id - b.id).slice(0, MAX_WALK_STOPS);
  return { drafts: drafts.sort(byBooth), more };
}
/**
 * Of the stops that are only for friends at home, those that wait until the own ones are done, in the order to walk them. None, when all of
 * them together are no longer a way round than a full aisle is worth (detour, as for a crowd); one next to an own stop or on the way there is never late.
 */
function afterOwn(drafts: readonly Draft[], only: readonly number[], map: FloorMap | null, here: string | null, always = false): number[] {
  const own = drafts.filter((d) => !only.includes(d.id));
  if (!only.length || !own.length) return [];
  if (!map) return [...only];
  const plan = (from: string | null, of: readonly Draft[]) => planRoute({ map, here: from, stops: of.map((d) => ({ id: d.id, booths: d.labels })) });
  const squares = (legs: readonly { path: Cell[] }[]) => legs.reduce((n, l) => n + Math.max(0, l.path.length - 1), 0);
  const base = plan(here, own), all = plan(here, drafts);
  if (!always && squares(all.legs) - squares(base.legs) <= detour(squares(base.legs))) return [];
  const near = new Nearby(map);
  const far = drafts.filter((d) => only.includes(d.id) && (always || !own.some((o) => near.close(o.labels, d.labels)) && !base.legs.some((l) => near.passes(l.path, d.labels))));
  const rest = plan(base.legs.at(-1)?.booth ?? here, far);
  return [...rest.legs.map((l) => l.id), ...rest.unreachable];
}
const indexes = new WeakMap<FloorMap, BoothIndex>();
function indexOf(map: FloorMap): BoothIndex {
  let index = indexes.get(map);
  if (!index) indexes.set(map, (index = boothIndex(map.booths.map((b) => b.label))));
  return index;
}
/** Where the walk starts: the booth they said they are at, their own table, or null for the entrance. */
function startsAt(userId: number, showId: number, state: WalkRow | null, map: FloorMap | null): { here: string; from: string | null } {
  if (!map) return { here: "", from: null };
  const index = indexOf(map);
  // A vendor walking their own show starts from their own table.
  const own = matchBooths(getRegistration(userId, showId)?.booth ?? "", index)[0];
  const here = state?.here && [...index.values()].includes(state.here) ? state.here : "";
  return { here, from: here || (state?.here === ENTRANCE ? null : own) || null };
}

/** The person's whole walk at a show, ready to be shown. `news`: what came in, when the caller has read that already. */
export function getWalk(userId: number, showId: number, at: Clock = new Date(), lastCall?: readonly CalledCard[], news?: CameIn): Walk {
  const walk = walkFrom(userId, showId, at, new Read(), lastCall);
  // A card that lies in a box is asked for as its own page says, and not looked for in the glass.
  const inCase = walk.stops.flatMap((s) => s.items.filter((i) => i.ask.includes(WHERE.on_floor))), lies = buyerPlaces(inCase.flatMap((i) => i.cards as CaseEntry[]));
  for (const i of inCase) { const line = lies.get(i.cards[0].show_card_id); if (line) i.ask = i.ask.replace(WHERE.on_floor, `${line}.`); }
  if (walk.phase !== "live") return walk;
  const { since } = news ?? cameIn(getShow(showId)!, userId, at);
  // A new card brings a stop back only when it is on it: then it is one of theirs. Anything else new there is said where the stop is done.
  for (const s of walk.stops) {
    const n = since.get(s.show_vendor_id);
    if (n && forThem(s, n).length) s.since = n;
  }
  for (const d of walk.done) d.since = since.get(d.show_vendor_id);
  return walk;
}
/** Of what is new at a stop, the cards that they want, saved or need for a set. */
export function forThem(stop: Pick<WalkStop, "items">, since: Since): WalkCard[] {
  return stop.items.flatMap((i) => (i.tie && i.tie !== "looked" && since.cards.includes(i.cards[0]?.show_card_id) ? [i.cards[0]] : []));
}
function walkFrom(userId: number, showId: number, at: Clock, read: Read, lastCall?: readonly CalledCard[]): Walk {
  const db = getDb();
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const phase = showPhase(show, at);
  const today = showToday(show.timezone, at);
  const day = phase === "live" ? today : show.starts_on;
  const now = phase === "live" ? minuteAt(show, at) : null;
  const map = getShowMap(showId);
  const empty: Walk = { phase, day, map, start: null, here: "", stops: [], done: [], total: 0, more: 0, gone: [], aside: [], bring: [], called: 0, holes: null, note: null, crowd_note: null, empty: null, left: null, along: null, chosen: [], moved: [] };
  if (phase === "past") return empty;

  const { reasons, have, marks, aside, called, holes, along } = collect(userId, show, day, at, lastCall, read);
  const row = db.prepare("SELECT here, next_vendor, day, dug, chosen FROM walks WHERE user_id = ? AND show_id = ?").get(userId, showId) as WalkRow | undefined;
  // Where somebody stood yesterday says nothing about today.
  const state = row && phase === "live" && row.day === today ? row : null;

  const put = state
    ? db
        .prepare("SELECT k.show_vendor_id AS id, k.stops FROM walk_skips k JOIN show_vendors sv ON sv.id = k.show_vendor_id WHERE k.user_id = ? AND sv.show_id = ? AND sv.removed_at = '' ORDER BY k.skipped_at, k.show_vendor_id")
        .all(userId, showId) as { id: number; stops: string }[]
    : [];
  const digs = read.once("digs", () => digStops(userId, showId)), dug = dugAt(row);
  const breaks = phase === "live" ? breaksAt(show, at) : new Map<number, BoothBreak>();
  // Nobody comes to that table today: no stop, and nobody else's stop is pushed off the list by it.
  const notToday = (id: number) => isNotToday(breaks.get(id));
  const { drafts, more } = draftStops(reasons.filter((r) => !notToday(r.entry.show_vendor_id)), marks, day, now, map, digs.filter((d) => !notToday(d.show_vendor_id)), dug, idsOf(row?.chosen));
  const skips = put.flatMap((r) => (r.stops ? r.stops.split(",").map(Number) : drafts.some((d) => d.shop === r.id) ? drafts.filter((d) => d.shop === r.id).map((d) => d.id) : [r.id]));
  for (const [id, r] of new Map(reasons.filter((x) => x.pulls && !isDone(x, marks) && notToday(x.entry.show_vendor_id)).reverse().map((x) => [x.entry.show_vendor_id, x]))) {
    const kept = reasons.some((x) => x.entry.show_vendor_id === id && x.reason === "held");
    aside.push({ key: `today:${id}`, title: r.entry.vendor_name, text: `${backWords(breaks.get(id)!.about)}.${kept ? " What they hold for you stays on hold." : ""}`, href: `/shows/${show.slug}/vendors/${id}` });
  }
  const { here, from } = startsAt(userId, showId, state, map);
  const opens = (phase === "live" ? doorsNow(show, at)?.opens : opensOn(show, day)) ?? DOORS;
  const start = now === null ? opens : Math.max(now, opens);
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const stopNow = (id: number) => (byId.has(id) ? id : drafts.find((d) => isStop(d.id, id))?.id ?? id);
  const next = state?.next_vendor, first = next == null ? next : stopNow(next);
  // What they chose stays first until they have been there, put it off or take it back.
  const chosen = [...new Set(idsOf(row?.chosen).map(stopNow))].filter((id) => byId.has(id) && !skips.includes(id));
  /** Who is away, by stop. */
  const awayFrom = new Map(drafts.flatMap((d) => { const b = breaks.get(d.shop); return b ? [[d.id, b] as const] : []; }));
  const isAway = awayFrom.size > 0;
  const traffic = phase === "live" && drafts.length > 1 ? crowdFor(userId, show, map, at) : null;
  let crowdNote: string | null = null;
  const theirs = drafts.filter((d) => d.reasons.some((r) => r.carried) && !d.digs.length && d.reasons.every((r) => !r.pulls || r.reason === "friend")), onlyFor = theirs.map((d) => d.id);
  // Their own stops first. A stop that is only for a friend at home stays where it is on the way, and otherwise comes after them.
  const early = drafts.filter((d) => d.reasons.length), digging = drafts.filter((d) => !d.reasons.length && !skips.includes(d.id)).map((d) => d.id);
  const lateFor = afterOwn(early, onlyFor.filter((id) => !skips.includes(id)), map, from);
  // A table with nothing but a box always does: digging takes long, and what is on hold or listed comes first.
  const late = [...lateFor, ...afterOwn(drafts, digging, map, from, true)];
  /** `wait`: with the empty tables as they are. False: as if everybody were there. `round`: may go round full aisles. */
  const route = (wait: boolean, pin: number | null, round = false, then: readonly number[] = chosen) => {
    const heads = [...(pin === null ? [] : [pin]), ...then.filter((id) => id !== pin)];
    const plan = map && planRoute({
      map, here: from, now: start, first: heads, last: [...late.filter((id) => !heads.includes(id)), ...skips],
      stops: drafts.map((d) => ({ id: d.id, booths: d.labels, window: d.time?.window, back: wait ? awayFrom.get(d.id)?.minute : null })),
      crowd: round && traffic ? traffic.crowd(drafts.map((d) => ({ id: d.id, booths: d.labels })), given, start, (line) => { crowdNote = line; }) : null,
    });
    let rest = plan ? plan.unreachable : drafts.map((d) => d.id);
    if (wait && rest.some((id) => awayFrom.has(id))) {
      rest = putOff(rest, new Map([...awayFrom].map(([id, b]) => [id, b.minute])), start + (plan?.legs.length ?? 0) * MINUTES_PER_TALK);
    }
    const planned = [...(plan?.legs.map((l) => l.id) ?? []), ...rest];
    const order = [
      // Off the map there is no route to keep it first, so it is done here.
      ...heads.filter((id) => planned.includes(id) && !skips.includes(id)),
      ...planned.filter((id) => !heads.includes(id) && !skips.includes(id) && !late.includes(id)),
      ...late.filter((id) => !heads.includes(id) && planned.includes(id)),
      ...skips.filter((id) => planned.includes(id)),
    ];
    return { plan, order };
  };
  // The order they have been given stays as it is while they walk: what they said last (writeDues), or before that what they were shown.
  // Another first stop, or none any more: the rest goes the shortest way from there.
  const given = !traffic || read.once("afresh", () => false) ? [] : state
    ? keptHere<{ id: number }>("SELECT d.show_vendor_id AS id FROM walk_dues d JOIN show_vendors sv ON sv.id = d.show_vendor_id WHERE d.user_id = ? AND sv.show_id = ? AND d.left_at <> 'demo' ORDER BY d.due_at", userId, showId).flatMap((r) => { const of = drafts.filter((d) => d.shop === r.id); return of.length ? of.map((d) => d.id) : [r.id]; })
    : chosen.length ? [] : traffic.order ?? [];
  // Shown a route and not tapped anything: on the way to its first stop, unless nobody is there or a time has come up since.
  const sent = !state && traffic?.first != null && byId.has(traffic.first) && !awayFrom.has(traffic.first) && !drafts.some((d) => d.time && !given.includes(d.id)) ? traffic.first : null;
  const { plan, order } = route(true, first ?? (chosen.length ? null : sent), true);
  const shortest = chosen.length ? route(true, null, false, []).order : [];
  const moved = order.filter((id) => !chosen.includes(id) && !skips.includes(id) && chosen.some((c) => shortest.indexOf(id) < shortest.indexOf(c) && order.indexOf(c) < order.indexOf(id)));
  const legs = new Map(plan?.legs.map((l) => [l.id, l]));

  const doneBy = [...marks.values()].filter((m) => m.done_at);
  const doneEntries = new Map(getCaseEntries(doneBy.map((m) => m.show_card_id)).map((e) => [e.show_card_id, e]));
  const finished = groupByStop(
    doneBy.flatMap((m) => {
      const entry = doneEntries.get(m.show_card_id);
      return entry ? [{ entry, at: m.done_at! }] : [];
    }).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)),
  );
  const met = read.once("wants", () => new Map<number, Want[]>());
  const done = [...finished].filter(([id]) => !byId.has(id)).map(([id, cards], i): WalkDone => ({
    id, show_vendor_id: shopOf(id), vendor_name: cards[0].entry.vendor_name, booth: (cards.find((c) => c.entry.at_table) ?? cards[0]).entry.booth, number: i + 1, cards: cards.map((c) => cardTitle(c.entry)),
    seen: { at: Date.parse(cards[cards.length - 1].at), cards: cards.map((c) => c.entry as WalkCard), wants: Object.fromEntries(cards.flatMap((c) => { const w = met.get(c.entry.show_card_id); return w ? [[c.entry.show_card_id, w.map(wantOn)]] : []; })) },
  }));

  for (const d of digs) {
    if (!dug.has(d.show_vendor_id) || drafts.some((x) => x.shop === d.show_vendor_id)) continue;
    const words = d.boxes.map((b) => digWords(b)), had = done.find((x) => x.show_vendor_id === d.show_vendor_id);
    if (had) had.cards.push(...words);
    else done.push({ id: d.show_vendor_id, show_vendor_id: d.show_vendor_id, vendor_name: d.vendor, booth: d.booth, number: done.length + 1, cards: words });
  }

  const lots = lotTags(drafts.flatMap((d) => d.reasons.map((r) => r.entry.show_card_id)));
  const stops = order.map((id, i): WalkStop => {
    const d = byId.get(id)!;
    const leg = legs.get(id);
    const off = isNoBooth(d.booth) ? `${d.vendor} has not given a booth number. Ask at the entrance, or message them.`
      : !map ? "" : d.labels.length ? `There is no open way to ${d.booth} on the map. Follow the booth numbers.` : `Booth ${d.booth} is not on the map. Follow the booth numbers, or ask at the entrance.`;
    const booth = leg?.booth ?? d.booth, was = boothWas(d.shop, booth, at);
    return {
      id, show_vendor_id: d.shop, vendor_name: d.vendor, booth, ...(was && { was }), number: done.length + i + 1,
      items: toItems(d.reasons, show, day, lots), digs: d.digs, timing: d.time?.text ?? null, due: d.time?.due ?? false, skipped: skips.includes(id),
      path: leg?.path ?? [], directions: leg?.steps ?? (off ? [off] : []), on_map: Boolean(leg),
      away: awayFrom.get(id) ?? null, not_before: Math.max(awayFrom.get(id)?.minute ?? 0, d.time?.window.from ?? 0) || null,
    };
  });

  // An order of their own is not kept as the one they were given: "Back to the shortest way" goes back to that.
  if (traffic && !state && plan && !chosen.length) {
    const ahead = plan.legs.filter((l) => !skips.includes(l.id));
    const minutes = new Map(arrivals(ahead.map((l) => ({ id: l.id, squares: Math.max(0, l.path.length - 1), from: byId.get(l.id)!.time?.window.from ?? null })), start).map((a) => [a.id, a.minute]));
    traffic.hand(ahead.map((l) => ({ id: l.id, booths: byId.get(l.id)!.labels, minute: minutes.get(l.id)! })), order);
  }

  const current = new Set(drafts.flatMap((d) => d.reasons.filter((r) => r.pulls).map((r) => r.entry.show_card_id)));
  const listed = new Set(reasons.map((r) => r.entry.show_card_id));
  const seen = db.prepare("SELECT * FROM walk_seen WHERE user_id = ? AND show_id = ? ORDER BY title").all(userId, showId) as WalkSeen[];
  const isNow = seen.length ? sameCardNow(showId, seen, (id) => current.has(id)) : null, told = new Set<string>();
  const gone = seen.flatMap((s): WalkGone[] => {
    const e = isNow!(s), id = e?.show_card_id ?? 0;
    if (current.has(id) || have.has(id) || marks.get(id)?.done_at) return [];
    // Still a reason, only for another day or behind someone else's hold.
    if (listed.has(id) && reasons.find((r) => r.entry.show_card_id === id)!.pulls) return [];
    const what = whatHappened(userId, e, s, showId);
    // It was on their route under each number it had: before the vendor left, and after they came back.
    if (!what || told.has(`${s.vendor} ${s.title}`)) return [];
    told.add(`${s.vendor} ${s.title}`);
    if (what === LEFT) return [{ show_card_id: s.show_card_id, text: `${s.title} is not here any more: ${s.vendor} does not have a table at this show now.` }];
    // The table too: a vendor who left and came back has another number and maybe another booth. Whatever keeps them on the walk, a hold as well, they are still on it.
    const stop = drafts.find((d) => d.shop === (e?.show_vendor_id ?? s.show_vendor_id)) ?? drafts.find((d) => d.shop === s.show_vendor_id) ?? (e ? undefined : drafts.find((d) => d.vendor === s.vendor));
    const booth = !stop || drafts.some((d) => d.shop === stop.shop && d.booth === s.booth) ? s.booth : stop.booth, place = isNoBooth(booth) ? s.vendor : `${s.vendor} (${booth})`;
    return [{ show_card_id: s.show_card_id, text: `${s.title} ${what}. ${stop ? `${place} is still on your route for the rest.` : `${place} is off your route.`}` }];
  });

  const bring = stops.flatMap((s) => s.items.flatMap((i) => i.bring.map((name) => ({ name, vendor_name: s.vendor_name, booth: s.booth, sure: i.reason === "trade" || i.reason === "loop" }))));
  bring.sort((a, b) => Number(b.sure) - Number(a.sure));

  /** What the empty tables do to this route. */
  function detours(): Pick<Walk, "note" | "empty" | "left"> {
    const out: Pick<Walk, "note" | "empty" | "left"> = { note: null, empty: null, left: null };
    if (!isAway) return out;
    const stopOf = new Map(stops.map((s) => [s.id, s]));
    const nameOf = (id: number) => stopOf.get(id)!.vendor_name;
    const steps = map ? stepsFrom(map, here ? [here] : null) : null;
    const instead = (id: number): WalkInstead => ({ show_vendor_id: id, vendor_name: nameOf(id), booth: stopOf.get(id)!.booth, steps: steps?.(byId.get(id)!.labels) ?? null });

    const plain = route(false, first ?? null).order;
    // What a full aisle moved is not the break's doing.
    const waited = plan?.plain ?? order;
    for (const id of plain) {
      if (!awayFrom.has(id) || skips.includes(id)) continue;
      const sooner = order.slice(0, order.indexOf(id)).find((o) => plain.indexOf(o) > plain.indexOf(id) && waited.indexOf(o) < waited.indexOf(id));
      if (sooner === undefined) continue;
      out.note = `${nameOf(id)} is back about ${awayFrom.get(id)!.about}, ${sooner === order[0] ? `so you’ll see ${nameOf(sooner)} first` : `so ${nameOf(sooner)} comes before them`}.`;
      break;
    }
    const atStop = here ? stops.find((s) => s.away && byId.get(s.id)!.labels.includes(here)) : undefined;
    if (atStop) {
      const others = stops.filter((s) => !s.away && !s.skipped).map((s) => instead(s.id));
      const near = others.length ? others.reduce((a, b) => ((b.steps ?? Infinity) < (a.steps ?? Infinity) ? b : a)) : null;
      out.empty = { stop: atStop, away: atStop.away!, reminded: reminded(userId, atStop.away!.id), instead: near };
    }
    const next = stops[0];
    if (next?.away && next !== atStop) {
      const free = next.id === first || chosen.includes(next.id) ? route(true, null, false, chosen.filter((id) => id !== next.id && !awayFrom.has(id))).order[0] : next.id;
      out.left = { stop: next, away: next.away, instead: free === next.id ? null : instead(free) };
    }
    return out;
  }
  return {
    phase, day, map, start: plan?.start ?? null, here, stops, done, total: done.length + stops.length, more, gone, aside, called, holes, crowd_note: crowdNote, chosen, moved,
    along: along?.names.length ? { ...along, stops: onlyFor.length, only: [...new Set(theirs.flatMap((d) => d.reasons.flatMap((r) => r.carried?.map((c) => c.name) ?? [])))], late: lateFor.length > 0 } : null, ...detours(),
    // A card in two proposals is carried once, for the surer one.
    bring: bring.filter((b, i) => bring.findIndex((o) => o.name === b.name) === i),
  };
}

export interface WalkOverview {
  /** Booths still to walk to. */
  booths: number;
  /** Show card id -> "saved" when added by hand, "listed" when it is on the walk for another reason. */
  cards: Record<number, "saved" | "listed">;
}
/** For the show page and the "Add to my walk" buttons: what is planned, without working out a route. */
export function walkOverview(userId: number, showId: number, at: Clock = new Date()): WalkOverview {
  const show = getShow(showId);
  if (!show || showPhase(show, at) === "past") return { booths: 0, cards: {} };
  const { reasons, marks } = collect(userId, show, showPhase(show, at) === "live" ? showToday(show.timezone, at) : show.starts_on, at);
  const cards: WalkOverview["cards"] = {};
  for (const r of reasons) {
    const saved = marks.get(r.entry.show_card_id)?.saved_at;
    if (saved || (r.pulls && r.reason !== "friend")) cards[r.entry.show_card_id] = saved ? "saved" : "listed";
  }
  return { booths: groupByStop(reasons.filter((r) => r.pulls && !isDone(r, marks))).size, cards };
}

/** The booths somebody still has to walk to today, and the one they are at, without working out a route. For ./eyes. */
export function boothsAhead(userId: number, show: Show, at: Clock = new Date()): { stops: { show_vendor_id: number; booth: string }[]; here: string; day: string } {
  const today = showToday(show.timezone, at);
  const { reasons, marks } = collect(userId, show, today, at);
  const row = getDb().prepare("SELECT here, day FROM walks WHERE user_id = ? AND show_id = ?").get(userId, show.id) as Pick<WalkRow, "here" | "day"> | undefined;
  const stops = groupByStop(reasons.filter((r) => r.pulls && !isDone(r, marks)));
  return { stops: [...stops].map(([id, rs]) => ({ show_vendor_id: shopOf(id), booth: (rs.find((r) => r.entry.at_table) ?? rs[0]).entry.booth })), here: row?.day === today && row.here !== ENTRANCE ? row.here : "", day: row?.day ?? "" };
}

/** One card at one booth that is on somebody's list for a reason, as the walk sees it. For ./handshake. */
export interface BoothReason { entry: CaseEntry; reason: WalkReason; /** The want's words, or what a saved card is for. */ query: string }
export function reasonsAt(userId: number, showVendorId: number, show: Show, at: Clock = new Date()): BoothReason[] {
  const { reasons, marks } = collect(userId, show, showPhase(show, at) === "live" ? showToday(show.timezone, at) : show.starts_on, at);
  return reasons
    // A card they only picked to go and look at, and have looked at.
    .filter((r) => r.entry.show_vendor_id === showVendorId && r.reason !== "friend" && !(r.reason === "saved" && isDone(r, marks)))
    .sort((a, b) => RANK[a.reason] - RANK[b.reason])
    .map(({ entry, reason, query }) => ({ entry, reason, query }));
}

/** Put a card on your walk. It has to be at the show, still to be had, and not your own. */
export function addToWalk(userId: number, showCardId: number, at: Clock = new Date()): void {
  const e = getCaseEntry(showCardId);
  if (!e) throw new NotFoundError("That card is not in a case");
  if (e.vendor_id === userId) throw new NotAllowedError("That is your own card");
  openShow(e.show_id, at);
  if (isGone(e.status)) throw new ValidationError(`That card has been ${e.status}`);
  if (e.location === "off_site") throw new ValidationError("That card is not at the show, so there is no booth to walk to");
  const marks = marksFor(userId, e.show_id), others = (ids: Iterable<number>) => [...ids].filter((id) => id !== showCardId).length;
  if (others([...marks.values()].flatMap((m) => (m.saved_at ? [m.show_card_id] : []))) >= MAX_WALK_CARDS && others(savedNow(userId, e.show_id, marks)) >= MAX_WALK_CARDS) throw new ValidationError(`A walk holds ${MAX_WALK_CARDS} added cards. Take one off to make room.`);
  // Adding it again after a visit means going back.
  getDb()
    .prepare("INSERT INTO walk_cards (user_id, show_card_id, saved_at, hole) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, show_card_id) DO UPDATE SET saved_at = excluded.saved_at, hole = excluded.hole, done_at = NULL")
    .run(userId, showCardId, nowIso(), fillsHole(userId, [showCardId]).size);
}

/** Several cards at one show in one tap ("Finish my set", or a vendor buying `forShow`, a later show). Cards that are gone, at home or your own are passed over; it stops when the walk is full. */
export function addManyToWalk(userId: number, showId: number, showCardIds: readonly number[], at: Clock = new Date(), forShow: number | null = null): { added: number; full: boolean } {
  openShow(showId, at);
  const now = nowIso();
  const ids = cleanIds(showCardIds).slice(0, 500), saved = savedNow(userId, showId, marksFor(userId, showId)), holes = fillsHole(userId, ids);
  let room = MAX_WALK_CARDS - saved.size;
  const out = { added: 0, full: false };
  const add = getDb().prepare("INSERT INTO walk_cards (user_id, show_card_id, saved_at, hole, for_show) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, show_card_id) DO UPDATE SET saved_at = excluded.saved_at, hole = excluded.hole, done_at = NULL, for_show = excluded.for_show");
  tx(() => {
    for (const e of getCaseEntries(ids)) {
      if (e.show_id !== showId || e.vendor_id === userId || isGone(e.status) || e.location === "off_site") continue;
      if (saved.has(e.show_card_id)) continue;
      if (room <= 0) { out.full = true; break; }
      add.run(userId, e.show_card_id, now, Number(holes.has(e.show_card_id)), forShow);
      out.added++;
      room--;
    }
  });
  return out;
}

/** Take off a card you added. It stays when your want list or a reservation asks for it too. */
export function removeFromWalk(userId: number, showCardId: number): void {
  const db = getDb();
  tx(() => {
    db.prepare("UPDATE walk_cards SET saved_at = NULL, for_show = NULL WHERE user_id = ? AND show_card_id = ?").run(userId, showCardId);
    db.prepare("DELETE FROM walk_cards WHERE user_id = ? AND show_card_id = ? AND saved_at IS NULL AND done_at IS NULL").run(userId, showCardId);
    db.prepare("DELETE FROM walk_seen WHERE user_id = ? AND show_card_id = ?").run(userId, showCardId);
  });
}

function setState(userId: number, showId: number, day: string, patch: { here?: string; next_vendor: number | null; chosen?: readonly number[] }): void {
  getDb()
    .prepare(
      `INSERT INTO walks (user_id, show_id, here, next_vendor, day, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, show_id) DO UPDATE SET
         here = CASE WHEN ? THEN excluded.here WHEN walks.day = excluded.day THEN walks.here ELSE '' END,
         next_vendor = excluded.next_vendor, day = excluded.day, updated_at = excluded.updated_at, chosen = COALESCE(?, walks.chosen)`,
    )
    .run(userId, showId, patch.here ?? "", patch.next_vendor, day, nowIso(), patch.here === undefined ? 0 : 1, patch.chosen?.join(",") ?? null);
}

/** Runs one step of a walk that is under way, then settles which booth comes next so the route does not change its mind. */
function step(userId: number, showId: number, at: Clock, act: (day: string, read: Read) => string | undefined, pin: number | null = null, /** Not done where they are: that table comes before the ones they chose. */ stays = true): Walk {
  const show = openShow(showId, at);
  const read = new Read();
  if (showPhase(show, at) !== "live") throw new ValidationError("The show has not started yet");
  const day = showToday(show.timezone, at);
  read.once("hall", () => hallOf(showId)); // see there: before the transaction
  read.once("digs", () => digStops(userId, showId));
  return tx(() => {
    const db = getDb();
    const row = db.prepare("SELECT day FROM walks WHERE user_id = ? AND show_id = ?").get(userId, showId) as { day: string } | undefined;
    if (row?.day !== day) clearSkips(userId, showId);
    const here = act(day, read);
    setState(userId, showId, day, { here, next_vendor: pin });
    if (here && here !== ENTRANCE) cameTo(userId, show, here, day, at, read);
    let walk = walkFrom(userId, showId, at, read);
    const { chosen } = walk, table = stays && pin === null && here && chosen.length ? walk.stops.findIndex((s) => s.booth === here && !s.skipped && !s.away) : 0;
    if (table > 0) { setState(userId, showId, day, { next_vendor: walk.stops[table].id }); walk = walkFrom(userId, showId, at, read); }
    setState(userId, showId, day, { next_vendor: walk.stops[0]?.id ?? null, chosen });
    writeDues(userId, walk, showId, show, new Date(at));
    return walk;
  });
}

/** They stand at this booth. When nobody is at the table, the vendor hears later that somebody came, and for what. */
function cameTo(userId: number, show: Show, booth: string, day: string, at: Clock, read: Read): void {
  const away = breaksAt(show, at);
  const map = away.size ? getShowMap(show.id) : null;
  if (!map) return;
  const index = indexOf(map);
  const of = getDb().prepare("SELECT booth FROM show_vendors WHERE id = ?");
  for (const b of away.values()) {
    if (matchBooths((of.get(b.show_vendor_id) as { booth: string }).booth, index).includes(booth)) noteCame(userId, b.id, cameFor(userId, show, b.show_vendor_id, day, at, read), at);
  }
}
function cameFor(userId: number, show: Show, showVendorId: number, day: string, at: Clock, read = new Read()): string[] {
  const { reasons } = collect(userId, show, day, at, undefined, read);
  return [...new Set(reasons.filter((r) => r.entry.show_vendor_id === showVendorId && r.pulls && r.reason !== "friend").sort((a, b) => RANK[a.reason] - RANK[b.reason]).map((r) => r.entry.name))];
}
/** "I'm at the booth" from the vendor's page, whether or not they are on a walk. */
export function atEmptyTable(userId: number, showId: number, showVendorId: number, at: Clock = new Date()): void {
  assertActive(userId);
  assertAtShow(showId, showVendorId);
  const show = openShow(showId, at);
  const away = breaksAt(show, at).get(showVendorId);
  if (!away) throw new ValidationError("They are back at their table already");
  const map = getShowMap(showId);
  const { booth } = getDb().prepare("SELECT booth FROM show_vendors WHERE id = ?").get(showVendorId) as { booth: string };
  const label = map ? matchBooths(booth, boothIndex(map.booths.map((b) => b.label)))[0] : undefined;
  if (label) step(userId, showId, at, () => label);
  else noteCame(userId, away.id, cameFor(userId, show, showVendorId, showToday(show.timezone, at), at), at);
}
/** "See Paldea Pulls first": this booth comes next. */
export function goNext(userId: number, showId: number, stop: number, at: Clock = new Date()): Walk {
  assertAtShow(showId, shopOf(stop));
  return step(userId, showId, at, () => {
    unskip(userId, stop);
    return undefined;
  }, stop);
}

/**
 * "Go here first" and, with null, "Back to the shortest way" (the page walk/order). A second choice comes before the first. It can be said
 * the evening before; nobody counts as on their way for it who has not taken a step today.
 */
export function goFirst(userId: number, showId: number, stop: number | null, at: Clock = new Date()): void {
  const show = openShow(showId, at), db = getDb();
  if (stop !== null) assertAtShow(showId, shopOf(stop));
  const row = db.prepare("SELECT day, chosen FROM walks WHERE user_id = ? AND show_id = ?").get(userId, showId) as Pick<WalkRow, "day" | "chosen"> | undefined;
  const write = () => {
    const chosen = stop === null ? [] : [stop, ...idsOf(row?.chosen).filter((id) => id !== stop)];
    db.prepare("INSERT INTO walks (user_id, show_id, updated_at, chosen) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, show_id) DO UPDATE SET chosen = excluded.chosen").run(userId, showId, nowIso(), chosen.join(","));
  };
  if (showPhase(show, at) !== "live" || row?.day !== showToday(show.timezone, at)) return write();
  step(userId, showId, at, (_day, read) => {
    read.once("afresh", () => true);
    if (stop !== null) unskip(userId, stop);
    write();
    return undefined;
  }, stop);
}

/** Squares between two booths when the map does not say. */
const SOME_WAY = 30;
/** About when this walk gets to each booth, for the vendors to know how many are coming (./away). `left`: when the person set off, `at`: now. */
function writeDues(userId: number, walk: Walk, showId: number, show: Show, left: Date, at: Date = left): void {
  const db = getDb();
  const had = new Map((db.prepare("SELECT d.show_vendor_id AS id, d.left_at, d.due_at FROM walk_dues d JOIN show_vendors sv ON sv.id = d.show_vendor_id WHERE d.user_id = ? AND sv.show_id = ?")
    .all(userId, showId) as { id: number; left_at: string; due_at: string }[]).map((d) => [d.id, `${d.left_at} ${d.due_at}`]));
  const put = db.prepare("INSERT INTO walk_dues (user_id, show_vendor_id, left_at, due_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, show_vendor_id) DO UPDATE SET left_at = excluded.left_at, due_at = excluded.due_at");
  const from = minuteAt(show, left);
  const due = (minute: number) => left.getTime() + (minute - from) * 60_000;
  const ahead = walk.stops.filter((s) => !s.skipped).map((s) => ({ id: s.id, squares: s.on_map ? Math.max(0, s.path.length - 1) : SOME_WAY, from: s.not_before }));
  const times = arrivals(ahead, from);
  const [set, none] = [left.toISOString(), db.prepare("DELETE FROM walk_dues WHERE user_id = ? AND show_vendor_id = ?")];
  // The walk is opened again and again, and mostly nothing about it has changed: only what has is written.
  // A vendor with two tables on it hears when somebody gets to the first.
  const told = new Set<number>();
  for (const { id: stop, minute } of times) {
    const id = shopOf(stop);
    if (told.has(id)) continue;
    told.add(id);
    const to = new Date(due(minute)).toISOString();
    if (had.get(id) !== `${set} ${to}`) put.run(userId, id, set, to);
    had.delete(id);
  }
  for (const id of had.keys()) none.run(userId, id);
  const booths = new Map(walk.stops.map((s) => [s.id, s.booth]));
  noteRoute(showId, userId, walk.here, times.map((t) => ({ booths: booths.get(t.id)!, at: due(t.minute) })), at.getTime());
}

const skippedStops = (userId: number, showVendorId: number): string | undefined =>
  (getDb().prepare("SELECT stops FROM walk_skips WHERE user_id = ? AND show_vendor_id = ?").get(userId, showVendorId) as { stops: string } | undefined)?.stops;
/** This stop is not put off any more. Another table of the same vendor may still be. */
function unskip(userId: number, stop: number): void {
  const shop = shopOf(stop), left = stop === shop ? [] : (skippedStops(userId, shop) ?? "").split(",").filter((s) => s && Number(s) !== stop);
  if (left.length) getDb().prepare("UPDATE walk_skips SET stops = ? WHERE user_id = ? AND show_vendor_id = ?").run(left.join(","), userId, shop);
  else getDb().prepare("DELETE FROM walk_skips WHERE user_id = ? AND show_vendor_id = ?").run(userId, shop);
}
function clearSkips(userId: number, showId: number): void {
  getDb().prepare("DELETE FROM walk_skips WHERE user_id = ? AND show_vendor_id IN (SELECT id FROM show_vendors WHERE show_id = ?)").run(userId, showId);
}
function assertAtShow(showId: number, showVendorId: number): void {
  const row = getDb().prepare("SELECT show_id FROM show_vendors WHERE id = ?").get(showVendorId) as { show_id: number } | undefined;
  if (row?.show_id !== showId) throw new NotFoundError("That vendor is no longer at this show");
}

/**
 * The booth on the map one stop of the route goes to, as getWalk would have it: what somebody who is done there now stands at. The
 * order of the route does not matter for that unless the vendor has two booths, so a route is not worked out only to be thrown away.
 */
function boothOf(userId: number, show: Show, stopId: number, day: string, at: Clock, read: Read): string | undefined {
  const map = getShowMap(show.id);
  if (!map) return undefined;
  const row = getDb().prepare("SELECT here, next_vendor, day, dug FROM walks WHERE user_id = ? AND show_id = ?").get(userId, show.id) as WalkRow | undefined;
  // Without a step taken today, looking at the route is also what counts them as on their way (./crowd).
  if (row?.day === day) {
    const { reasons, marks } = collect(userId, show, day, at, undefined, read);
    const { drafts } = draftStops(reasons, marks, day, minuteAt(show, at), map, read.once("digs", () => digStops(userId, show.id)), dugAt(row));
    const of = drafts.find((d) => isStop(d.id, stopId)), labels = of?.labels ?? [];
    if (!labels.length) return undefined;
    if (labels.length === 1) {
      const stops = drafts.map((d) => ({ id: d.id, booths: d.labels }));
      return reachable({ map, here: startsAt(userId, show.id, row, map).from, stops }).has(of!.id) ? labels[0] : undefined;
    }
  }
  const stop = walkFrom(userId, show.id, at, read).stops.find((s) => isStop(s.id, stopId));
  return stop?.on_map ? stop.booth : undefined;
}

/** Been through the boxes at this table, or not after all. */
function setDug(userId: number, showId: number, showVendorId: number, on: boolean): void {
  const db = getDb(), row = db.prepare("SELECT dug FROM walks WHERE user_id = ? AND show_id = ?").get(userId, showId) as Pick<WalkRow, "dug"> | undefined, dug = dugAt(row);
  if (dug.has(showVendorId) === on) return;
  if (on) dug.add(showVendorId); else dug.delete(showVendorId);
  db.prepare("INSERT INTO walks (user_id, show_id, updated_at, dug) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, show_id) DO UPDATE SET dug = excluded.dug").run(userId, showId, nowIso(), [...dug].join(","));
}
/** "Done here": everything the walk lists at this booth is seen to, and the person is now standing there. */
export function finishStop(userId: number, showId: number, stop: number, at: Clock = new Date()): Walk {
  const showVendorId = shopOf(stop);
  assertAtShow(showId, showVendorId);
  return step(userId, showId, at, (day, read) => {
    const db = getDb();
    const show = getShow(showId)!;
    const { reasons, marks } = collect(userId, show, day, at, undefined, read);
    const here = boothOf(userId, show, stop, day, at, read);
    const now = nowIso();
    const mark = db.prepare("INSERT INTO walk_cards (user_id, show_card_id, done_at) VALUES (?, ?, ?) ON CONFLICT (user_id, show_card_id) DO UPDATE SET done_at = excluded.done_at");
    const theirs = [...groupByStop(reasons.filter((r) => r.entry.show_vendor_id === showVendorId && !isDone(r, marks)))];
    const seen = theirs.filter(([id]) => isStop(id, stop));
    for (const r of seen.flatMap(([, rs]) => rs)) {
      // "Tomorrow morning" is still to come after a visit today. One they have put on this walk themselves is seen to all the same, or this stop
      // would never end; it comes up again on its day (collect).
      if (r.when.day && r.when.day > day && !r.pulls) continue;
      mark.run(userId, r.entry.show_card_id, now);
    }
    // The boxes are on the first of a vendor's tables, and the group hears of the vendor when nothing of theirs is left to see.
    if ((!theirs.length || seen.includes(theirs[0])) && read.once("digs", () => digStops(userId, showId)).some((d) => d.show_vendor_id === showVendorId)) setDug(userId, showId, showVendorId, true);
    if (seen.length === theirs.length) huntWalked(userId, showId, showVendorId, true, reasons.filter((r) => r.entry.show_vendor_id === showVendorId && r.friends && !r.friends.says).map((r) => r.entry.show_card_id));
    db.prepare("DELETE FROM walk_seen WHERE user_id = ? AND show_id = ? AND show_vendor_id = ?").run(userId, showId, showVendorId);
    unskip(userId, stop);
    return here;
  }, null, false);
}

/** Undo "Done here". */
export function reopenStop(userId: number, showId: number, stop: number, at: Clock = new Date()): Walk {
  const showVendorId = shopOf(stop);
  assertAtShow(showId, showVendorId);
  return step(userId, showId, at, () => {
    const db = getDb();
    if (stop === showVendorId) db.prepare("UPDATE walk_cards SET done_at = NULL WHERE user_id = ? AND show_card_id IN (SELECT id FROM show_cards WHERE show_vendor_id = ?)").run(userId, showVendorId);
    else {
      const seen = [...marksFor(userId, showId).values()].filter((m) => m.done_at).map((m) => m.show_card_id);
      const these = groupByStop(getCaseEntries(seen).filter((e) => e.show_vendor_id === showVendorId).map((entry) => ({ entry }))).get(stop) ?? [];
      db.prepare("UPDATE walk_cards SET done_at = NULL WHERE user_id = ? AND show_card_id IN (SELECT value FROM json_each(?))").run(userId, JSON.stringify(these.map((x) => x.entry.show_card_id)));
    }
    db.prepare("DELETE FROM walk_cards WHERE user_id = ? AND saved_at IS NULL AND done_at IS NULL").run(userId);
    setDug(userId, showId, showVendorId, false);
    huntWalked(userId, showId, showVendorId, false);
    return undefined;
  });
}

/** "Skip for now": this booth goes to the end of the route. */
export function skipStop(userId: number, showId: number, stop: number, at: Clock = new Date()): Walk {
  const showVendorId = shopOf(stop);
  assertAtShow(showId, showVendorId);
  return step(userId, showId, at, () => {
    const db = getDb();
    // Later than every other skip, even within the same millisecond.
    const last = db.prepare("SELECT MAX(skipped_at) AS at FROM walk_skips WHERE user_id = ?").get(userId) as { at: string | null };
    const now = nowIso();
    const when = last.at && last.at >= now ? new Date(Date.parse(last.at) + 1).toISOString() : now;
    const had = skippedStops(userId, showVendorId);
    const stops = stop === showVendorId || had === "" ? "" : [...new Set([...(had ?? "").split(",").filter(Boolean), String(stop)])].join(",");
    db.prepare("INSERT OR REPLACE INTO walk_skips (user_id, show_vendor_id, skipped_at, stops) VALUES (?, ?, ?, ?)").run(userId, showVendorId, when, stops);
    return undefined;
  });
}

/** A stamp from the PC trail (./stamps): the card is seen to, and the person is at its booth. Nothing happens when it is not on their walk. */
export function seenOnWalk(userId: number, showCardId: number, at: Clock = new Date()): void {
  const e = getCaseEntry(showCardId);
  const show = e && getShow(e.show_id);
  if (!e || !show || showPhase(show, at) !== "live" || !walkOverview(userId, show.id, at).cards[showCardId]) return;
  step(userId, show.id, at, (day, read) => {
    const here = boothOf(userId, show, stopAt(e.show_vendor_id, e.at_table ?? ""), day, at, read);
    getDb()
      .prepare("INSERT INTO walk_cards (user_id, show_card_id, done_at) VALUES (?, ?, ?) ON CONFLICT (user_id, show_card_id) DO UPDATE SET done_at = excluded.done_at")
      .run(userId, showCardId, nowIso());
    return here;
  });
}

/** Where they are, as far as the walk knows: a booth on the map, or null for the entrance. For ./best. */
export function standsAt(userId: number, show: Show, map: FloorMap | null, at: Clock = new Date()): string | null {
  const row = getDb().prepare("SELECT here, next_vendor, day, dug FROM walks WHERE user_id = ? AND show_id = ?").get(userId, show.id) as WalkRow | undefined;
  return startsAt(userId, show.id, row?.day === showToday(show.timezone, at) ? row : null, map).from;
}
/**
 * They bought this card (./bought): it is seen to, and they are at its booth. Whatever else they want at that table stays open, and it stays the
 * stop they are at. `write`: what the purchase changes on their want list. A card that was on no walk leaves the walk alone.
 * What it returns is for "Undo" (unboughtOnWalk): where they were and their first stop, before and after.
 */
export function boughtOnWalk(userId: number, e: CaseEntry, write: () => void, at: Clock = new Date()): string {
  const show = getShow(e.show_id);
  const on = show && showPhase(show, at) === "live" && walkOverview(userId, show.id, at).cards[e.show_card_id], stop = stopAt(e.show_vendor_id, e.at_table ?? "");
  if (!on) return write(), "";
  let was: Spot = ["", null];
  step(userId, show.id, at, (day) => {
    was = [spotOf(userId, show.id, day)?.[0] ?? "", walkFrom(userId, show.id, at, new Read()).stops[0]?.id ?? null];
    // Where that is comes from the walk as it was: without the want the table may not be on it.
    const here = boothOf(userId, show, stop, day, at, new Read());
    write();
    getDb().prepare("INSERT INTO walk_cards (user_id, show_card_id, done_at) VALUES (?, ?, ?) ON CONFLICT (user_id, show_card_id) DO UPDATE SET done_at = excluded.done_at").run(userId, e.show_card_id, nowIso());
    return here;
  }, stop);
  return JSON.stringify([was, spotOf(userId, show.id, showToday(show.timezone, at))]);
}
type Spot = [here: string, next: number | null];
function spotOf(userId: number, showId: number, day: string): Spot | null {
  const row = getDb().prepare("SELECT here, next_vendor, day, dug FROM walks WHERE user_id = ? AND show_id = ?").get(userId, showId) as WalkRow | undefined;
  return row?.day === day ? [row.here, row.next_vendor] : null;
}
/** "Undo" of it: the same stop comes first as before, unless they have gone on since. */
export function unboughtOnWalk(userId: number, showId: number, spots: string, write: () => void, at: Clock = new Date()): void {
  const show = getShow(showId);
  if (!spots || !show || showPhase(show, at) !== "live") return write();
  const [was, then] = JSON.parse(spots) as [Spot, Spot | null], now = spotOf(userId, showId, showToday(show.timezone, at));
  if (!now || JSON.stringify(now) !== JSON.stringify(then)) return write();
  step(userId, showId, at, () => { write(); return was[0]; }, was[1]);
}

/** Somebody has held these copies (./best): the ones they only wanted to look at are seen to, and a walk under way goes on from there.
 *  A hold or an agreed trade stays on the walk: that is still to be picked up. */
export function lookedOnWalk(userId: number, show: Show, looks: readonly { show_card_id: number; at: number }[], at: Date): void {
  if (showPhase(show, at) !== "live") return;
  const day = showToday(show.timezone, at);
  const read = new Read();
  const { reasons, marks } = collect(userId, show, day, at, undefined, read);
  const seen = new Map(looks.map((l) => [l.show_card_id, l.at]));
  const done = reasons.filter((r) => seen.has(r.entry.show_card_id) && (r.reason === "want" || r.reason === "saved" || r.reason === "call") && !isDone(r, marks));
  const mark = () => {
    const add = getDb().prepare("INSERT INTO walk_cards (user_id, show_card_id, done_at) VALUES (?, ?, ?) ON CONFLICT (user_id, show_card_id) DO UPDATE SET done_at = excluded.done_at");
    for (const r of done) add.run(userId, r.entry.show_card_id, nowIso());
  };
  const row = getDb().prepare("SELECT here, next_vendor, day, dug FROM walks WHERE user_id = ? AND show_id = ?").get(userId, show.id) as WalkRow | undefined;
  // Not on a walk today: nothing to plan again.
  if (row?.day !== day) return mark();
  // Sent when there was signal again: by then they may be anywhere.
  const last = looks.filter((l) => at.getTime() - l.at < STANDS_THERE_MS).sort((a, b) => b.at - a.at)[0];
  const entry = last && getCaseEntry(last.show_card_id), map = entry ? getShowMap(show.id) : null;
  // Nobody was at that table, says the vendor: then this says nothing about who came.
  const here = entry && map && !breaksAt(show, at).has(entry.show_vendor_id) ? matchBooths(entry.booth, indexOf(map))[0] : undefined;
  if (done.length) step(userId, show.id, at, () => { mark(); return here; });
  else if (here && here !== row.here) getDb().prepare("UPDATE walks SET here = ?, updated_at = ? WHERE user_id = ? AND show_id = ?").run(here, nowIso(), userId, show.id);
}
const STANDS_THERE_MS = 15 * 60_000;

/** "I'm here": plan the rest from this booth. "" is the entrance. Any way of writing the booth will do. */
export function setWalkHere(userId: number, showId: number, booth: string, at: Clock = new Date()): Walk {
  const map = getShowMap(showId);
  const text = String(booth ?? "").trim().slice(0, 40);
  const [label] = map && text ? matchBooths(text, boothIndex(map.booths.map((b) => b.label))) : [];
  if (text && !label) throw new ValidationError(`There is no booth “${text}” on the map`);
  return step(userId, showId, at, () => label ?? ENTRANCE);
}

/** Start again: nothing done, nothing skipped, from the entrance. Added cards stay. */
export function restartWalk(userId: number, showId: number): void {
  const db = getDb();
  tx(() => {
    clearSkips(userId, showId);
    huntWalked(userId, showId, null, false);
    db.prepare("DELETE FROM walks WHERE user_id = ? AND show_id = ?").run(userId, showId);
    db.prepare("DELETE FROM walk_seen WHERE user_id = ? AND show_id = ?").run(userId, showId);
    db.prepare(
      `UPDATE walk_cards SET done_at = NULL WHERE user_id = ? AND show_card_id IN
         (SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ?)`,
    ).run(userId, showId);
    db.prepare("DELETE FROM walk_cards WHERE user_id = ? AND saved_at IS NULL AND done_at IS NULL").run(userId);
  });
}

/** Note what the route shows now, so a card that goes later can be named. Only ever adds. */
export function rememberWalk(userId: number, showId: number, at: Clock = new Date()): void {
  const walk = getWalk(userId, showId, at);
  const db = getDb();
  const add = db.prepare("INSERT OR IGNORE INTO walk_seen (user_id, show_id, show_card_id, show_vendor_id, title, vendor, booth) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const under = db.prepare("SELECT MAX(d.left_at) AS at FROM walk_dues d JOIN show_vendors sv ON sv.id = d.show_vendor_id WHERE d.user_id = ? AND sv.show_id = ? AND d.left_at <> 'demo'").get(userId, showId) as { at: string | null };
  tx(() => {
    // Under way, and the route is another one than when they set off.
    const show = getShow(showId)!;
    if (under.at && walk.phase === "live" && showToday(show.timezone, under.at) === walk.day) writeDues(userId, walk, showId, show, new Date(under.at), new Date(at));
    for (const s of walk.stops) {
      for (const i of s.items) {
        if (i.reason === "offer" || i.reason === "friend") continue;
        for (const c of i.cards) {
          if ((i.reason === "want" && c.status === "reserved") || isGone(c.status) || c.location === "off_site") continue;
          add.run(userId, showId, c.show_card_id, s.show_vendor_id, shortName(c), s.vendor_name, s.booth);
        }
      }
    }
  });
}

/** "Got it": stop mentioning the cards that are gone. */
export function dismissGone(userId: number, showId: number, showCardIds: readonly number[]): void {
  for (const ids of chunks(cleanIds(showCardIds))) {
    // Under every number that card had.
    getDb().prepare(`DELETE FROM walk_seen WHERE user_id = ? AND show_id = ? AND (title, vendor) IN (SELECT title, vendor FROM walk_seen WHERE user_id = ? AND show_id = ? AND show_card_id IN (${placeholders(ids.length)}))`).run(userId, showId, userId, showId, ...ids);
  }
}

/** A tick from the saved copy, or from the live page as the signal went: then the id is that of the first try. `ageMs`: how long ago, on that phone. */
const LATE_MS = 12 * 3600_000; // no older one is kept there (src/components/walk/ticks.ts)
export function lateTick(userId: number, showId: number, t: { stop: number; say: string; tap: string; ageMs: number }): void {
  const act = { done: finishStop, skip: skipStop, reopen: reopenStop }[t.say];
  if (act) once(userId, t.tap, () => { act(userId, showId, t.stop, new Date(Date.now() - Math.min(Math.max(t.ageMs || 0, 0), LATE_MS))); });
}
