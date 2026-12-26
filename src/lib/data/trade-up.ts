// "Trade up": the card somebody dreams of at a show, what they would part with, and the one to three trades that lead there, one table at
// a time. A loop (./loops) is several people swapping at the same moment; this is one person who could stop after every trade.
//
// WHO SEES IT. The dream and the plan are theirs alone: no function here gives them to anybody else, and nothing says that they exist. A
// vendor sees an ordinary trade offer (./trades), and only when the person taps "We traded".
//
// EVIDENCE. A table is only in a path for a card that is on its want list (when visitors may know it) or that it says it buys: the same
// matching as "Sell my cards" (src/lib/sell/match.ts). What a case looks like is no evidence here. The path itself: src/lib/trade-up/find.ts.
//
// NOTHING IS RECORDED HERE THAT THE TRADES DO NOT SAY. How far somebody has come is read from their finished trades each time, so a plan
// can never disagree with them. Reading writes nothing. The row goes when the show is over.
import { labels } from "@/lib/best/round";
import { getDb, kept } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import { stepsFrom } from "@/lib/route/steps";
import { WHEN_WORDS, buyingWords, kindFits, kindLabel, nameFor, thingOfCard, type Buying, type Thing } from "@/lib/sell/kinds";
import { dealsLine, fitOf, type Dealer } from "@/lib/sell/match";
import { MAX_HAVE, findPath, refusalOf, type Grade, type Item, type Offer, type Path } from "@/lib/trade-up/find";
import { isAsked, isOwn } from "@/lib/pricing/types";
import { and, askedWords, gapWords, ownWords } from "@/lib/trade-up/words";
import type { Card, CaseEntry, Show } from "@/lib/types";
import { breaksAt } from "./away";
import { buyingAt } from "./buying";
import { cameFrom, cameWords, type CameFrom } from "./came-from";
import { getCaseEntries } from "./case";
import { NotFoundError, ValidationError } from "./errors";
import { HANDED } from "./handed";
import { claimDeal, dealCards } from "./handover";
import { getShowMap } from "./maps";
import { marketValues, valuesAt, type MarketValue } from "./market";
import { ownValues } from "./own-values";
import { printedIn, type Printed } from "./pocket";
import { wantedAt, wantsKnownAt } from "./selling";
import { openCases, type Listed } from "./sheets";
import { getShow } from "./shows";
import { assertActive, closedTo } from "./standing";
import { openToTrade, proposeTrade, unavailableCollectionCards, withdrawTrade } from "./trades";
import { cleanIds, nowIso } from "./util";
import { standsAt } from "./walk";
import { caseMatcher } from "./want-match";

export const MAX_TICKED = MAX_HAVE;
/** A card worth less than this is no step on the way to anything. */
const LEAST_CENTS = 200;
/** Cards from their want list that are offered as a dream. */
const MAX_DREAMS = 24;

/** `n`: names, for saying what happened to a plan after the card or the table is gone. */
interface Stored { sv: number; v: string; get: number; n: string; /** "c12": a card of theirs. "s34": the card won on the way. */ give: { k: string; n: string }[] }
interface Plan {
  dream: { id: number; card: number; name: string };
  /** Everything ever ticked, given away since or not. */
  have: number[];
  /** Cards won on the way that they would rather keep. */
  out: number[];
  path: Stored[];
  /** How many trades were done when `path` was worked out. */
  rungs: number;
  no: string[];
  /** Trades finished after this count. */
  at: string;
}

const readPlan = (userId: number, showId: number): Plan | null => {
  const row = getDb().prepare("SELECT plan FROM trade_ups WHERE user_id = ? AND show_id = ?").get(userId, showId) as { plan: string } | undefined;
  try { return row ? (JSON.parse(row.plan) as Plan) : null; } catch { return null; }
};
function savePlan(userId: number, showId: number, p: Plan): void {
  getDb().prepare("INSERT INTO trade_ups (user_id, show_id, plan, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, show_id) DO UPDATE SET plan = excluded.plan, updated_at = excluded.updated_at WHERE plan <> excluded.plan")
    .run(userId, showId, JSON.stringify(p), nowIso());
}
/** After a show nobody needs to know what anybody dreamed of. */
export function sweepTradeUps(at: Clock = new Date()): void {
  const over = new Date((at instanceof Date ? at.getTime() : Date.parse(at)) - 2 * 86_400_000).toISOString().slice(0, 10);
  getDb().prepare("DELETE FROM trade_ups WHERE show_id IN (SELECT id FROM shows WHERE ends_on < ?)").run(over);
}
function openShow(showId: number, at: Clock): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  return show;
}

// ---------------------------------------------------------------- what there is

interface Table { id: number; user_id: number; name: string; booth: string; says: Buying | null; full: boolean }
interface Tick extends Item { thing: Thing; card: Card }
interface Won extends Offer { thing: Thing; listed: Listed }
/** What is printed on a card does not change while its case's list is the same one. Working out what kind of thing it is takes longest. */
const things = new WeakMap<Printed, Thing>();
const NOTHING = { total: 0, slabs: 0, kinds: new Map(), eras: new Map(), sets: new Map() };
const faceOf = (c: Pick<Card, "name" | "set_name" | "card_number" | "variant" | "grader" | "grade">) => [c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade].join("|").toLowerCase();

/** What somebody says they buy that this card is. 2: they named it. 1: it is of a kind they buy. */
export function saysWhy(says: Buying | null, thing: Thing): { grade: Grade; words: string } {
  if (!says || !fitOf({ ...NOTHING, id: 0, name: "", booth: "", says, full: false }, thing)) return { grade: 0, words: "" };
  const name = nameFor(says, thing);
  if (name) return { grade: 2, words: name };
  const kind = thing.kinds.find((k) => kindFits(says.kinds, { ...thing, kinds: [k] }));
  return { grade: 1, words: kind ? kindLabel(kind) : thing.sealed ? "sealed" : "bulk" };
}
/** Everything at the show that a path is made of. Only from kept lists. Also what ./before goes by. */
export class Hall {
  readonly tables = new Map<number, Table>();
  readonly map; readonly from: string | null;
  private readonly values; private readonly lots: Set<number>; readonly held: Set<number>;
  private readonly cases; private readonly closed: Set<number>;
  private readonly printed = new Map<number, Map<number, Printed>>();
  private readonly wantLists = new Map<number, ReturnType<typeof wantsKnownAt>>();
  private readonly wanted = new Map<number, Set<number>>();
  private match: ((w: ReturnType<typeof wantsKnownAt>[number]) => Listed[]) | null = null;
  private mine: { cards: readonly Card[]; on: Map<number, Set<string>> } | null = null;
  constructor(readonly userId: number, readonly show: Show, at: Clock) {
    this.cases = openCases(show.id);
    this.closed = closedTo(userId);
    const says = buyingAt(show, at);
    for (const c of this.cases) {
      if (c.user_id === userId || this.closed.has(c.user_id)) continue;
      const s = says.get(c.user_id);
      this.tables.set(c.id, { id: c.id, user_id: c.user_id, name: c.name, booth: c.booth, says: s?.says ?? null, full: s?.full ?? false });
    }
    this.values = valuesAt(show.id);
    this.lots = new Set(kept<{ id: number }>("SELECT lc.show_card_id AS id FROM lots l JOIN lot_cards lc ON lc.lot_id = l.id JOIN show_vendors sv ON sv.id = l.show_vendor_id WHERE sv.show_id = ? AND l.status = 'standing'", show.id).map((r) => r.id));
    this.held = new Set((getDb().prepare("SELECT show_card_id AS id FROM reservations WHERE requester_id = ? AND status = 'confirmed'").all(userId) as { id: number }[]).map((r) => r.id));
    this.map = getShowMap(show.id);
    this.from = standsAt(userId, show, this.map, at);
    for (const w of wantsKnownAt(show)) { const l = this.wantLists.get(w.reg); if (l) l.push(w); else this.wantLists.set(w.reg, [w]); }
  }
  cardsAt(table: number): readonly Listed[] { return this.cases.find((c) => c.id === table)?.cards ?? []; }
  listed(showCardId: number): Listed | null {
    for (const c of this.cases) { const l = c.cards.find((x) => x.id === showCardId); if (l) return l; }
    return null;
  }
  thing(l: Listed): Thing {
    let p = this.printed.get(l.show_vendor_id);
    if (!p) this.printed.set(l.show_vendor_id, (p = new Map(printedIn(l.show_vendor_id).map((x) => [x.show_card_id, x]))));
    const of = p.get(l.id)!;
    let t = things.get(of);
    if (!t) things.set(of, (t = thingOfCard({ ...of, id: l.card_id, quantity: 1 }, null)));
    return t;
  }
  value(cardId: number): MarketValue | null { return this.values[cardId] ?? null; }
  won(l: Listed): Won {
    const thing = () => this.thing(l);
    return { key: `s${l.id}`, face: faceOf(l), cents: this.value(l.card_id)?.cents ?? null, table: l.show_vendor_id, listed: l, get thing() { return thing(); } };
  }
  /** Why they cannot get this card in a trade, in words that follow its name. Null when they can. */
  shut(l: Listed): string | null {
    if (l.status === "sold" || l.status === "traded") return `has been ${l.status}`;
    if (l.status === "reserved" && !this.held.has(l.id)) return "is held for somebody else right now";
    if (l.location === "off_site") return "is not at the show";
    if (!openToTrade(l.intent) || l.lent) return "is not open to a trade";
    if (this.lots.has(l.id)) return "goes together with other cards";
    return null;
  }
  offers(): Won[] {
    const out: Won[] = [];
    for (const c of this.cases) if (this.tables.has(c.id)) for (const l of c.cards) if ((this.value(l.card_id)?.cents ?? 0) >= LEAST_CENTS && !this.shut(l)) out.push(this.won(l));
    return out;
  }
  setMine(cards: readonly Card[]): void { this.mine = { cards, on: wantedAt(this.show, cards) }; }
  inLot(showCardId: number): boolean { return this.lots.has(showCardId); }
  isWanted(table: number, item: Tick | Won): boolean {
    if (this.cameFrom(table, item)) return false;
    if ("card" in item) return this.mine?.on.get(table)?.has(`c${item.card.id}`) ?? false;
    let set = this.wanted.get(table);
    if (!set) {
      this.match ??= caseMatcher(this.cases.flatMap((c) => c.cards));
      this.wanted.set(table, (set = new Set((this.wantLists.get(table) ?? []).flatMap((w) => this.match!(w).map((l) => l.id)))));
    }
    return set.has(item.listed.id);
  }
  /** Whether a table looks for a card, and what says so. */
  why(tableId: number, item: Tick | Won): { grade: Grade; words: string } {
    const t = this.tables.get(tableId);
    if (!t || t.full || this.cameFrom(tableId, item)) return { grade: 0, words: "" };
    if (this.isWanted(tableId, item)) return { grade: 2, words: "on their want list" };
    const said = t.says ? saysWhy(t.says, item.thing) : { grade: 0 as const, words: "" };
    return said.grade ? { grade: said.grade, words: `they say they buy ${said.words}` } : said;
  }
  private came: ReturnType<typeof cameFrom> | null = null;
  /** Where one of their own cards came from today, when that is this table: it does not go back there. */
  cameFrom(tableId: number, item: Tick | Won): CameFrom | null {
    const t = this.tables.get(tableId), id = "card" in item ? item.card.id : item.listed.owner_id === this.userId ? item.listed.card_id : null;
    if (!t || id === null) return null;
    const c = (this.came ??= cameFrom([this.userId], this.show.id)).get(id);
    return c?.users.has(t.user_id) ? c : null;
  }
  private readonly dist = new Map<string, (to: readonly string[]) => number | null>();
  /** Steps from where they are past these tables, in this order. */
  walk(tables: readonly number[]): number | null {
    if (!this.map) return null;
    let sum = 0, at: readonly string[] | null = this.from ? [this.from] : null;
    for (const id of tables) {
      const to = labels(this.map, this.tables.get(id)?.booth ?? ""), key = at?.join("|") ?? "";
      let far = this.dist.get(key);
      if (!far) this.dist.set(key, (far = stepsFrom(this.map, at)));
      const n = to.length ? (at && at.join() === to.join() ? 0 : far(to)) : null;
      if (n === null) return null;
      sum += n; at = to;
    }
    return sum;
  }
}

// ---------------------------------------------------------------- how far they have come

interface TradeLine { id: number; thread_id: number; status: "pending" | "accepted" | "completed" | "declined"; proposer_id: number; vendor: string; side: "attendee" | "vendor"; card_id: number | null; show_card_id: number | null; name: string; deal: string }
interface OneTrade { id: number; thread_id: number; status: TradeLine["status"]; byMe: boolean; vendor: string; give: { id: number; name: string }[]; get: { id: number; name: string; deal: string }[] }
/** Their own trades at this show, oldest first. */
function tradesOf(userId: number, showId: number, since: string): OneTrade[] {
  const rows = getDb().prepare(
    `SELECT t.id, t.thread_id, t.status, t.proposer_id, u.name AS vendor, tc.side, tc.card_id, tc.show_card_id, tc.name, 't:' || tc.id AS deal
     FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id JOIN users u ON u.id = t.vendor_id
     WHERE t.attendee_id = ? AND t.show_id = ? AND t.status IN ('pending','accepted','completed','declined') AND t.updated_at >= ? ORDER BY t.updated_at, t.id, tc.id`,
  ).all(userId, showId, since) as TradeLine[];
  const out = new Map<number, OneTrade>();
  for (const r of rows) {
    let t = out.get(r.id);
    if (!t) out.set(r.id, (t = { id: r.id, thread_id: r.thread_id, status: r.status, byMe: r.proposer_id === userId, vendor: r.vendor, give: [], get: [] }));
    if (r.side === "attendee") t.give.push({ id: r.card_id ?? 0, name: r.name });
    else t.get.push({ id: r.show_card_id ?? 0, name: r.name, deal: r.deal });
  }
  return [...out.values()];
}
interface Rung { gave: string[]; got: string[] }
interface Progress { rungs: Rung[]; /** Card ids they have now. */ hold: Set<number>; /** Show card id -> the card it became in My cards. */ got: Map<number, number>; /** Won, and not in My cards yet. */ claim: { deal: string; name: string }[]; hasDream: boolean }
function progressOf(userId: number, plan: Plan, trades: readonly OneTrade[], at: Clock): Progress {
  const hold = new Set(plan.have), got = new Map<number, number>(), rungs: Rung[] = [], claim: Progress["claim"] = [], done = trades.filter((t) => t.status === "completed");
  let hasDream = false;
  const deals = done.length ? new Map(dealCards(userId, at).filter((d) => d.kind === "trade").map((d) => [d.deal, d.card_id])) : null;
  // A card won on the way may have been given away in a trade that is older by the clock's last digit: go round until nothing moves.
  for (let left = done, before = -1; left.length && left.length !== before; ) {
    before = left.length;
    left = left.filter((t) => {
      if (!t.give.some((c) => hold.has(c.id))) return true;
      // The trade was undone since.
      if (!t.get.some((c) => deals!.has(c.deal))) return false;
      for (const c of t.give) hold.delete(c.id);
      for (const c of t.get) {
        const id = deals!.get(c.deal);
        if (c.id === plan.dream.id) hasDream = true;
        if (id) { hold.add(id); got.set(c.id, id); } else if (id === null) claim.push({ deal: c.deal, name: c.name });
      }
      rungs.push({ gave: t.give.map((c) => c.name), got: t.get.map((c) => c.name) });
      return false;
    });
  }
  for (const id of plan.out) hold.delete(id);
  if (!hasDream) {
    hasDream = getDb().prepare("SELECT 1 FROM reservations WHERE show_card_id = ? AND requester_id = ? AND status = 'completed' AND outcome IN ('sold','traded') AND updated_at >= ?").get(plan.dream.id, userId, plan.at) !== undefined;
  }
  return { rungs, hold, got, claim, hasDream };
}
function cardsOf(userId: number, ids: readonly number[]): Card[] {
  if (!ids.length) return [];
  const rows = getDb().prepare(`SELECT c.* FROM cards c WHERE c.id IN (SELECT value FROM json_each(?)) AND c.owner_id = ? AND c.quantity > 0 AND NOT ${HANDED("c")}`).all(JSON.stringify(ids), userId) as Card[];
  const by = new Map(rows.map((c) => [c.id, c]));
  return ids.flatMap((id) => by.get(id) ?? []);
}
const ticksOf = (cards: readonly Card[], values: Record<number, MarketValue | null>): Tick[] =>
  cards.map((card) => { const cents = values[card.id]?.cents ?? null; return { key: `c${card.id}`, face: faceOf(card), cents, card, thing: thingOfCard(card, cents) }; });

/** Why the plan as it was can no longer be followed, or "". */
function broken(hall: Hall, path: readonly Stored[], ticks: ReadonlyMap<string, Tick>, gone: ReadonlyMap<string, string>): string {
  const won = new Map<string, Won>();
  for (const s of path) {
    const t = hall.tables.get(s.sv), l = hall.listed(s.get);
    if (!t) return `The plan cannot go past ${s.v} any more`;
    if (!l || l.show_vendor_id !== s.sv) return `${s.n} is no longer in the case of ${s.v}`;
    const shut = hall.shut(l);
    if (shut) return `${s.n} ${shut}`;
    if (t.full) return `${s.v} is not buying any more today`;
    for (const g of s.give) {
      const item = ticks.get(g.k) ?? won.get(g.k);
      if (!item) return `${g.n} ${gone.get(g.k) ?? "is no longer in My cards"}`;
      const came = hall.cameFrom(s.sv, item);
      if (came) return `${cameWords(came).replace("it", g.n)}, so it does not go back there`;
      if (!hall.why(s.sv, item).grade) return `${s.v} no longer looks for ${g.n}`;
    }
    won.set(`s${s.get}`, hall.won(l));
  }
  return "";
}
const storedOf = (hall: Hall, path: Path | null): Stored[] => (path?.steps ?? []).map((s) => ({
  sv: s.table, v: hall.tables.get(s.table)!.name, get: (s.get as Won).listed.id, n: (s.get as Won).listed.name,
  give: s.give.map((g) => ({ k: g.key, n: ("card" in g ? (g as Tick).card : (g as Won).listed).name })),
}));
const same = (a: readonly Stored[], b: readonly Stored[]) => JSON.stringify(a.map((s) => [s.get, s.give.map((g) => g.k).sort()])) === JSON.stringify(b.map((s) => [s.get, s.give.map((g) => g.k).sort()]));

// ---------------------------------------------------------------- the page

export interface TradeUpGive { card: Card | CaseEntry; value: MarketValue | null; /** "on their want list" */ why: string; /** It comes from the trade before. */ won: boolean }
export interface TradeUpStep {
  show_vendor_id: number; vendor: string; booth: string;
  give: TradeUpGive[];
  get: CaseEntry; value: MarketValue | null;
  compare: string;
  /** Which of the numbers only the file of the card's owner has, and which are what sellers ask on eBay. */
  own: string;
  /** "Buys when it is quiet" */ when: string;
  away: { about: string; until: number } | null;
}
export interface TradeUpView {
  dream: { entry: CaseEntry | null; name: string; value: MarketValue | null };
  /** What they hold and would part with. `gone`: why it cannot be given now. */
  have: { card: Card; value: MarketValue | null; gone: string | null }[];
  rungs: Rung[];
  done: boolean;
  /** Won, and to be added to My cards before the next trade. */
  claim: { name: string }[];
  steps: TradeUpStep[];
  /** Why the plan is another one than before. "" when it is not. */
  changed: string;
  /** Why there is no path, and the most useful thing that is known instead. */
  none: { why: string; tip: string } | null;
  /** The offer that is out for the first step. */
  open: { thread_id: number; status: "pending" | "accepted" | "declined"; byMe: boolean } | null;
  /** Tables that said no. */
  refused: number;
}
interface Work { show: Show; plan: Plan; hall: Hall; progress: Progress; stored: Stored[]; ticks: Tick[]; gone: Map<string, string>; view: TradeUpView; trades: OneTrade[] }

function work(userId: number, show: Show, plan: Plan, at: Clock): Work {
  const hall = new Hall(userId, show, at), trades = tradesOf(userId, show.id, plan.at), progress = progressOf(userId, plan, trades, at);
  const left = plan.path.filter((s) => !progress.got.has(s.get) && !progress.claim.some((c) => trades.some((t) => t.get.some((g) => g.deal === c.deal && g.id === s.get))))
    .map((s) => ({ ...s, give: s.give.map((g) => { const id = g.k[0] === "s" ? progress.got.get(Number(g.k.slice(1))) : undefined; return id ? { k: `c${id}`, n: g.n } : g; }) }));
  const cards = cardsOf(userId, [...progress.hold]);
  // The cards of the trade that is being made right now are promised to the very table it is with.
  const going = trades.filter((t) => t.status === "accepted" && t.get.some((g) => g.id === left[0]?.get || g.id === plan.dream.id)).at(-1);
  const no = unavailableCollectionCards(cards.map((c) => c.id), { exceptTradeId: going?.id ?? 0 });
  // A card won a minute ago has no quote of its own yet: it is worth what it was in the case it came from.
  const source = new Map([...progress.got].flatMap(([shown, mine]) => { const l = hall.listed(shown); return l ? [[mine, l.card_id] as const] : []; }));
  // The same figure as under My cards and in a proposal.
  const quotes = { ...marketValues([...source.values()]), ...ownValues(cards.map((c) => c.id), userId) }, values = Object.fromEntries(cards.map((c) => [c.id, quotes[c.id] ?? quotes[source.get(c.id) ?? 0] ?? null]));
  const all = ticksOf(cards, values), ticks = all.filter((t) => !no.has(t.card.id)), gone = new Map([...no].map(([id, why]) => [`c${id}`, why]));
  hall.setMine(ticks.map((t) => t.card));

  const listed = hall.listed(plan.dream.id), dream = listed && listed.card_id === plan.dream.card ? listed : null;
  const by = new Map(ticks.map((t) => [t.key, t]));
  let path = left, changed = "", none: TradeUpView["none"] = null;
  if (progress.hasDream || progress.claim.length) path = [];
  else {
    const why = left.length ? broken(hall, left, by, gone) : "";
    if (!left.length || why || progress.rungs.length !== plan.rungs) {
      const shut = !dream ? "is no longer in the case" : !hall.tables.has(dream.show_vendor_id) ? "is at a table you cannot trade with on ShowSwap" : hall.shut(dream);
      const found = shut ? null : findPath({ have: ticks, dream: hall.won(dream!), offers: hall.offers(), wants: (t, i) => hall.why(t, i as Tick | Won).grade, walk: (t) => hall.walk(t), no: new Set(plan.no) });
      path = storedOf(hall, found);
      if (left.length && !same(path, left)) changed = why || (path.length ? "From the cards you hold now, this is the better way" : "");
      if (!path.length) none = shut ? { why: `${plan.dream.name} ${shut}`, tip: "Pick another card to dream of." } : noPath(hall, dream!, ticks, cards.length, plan.no.length);
    }
  }

  // ---- Only now is anything read that the page prints ----
  const entries = new Map(getCaseEntries([...new Set([plan.dream.id, ...path.map((s) => s.get)])]).map((e) => [e.show_card_id, e]));
  const away = path.length ? breaksAt(show, at) : null;
  const steps = path.flatMap((s): TradeUpStep[] => {
    const get = entries.get(s.get), t = hall.tables.get(s.sv);
    if (!get || !t) return [];
    const give = s.give.flatMap((g): TradeUpGive[] => {
      const tick = by.get(g.k), id = Number(g.k.slice(1)), l = tick ? null : hall.listed(id), card = tick?.card ?? entries.get(id);
      return card ? [{ card, value: tick ? values[tick.card.id] : hall.value(l!.card_id), why: hall.why(s.sv, tick ?? hall.won(l!)).words, won: !tick }] : [];
    });
    const value = hall.value(get.id), unknown = [...give.filter((g) => !g.value).map((g) => g.card.name), ...(value ? [] : [get.name])], all = [...give.map((g) => ({ v: g.value, name: g.card.name })), { v: value, name: get.name }].filter((x) => x.v), named = (of: typeof isOwn) => all.filter((x) => of(x.v)).map((x) => x.name), own = named(isOwn), b = away?.get(s.sv);
    return [{
      show_vendor_id: s.sv, vendor: t.name, booth: get.booth, give, get, value, compare: gapWords(give.reduce((n, g) => n + (g.value?.cents ?? 0), 0), value?.cents ?? 0, unknown, own.length > 0 || all.some((x) => isAsked(x.v))), own: unknown.length ? "" : [ownWords(own, give.some((g) => g.value?.kept)), askedWords(named(isAsked))].filter(Boolean).join(". "),
      when: WHEN_WORDS[t.says?.when ?? "any"], away: b ? { about: b.about, until: b.until } : null,
    }];
  });
  const offer = path.length ? trades.filter((t) => t.status !== "completed" && t.get.some((g) => g.id === path[0].get)).at(-1) : undefined;
  return {
    show, plan, hall, progress, stored: path, ticks, gone, trades,
    view: {
      dream: { entry: entries.get(plan.dream.id) ?? null, name: plan.dream.name, value: dream ? hall.value(dream.card_id) : null },
      have: cards.map((card) => ({ card, value: values[card.id] ?? null, gone: no.get(card.id) ?? null })),
      rungs: progress.rungs, done: progress.hasDream && !progress.claim.length, claim: progress.claim.map(({ name }) => ({ name })), steps, changed, none,
      open: offer ? { thread_id: offer.thread_id, status: offer.status as "pending" | "accepted" | "declined", byMe: offer.byMe } : null, refused: plan.no.length,
    },
  };
}

/** Nothing leads there: why, and what the table with the dream is known to look for. Only what it says itself, never that something is on its want list. */
function noPath(hall: Hall, dream: Listed, ticks: readonly Tick[], held: number, refused: number): NonNullable<TradeUpView["none"]> {
  const t = hall.tables.get(dream.show_vendor_id)!, buying = t.says ? buyingWords(t.says) : "";
  const tip = t.full ? "Look again tomorrow, or go and talk to them."
    : buying ? `${t.name} says they buy: ${buying}. A card like that, worth about as much, is your way in.`
    : `${t.name} has not said what they buy. ${dealsLine(profile(hall, t.id), [...tally(hall, t.id)].map(([k]) => ({ kinds: [k] }) as Thing))}. Ask at the table what they are after.`;
  if (t.full) return { why: `${t.name} has ${dream.name}, and says they are not buying any more today`, tip };
  if (!ticks.length) return { why: held ? "The cards you ticked cannot be given away right now" : "You have no cards left to give", tip };
  const wanted = ticks.filter((x) => hall.why(t.id, x).grade > 0);
  if (wanted.length) {
    const cents = hall.value(dream.card_id)?.cents, sum = wanted.reduce((n, x) => n + (x.cents ?? 0), 0);
    if (refused && cents && sum >= cents * 0.6) return { why: "Nothing is left after the tables that said no", tip };
    return { why: `${t.name} looks for ${and(wanted.slice(0, 3).map((x) => x.card.name))}, but by the numbers here that is too far from ${dream.name} to call it a trade`, tip: "Tick more cards, or a better one." };
  }
  const anybody = [...hall.tables.keys()].some((id) => ticks.some((x) => hall.why(id, x).grade > 0));
  // They wonder about the table that had it this morning.
  const back = ticks.flatMap((x) => [...hall.tables.keys()].flatMap((id) => { const c = hall.cameFrom(id, x); return c ? [`${cameWords(c).replace("it", x.card.name)}, so it does not go back there`] : []; }))[0];
  const why = refused ? "Nothing is left after the tables that said no" : anybody ? `No way of up to three trades leads from your cards to ${dream.name}` : `No table here says it looks for ${ticks.length === 1 ? ticks[0].card.name : "any of the cards you ticked"}`;
  return { why: back ? `${why}. ${back}` : why, tip };
}
function tally(hall: Hall, table: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of hall.cardsAt(table)) for (const k of hall.thing(l).kinds) out.set(k, (out.get(k) ?? 0) + 1);
  return new Map([...out].sort((a, b) => b[1] - a[1]).slice(0, 1));
}
const profile = (hall: Hall, table: number): Dealer => ({ ...NOTHING, id: table, name: "", booth: "", says: null, full: false, total: hall.cardsAt(table).length, kinds: tally(hall, table) });

/** The page of somebody's plan. Theirs only. Null when they have none for this show. */
export function getTradeUp(userId: number, showId: number, at: Clock = new Date()): TradeUpView | null {
  const show = getShow(showId), plan = show && showPhase(show, at) !== "past" ? readPlan(userId, showId) : null;
  return show && plan ? work(userId, show, plan, at).view : null;
}
/** Cards here that are on their want list and open to a trade: something to dream of, the ones with the highest value first. */
export function tradeUpDreams(userId: number, showId: number, at: Clock = new Date()): { entry: CaseEntry; value: MarketValue | null }[] {
  const show = openShow(showId, at), wants = getDb().prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id").all(userId, showId) as Parameters<ReturnType<typeof caseMatcher>>[0][];
  if (!wants.length) return [];
  const hall = new Hall(userId, show, at), find = caseMatcher(hall.offers().map((o) => o.listed)), seen = new Map<number, Listed>();
  for (const w of wants) for (const l of find(w)) seen.set(l.id, l);
  const cents = (l: Listed) => hall.value(l.card_id)?.cents ?? 0, top = [...seen.values()].sort((a, b) => cents(b) - cents(a) || a.id - b.id).slice(0, MAX_DREAMS);
  return getCaseEntries(top.map((l) => l.id)).map((entry) => ({ entry, value: hall.value(entry.id) }));
}
/** Whether somebody could dream of this card: for the page where they tick what they would part with. Null when it is not at this show. */
export function tradeUpDream(userId: number, showId: number, showCardId: number, at: Clock = new Date()): { entry: CaseEntry; value: MarketValue | null; shut: string | null } | null {
  const show = openShow(showId, at), hall = new Hall(userId, show, at), l = hall.listed(showCardId), [entry] = l ? getCaseEntries([showCardId]) : [];
  if (!l || !entry) return null;
  return { entry, value: hall.value(entry.id), shut: l.owner_id === userId ? "is your own card" : !hall.tables.has(l.show_vendor_id) ? "is at a table you cannot trade with on ShowSwap" : hall.shut(l) };
}

// ---------------------------------------------------------------- what they tap

/** The card they dream of and what they would part with. Again with other cards: what was traded so far stays, and tables that said no are asked again. */
export function startTradeUp(userId: number, showId: number, input: { dream: number; have: readonly number[] }, at: Clock = new Date()): void {
  const show = openShow(showId, at), ids = cleanIds(input.have), had = readPlan(userId, showId), dream = tradeUpDream(userId, showId, input.dream, at);
  if (!dream) throw new NotFoundError("That card is not at this show any more");
  if (dream.shut) throw new ValidationError(`${dream.entry.name} ${dream.shut}. Pick another card`);
  if (!ids.length) throw new ValidationError("Tick at least one card you would part with");
  if (ids.length > MAX_TICKED) throw new ValidationError(`Tick ${MAX_TICKED} cards at the most`);
  const mine = cardsOf(userId, ids);
  if (mine.length !== ids.length) throw new ValidationError("One of those cards is no longer in My cards. Look at the list again");
  const busy = unavailableCollectionCards(ids), first = mine.find((c) => busy.has(c.id));
  if (first) throw new ValidationError(`${first.name} ${busy.get(first.id)}. Leave it out`);
  sweepTradeUps(at);
  const now = at instanceof Date ? at.toISOString() : at, before = had && progressOf(userId, had, tradesOf(userId, showId, had.at), at);
  const goesOn = had && before && before.rungs.length > 0 && !before.hasDream;
  const base = { dream: { id: input.dream, card: dream.entry.id, name: dream.entry.name }, path: [], no: [] as string[] };
  const plan: Plan = goesOn
    ? { ...base, have: [...new Set([...had.have.filter((id) => !before.hold.has(id)), ...ids.filter((id) => ![...before.got.values()].includes(id))])], out: [...before.got.values()].filter((id) => !ids.includes(id)), rungs: before.rungs.length, at: had.at }
    : { ...base, have: ids, out: [], rungs: 0, at: now };
  keep(userId, show, plan, at);
}
/** Works it out and writes it down, so that from now on it only changes when something in it does. */
function keep(userId: number, show: Show, plan: Plan, at: Clock): void {
  const w = work(userId, show, plan, at);
  savePlan(userId, show.id, { ...plan, path: w.stored, rungs: w.progress.claim.length ? plan.rungs : w.progress.rungs.length });
}
const mustHave = (userId: number, showId: number): Plan => {
  const plan = readPlan(userId, showId);
  if (!plan) throw new NotFoundError("You have no plan at this show. Pick a card to start");
  return plan;
};
/** "Got it": they have read why the plan is another one now. */
export function keepTradeUp(userId: number, showId: number, at: Clock = new Date()): void {
  keep(userId, openShow(showId, at), mustHave(userId, showId), at);
}
/** "They said no." That table is left out from now on; the one with the dream may still be asked with other cards. */
export function refusedTradeUp(userId: number, showId: number, showCardId: number, at: Clock = new Date()): void {
  const show = openShow(showId, at), plan = mustHave(userId, showId), w = work(userId, show, plan, at), [step] = w.stored;
  // Tapped twice: the plan has moved on.
  if (!step || step.get !== showCardId) return;
  if (w.view.open?.status === "accepted") throw new ValidationError("You have both agreed to this trade. Stop it in your messages first");
  // The offer that went out for it is taken back, so that it cannot be accepted later on.
  const out = w.trades.filter((t) => t.status === "pending" && t.byMe && t.get.some((g) => g.id === step.get)).at(-1);
  if (out) withdrawTrade(userId, out.id);
  const no = refusalOf({ table: step.sv, get: { key: `s${step.get}` } as Offer, give: step.give.map((g) => ({ key: g.k }) as Item) }, `s${plan.dream.id}`);
  keep(userId, show, { ...plan, path: [], no: [...new Set([...plan.no, no])].slice(-100) }, at);
}
/**
 * "We traded." The trade itself is an ordinary one (./trades): it is sent to the table, which confirms it on its own phone, and both
 * collections change by the rules there are. Tapped again it says what is still to be done, and once the table has marked it as done it
 * puts the card in My cards and works out what comes next. Any number of taps make one trade.
 */
export function tradedUp(userId: number, showId: number, showCardId: number, at: Clock = new Date()): { say: string } {
  assertActive(userId);
  const show = openShow(showId, at), plan = mustHave(userId, showId), w = work(userId, show, plan, at);
  if (w.progress.claim.length) {
    for (const c of w.progress.claim) claimDeal(userId, c.deal, at);
    keep(userId, show, plan, at);
    return { say: "" };
  }
  const step = w.stored[0], { open } = w.view;
  if (!step || step.get !== showCardId) return { say: "" };
  if (open?.status === "accepted") return { say: `${step.v} still has to tap “Trade done” on their phone. Then you both have the right cards in ShowSwap` };
  if (open?.status === "pending") return { say: open.byMe ? `${step.v} has it on their phone and has not confirmed it yet` : `${step.v} sent you other cards for this trade. Answer them in your messages` };
  proposeTrade(userId, { attendeeCards: step.give.map((g) => Number(g.k.slice(1))), vendorCards: [step.get], note: "We agreed this at your table. Accept it here, and tap “Trade done” when we have swapped the cards." });
  if (!same(w.stored, plan.path)) keep(userId, show, plan, at);
  return { say: "" };
}
/** The plan goes. Cards and trades stay as they are. */
export function stopTradeUp(userId: number, showId: number): void {
  getDb().prepare("DELETE FROM trade_ups WHERE user_id = ? AND show_id = ?").run(userId, showId);
}
