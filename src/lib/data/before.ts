// "Before the doors": the few tables worth a dealer's twenty minutes while everybody sets up, and why. One show, before it opens; what to
// buy here for a later show is ./shopping.
//
// WHO SEES IT. A round is for the vendor it was made for. That a table welcomes dealers, or would rather not, is seen by vendors at this
// show only. Organizers get a number, from three tables up. Visitors and the pages for them have nothing of this.
//
// WHAT IT MAY SAY OF PEOPLE. A vendor knows their own customers by name, so more is needed here than elsewhere (./small-groups):
// - three people with some history want the card, and at least three more customers do not. Otherwise "your customers" would be a list.
// - said as "3 or more", "5 or more": a count that moves by one says who came or went.
// - only people who had to do with this vendor before the window began, and blocks from before it. So nobody finds out what one person
//   wants by blocking them, or by getting them to ask for something, and looking again.
// - searches carry no account, so they are not a customer's wish and do not count.
// A name is only ever given for what that person told this very vendor: a "bring it" request to them.
//
// WHAT IS LEFT OUT. A card that is held or asked for, that somebody was told is coming, or that goes together with others. Tables that said
// "not before the doors", that are closed to this vendor, or that said they are full.
import { labels } from "@/lib/best/round";
import { BUDGETS, MAX_LINE, MAX_TABLES, MINUTES_PER_TABLE, crowdWords, type BeforeCard, type BeforeRound, type BeforeTable, type BeforeView, type Reason } from "@/lib/before/round";
import { getDb, kept } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import { gridOf } from "@/lib/route/grid";
import { planLoop } from "@/lib/route/loop";
import { kindLabel, saysMoney } from "@/lib/sell/kinds";
import type { Show, ShowVendor, Want } from "@/lib/types";
import { beforeDoors, welcomeOf, type Before, type Welcome } from "./before-state";
import { myBuying } from "./buying";
import { unmetDemand } from "./demand";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import type { Listed } from "./sheets";
import { getShow } from "./shows";
import { FEWEST_PEOPLE, counted, enough } from "./small-groups";
import { assertActive, closedTo, pauseOf } from "./standing";
import { Hall, saysWhy } from "./trade-up";
import { atShow, cleanIds } from "./util";
import { getRegistration } from "./vendors";
import { caseMatcher } from "./want-match";

/** Cards on each side of a stop, and stops that are tried for a round. */
const CARDS = 4, CANDIDATES = 14;
/** Fillers only join a round with fewer real stops than this, and never more than two. */
const FEW_STOPS = 3, FILLERS = 2;
/** A card of a kind that somebody buys is worth carrying over from here on. One of these alone is not worth the walk, unless it is a big one. */
const CARRY_CENTS = 1000, BIG_CENTS = 5000;
/** The most valuable cards of a case that are compared with what others say they buy. */
const COMPARED = 400;

interface DoorsRow extends Record<string, unknown> { show_vendor_id: number; welcome: number; line: string; been: string; been_on: string }
const doorsAt = (showId: number) => kept<DoorsRow>("SELECT d.* FROM show_vendors sv JOIN dealer_doors d ON d.show_vendor_id = sv.id WHERE sv.show_id = ?", showId);
const beenIn = (row: DoorsRow | undefined, day: string): number[] => {
  if (!row || row.been_on !== day) return [];
  try { return cleanIds(JSON.parse(row.been) as number[]); } catch { return []; }
};

/** A vendor's own table at a show that is not over. */
function mine(userId: number, showId: number, at: Clock): { show: Show; reg: ShowVendor; before: Before } {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const reg = getRegistration(userId, showId), before = beforeDoors(show, at);
  if (!reg) throw new NotAllowedError("This is for vendors at this show");
  if (!before) throw new ValidationError("This show is over");
  return { show, reg, before };
}

// ---------------------------------------------------------------- what a table says to other dealers

export interface MyDoors { welcome: Welcome; line: string }
export function myDealerDoors(showVendorId: number): MyDoors {
  const row = getDb().prepare("SELECT welcome, line FROM dealer_doors WHERE show_vendor_id = ?").get(showVendorId) as Pick<DoorsRow, "welcome" | "line"> | undefined;
  return { welcome: welcomeOf(row?.welcome), line: row?.line ?? "" };
}
export function setDealerDoors(userId: number, showId: number, input: { welcome: string; line?: string }, at: Clock = new Date()): MyDoors {
  assertActive(userId);
  const { reg } = mine(userId, showId, at);
  const welcome = input.welcome === "yes" ? 1 : input.welcome === "no" ? -1 : 0;
  const line = welcome === 1 ? (input.line ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim() : "";
  if (line.length > MAX_LINE) throw new ValidationError(`Keep it to ${MAX_LINE} letters`);
  if (saysMoney(line)) throw new ValidationError("Leave out prices and percentages. You agree a price at the table, and ShowSwap does not record offers.");
  const old = myDealerDoors(reg.id);
  if (old.welcome !== welcomeOf(welcome) || old.line !== line) {
    getDb().prepare("INSERT INTO dealer_doors (show_vendor_id, welcome, line) VALUES (?, ?, ?) ON CONFLICT (show_vendor_id) DO UPDATE SET welcome = excluded.welcome, line = excluded.line").run(reg.id, welcome, line);
  }
  return { welcome: welcomeOf(welcome), line };
}

/** Ticks from the round, in the order they were made. Everybody who works this table has the same list. */
export function beenBefore(userId: number, showId: number, ticks: readonly { id: number; been: boolean }[], at: Clock = new Date()): number[] {
  const { reg, before } = mine(userId, showId, at);
  const row = getDb().prepare("SELECT * FROM dealer_doors WHERE show_vendor_id = ?").get(reg.id) as DoorsRow | undefined;
  const had = beenIn(row, before.day), now = new Set(had);
  for (const t of ticks.slice(0, 50)) if (t.been) now.add(t.id); else now.delete(t.id);
  const there = new Set(cleanIds([...now]).filter((id) => had.includes(id) || getDb().prepare("SELECT 1 FROM show_vendors WHERE id = ? AND show_id = ? AND id <> ?").get(id, showId, reg.id)));
  const list = JSON.stringify([...there].slice(-60));
  if (list !== JSON.stringify(had)) {
    getDb().prepare("INSERT INTO dealer_doors (show_vendor_id, been, been_on) VALUES (?, ?, ?) ON CONFLICT (show_vendor_id) DO UPDATE SET been = excluded.been, been_on = excluded.been_on").run(reg.id, list, before.day);
  }
  return [...there];
}

/** For the organizer: how many tables take part, theirs not counted. Null for fewer than three. */
export function dealersTakingPart(organizerId: number, showId: number): number | null {
  const show = getShow(showId);
  if (!show || show.organizer_id !== organizerId) return null;
  const { n } = getDb().prepare("SELECT COUNT(*) AS n FROM show_vendors sv JOIN dealer_doors d ON d.show_vendor_id = sv.id WHERE sv.show_id = ? AND sv.user_id <> ? AND (d.welcome = 1 OR d.been <> '[]')").get(showId, organizerId) as { n: number };
  return enough(n) ? n : null;
}

// ---------------------------------------------------------------- the round

/** Cards that somebody has first call on. */
function spokenFor(showId: number): Set<number> {
  return new Set([
    ...kept<{ id: number }>(`SELECT DISTINCT x.show_card_id AS id FROM ${atShow("reservations")} WHERE sv.show_id = ? AND x.status IN ('pending','confirmed')`, showId),
    ...kept<{ id: number }>(`SELECT DISTINCT x.show_card_id AS id FROM ${atShow("bring_requests")} WHERE sv.show_id = ? AND x.status IN ('waiting','coming')`, showId),
  ].map((r) => r.id));
}
/** People who had to do with this vendor before `since`. For counting only. */
function customersOf(userId: number, showId: number, since: string): Set<number> {
  const db = getDb();
  const ids = [
    ...db.prepare(`SELECT x.requester_id AS id FROM ${atShow("reservations")} WHERE sv.show_id = ? AND sv.user_id = ? AND x.created_at < ?`).all(showId, userId, since),
    ...db.prepare(`SELECT x.user_id AS id FROM ${atShow("walk_cards")} WHERE sv.show_id = ? AND sv.user_id = ? AND x.saved_at < ?`).all(showId, userId, since),
    ...db.prepare(`SELECT x.user_id AS id FROM ${atShow("bring_requests")} WHERE sv.show_id = ? AND sv.user_id = ? AND x.created_at < ?`).all(showId, userId, since),
    ...db.prepare("SELECT CASE WHEN starter_id = ? THEN vendor_id ELSE starter_id END AS id FROM threads WHERE (starter_id = ? OR vendor_id = ?) AND created_at < ?").all(userId, userId, userId, since),
  ] as { id: number }[];
  const apart = db.prepare("SELECT user_id AS id FROM accounts_off WHERE at < ? UNION SELECT blocked_id FROM blocks WHERE blocker_id = ? AND at < ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ? AND at < ?").all(since, userId, since, userId, since) as { id: number }[];
  const people = new Set(ids.map((r) => r.id));
  for (const { id } of apart) people.delete(id);
  return counted(userId, people);
}

/** "Pokemon, 1st Edition" is not about Yu-Gi-Oh! with a 1st Edition stamp. */
const sameGame = (says: readonly string[], kinds: readonly string[]) => !says.length || kinds.some((k) => says.some((x) => x.split(":")[0] === k.split(":")[0]));
const printing = (c: Pick<Listed, "name" | "set_name" | "card_number" | "variant">) => `${c.name}|${c.set_name}|${c.card_number}|${c.variant}`.toLowerCase();
interface Pick_ { l: Listed; /** 2: on a list, or by name. 1: of a kind that is bought. */ grade: number; why: string }
interface Found { get: Pick_[]; bring: Pick_[]; reason: Reason; score: number }

/** `at`: the moment the round is for. `since`: when the window began, or now when it has not. */
function build(userId: number, show: Show, reg: ShowVendor, at: number, since: number, been: ReadonlySet<number>): Pick<BeforeView, "tables" | "rounds" | "welcoming" | "map" | "start"> & { names: Map<number, { id: number; name: string; booth: string }> } {
  const clock = new Date(at), hall = new Hall(userId, show, clock), says = new Map(doorsAt(show.id).map((r) => [r.show_vendor_id, r]));
  const names = new Map([...hall.tables.values()].map((t) => [t.id, { id: t.id, name: t.name, booth: t.booth }]));
  for (const id of hall.tables.keys()) if (says.get(id)?.welcome === -1) hall.tables.delete(id);
  const taken = spokenFor(show.id), cents = (l: Listed) => hall.value(l.card_id)?.cents ?? null;
  const free = (l: Listed) => l.status === "available" && l.location !== "off_site" && l.intent !== "pc" && !taken.has(l.id) && !hall.inLot(l.id);
  const byValue = (a: Listed, b: Listed) => (cents(b) ?? -1) - (cents(a) ?? -1) || a.id - b.id;
  /** Worth carrying across a hall for somebody who buys the kind. A slab nobody has a value for may be. */
  const carries = (l: Listed) => { const c = cents(l); return c === null ? l.grader !== "" : c >= CARRY_CENTS; };
  const own = hall.cardsAt(reg.id), ownFree = own.filter(free).sort(byValue), ownHas = new Set(own.filter((l) => l.location !== "off_site" && l.status === "available").map(printing));
  const theirs = [...hall.tables.keys()].flatMap((id) => hall.cardsAt(id).filter(free));

  // What this vendor looks for: their want list, what somebody asked them for, what their customers want, what they say they buy.
  const looks = new Map<number, Pick_ & { from: Reason }>();
  const look = (l: Listed, grade: number, why: string, from: Reason) => { if (!looks.has(l.id)) looks.set(l.id, { l, grade, why, from }); };
  const db = getDb(), closed = closedTo(userId);
  const asks = db.prepare(
    `SELECT x.user_id AS person, u.name AS who, x.status AS status, sc.id AS card FROM ${atShow("bring_requests")} JOIN users u ON u.id = x.user_id
     WHERE sv.show_id = ? AND sv.user_id = ? AND x.status IN ('staying','gone') ORDER BY x.id`,
  ).all(show.id, userId) as { person: number; who: string; status: string; card: number }[];
  if (asks.length) {
    const wanted = new Map(asks.filter((a) => !closed.has(a.person)).flatMap((a) => { const l = hall.listed(a.card); return l ? [[printing(l), a] as const] : []; }));
    for (const l of theirs) { const a = wanted.get(printing(l)); if (a && !ownHas.has(printing(l))) look(l, 3, `${a.who} asked you for one`, "asked"); }
  }
  const wants = db.prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id").all(userId, show.id) as Want[];
  const named = new Set<number>();
  if (wants.length) { const find = caseMatcher(theirs); for (const w of wants) for (const l of find(w)) { named.add(l.id); look(l, 2, `“${w.query}” is on your want list`, "mine"); } }
  const people = customersOf(userId, show.id, new Date(since).toISOString());
  if (people.size >= FEWEST_PEOPLE * 2) {
    const demand = unmetDemand(userId, show.id, theirs.filter((l) => !ownHas.has(printing(l))).map((l) => ({ ...l, text: undefined })), true);
    const byId = new Map(theirs.map((l) => [l.id, l])), wishes = new Map<string, { n: number; cards: Listed[] }>();
    for (const [c, list] of demand) {
      const n = new Set(list.flatMap((w) => w.users).filter((u) => people.has(u))).size;
      // A common they are all missing is not what anybody crosses a hall for.
      if (!enough(n) || people.size < n + FEWEST_PEOPLE || !carries(byId.get(c.id)!)) continue;
      const key = printing(c), w = wishes.get(key) ?? { n: 0, cards: [] };
      wishes.set(key, { n: Math.max(n, w.n), cards: [...w.cards, byId.get(c.id)!] });
    }
    for (const { n, cards } of wishes.values()) for (const l of cards) look(l, 3, crowdWords(n), "customers");
  }
  const me = myBuying(userId, show, clock);
  if (!me.full) for (const l of theirs) {
    if (looks.has(l.id) || !carries(l) || ownHas.has(printing(l))) continue;
    const thing = hall.won(l).thing, s = saysWhy(me.says, thing);
    if (s.grade && sameGame(me.says.kinds, thing.kinds)) look(l, s.grade, `you buy ${s.words}`, "mine");
  }

  const found = new Map<number, Found>();
  const byTable = new Map<number, (Pick_ & { from: Reason })[]>();
  for (const p of looks.values()) { const t = byTable.get(p.l.show_vendor_id); if (t) t.push(p); else byTable.set(p.l.show_vendor_id, [p]); }
  // One of a card, and the ones that say most first.
  const best = <P extends Pick_>(list: P[]): P[] => {
    const seen = new Set<string>();
    return list.sort((a, b) => b.grade - a.grade || byValue(a.l, b.l)).filter((p) => { const k = `${p.l.name}|${p.l.set_name}`.toLowerCase(); return seen.has(k) ? false : (seen.add(k), true); }).slice(0, CARDS);
  };
  const weight = (list: readonly Pick_[]) => list.reduce((sum, p) => sum + p.grade * (0.5 + Math.log10(1 + (cents(p.l) ?? 500) / 100)), 0);
  for (const t of hall.tables.values()) {
    const has = new Set(hall.cardsAt(t.id).filter((l) => l.status === "available").map(printing)), bring: Pick_[] = [];
    if (!t.full) ownFree.forEach((l, i) => {
      const listed = hall.isWanted(t.id, hall.won(l));
      // "Before closing" is not now, and whoever has one does not need mine.
      if (!listed && (i >= COMPARED || t.says?.when === "closing" || !carries(l) || has.has(printing(l)))) return;
      const item = hall.won(l), w = hall.why(t.id, item);
      if (w.grade && (listed || sameGame(t.says!.kinds, item.thing.kinds))) bring.push({ l, grade: w.grade, why: w.words });
    });
    const enoughOf = (list: Pick_[]) => (list.some((p) => p.grade > 1 || (cents(p.l) ?? 0) >= BIG_CENTS) || list.length > 1 ? list : []);
    const all = byTable.get(t.id) ?? [], strong = all.filter((p) => p.grade > 1), give = enoughOf(best(bring)), firm = give.some((p) => p.grade > 1);
    let get = best(all), reason: Reason;
    if (give.length && enoughOf(get).length && (strong.length || firm)) reason = "both";
    else if (strong.some((p) => p.from === "asked")) reason = "asked";
    else if (strong.some((p) => p.from === "customers")) reason = "customers";
    else if (give.length && (firm || !strong.length)) reason = "they";
    else if (strong.length) reason = "mine";
    else continue;
    // What a table is not on the round for is left out: a card of a kind I buy is no reason to look here when nobody looks for mine.
    if (reason === "they") get = get.filter((p) => p.grade > 1);
    const base: Record<Reason, number> = { both: 100, asked: 80, customers: 70, they: firm ? 50 : 30, mine: 35, fits: 0 };
    found.set(t.id, { get, bring: give, reason, score: base[reason] + Math.min(25, weight(get) + weight(give)) + (says.get(t.id)?.welcome === 1 ? 8 : 0) });
  }
  // Six tables have the card that customers want: one of them is the place to get it, the one that is worth going to anyway.
  const order = () => [...found].sort((a, b) => b[1].score - a[1].score || a[0] - b[0]);
  const there = new Set<string>();
  for (const [id, f] of order()) {
    if (f.reason !== "customers" && f.reason !== "mine" && f.reason !== "asked") { for (const p of f.get) there.add(printing(p.l)); continue; }
    f.get = f.get.filter((p) => !there.has(printing(p.l)));
    // One small card because I buy that sort of thing is no walk. One from my want list is.
    if (f.reason === "mine" && f.get.length === 1 && !named.has(f.get[0].l.id) && (cents(f.get[0].l) ?? 0) < BIG_CENTS) f.get = [];
    if (!f.get.length) { if (f.bring.length) f.reason = "they"; else found.delete(id); }
    for (const p of f.get) there.add(printing(p.l));
  }
  if (found.size < FEW_STOPS) fillers(hall, own, theirs, found, { carries, ownHas, cents }).slice(0, FILLERS).forEach(([id, f]) => found.set(id, f));

  // As many of them as fit, the best first, in the order of the hall.
  const line = (p: Pick_): BeforeCard => ({
    id: p.l.id, name: p.l.name, value: hall.value(p.l.card_id), why: p.why,
    line: [[p.l.grader, p.l.grade].filter(Boolean).join(" "), p.l.set_name, p.l.card_number && `#${p.l.card_number}`, p.l.variant].filter(Boolean).join(" · "),
  });
  const { map } = hall, spot = (booth: string) => (map ? labels(map, booth).filter((l) => gridOf(map).approaches(l).length) : []);
  const home = spot(reg.booth)[0] ?? null;
  let start: BeforeView["start"] = null;
  const plan = (chosen: readonly (readonly [number, Found])[]) => {
    const places = new Map(chosen.map(([id]) => [id, spot(names.get(id)!.booth)]));
    const mapped = chosen.filter(([id]) => places.get(id)!.length), off = chosen.filter(([id]) => !places.get(id)!.length);
    const first = mapped.find(([, f]) => f.reason === "both")?.[0] ?? null;
    return BUDGETS.map((budget): BeforeRound => {
      const loop = map && mapped.length ? planLoop({ map, here: home, home, left: budget, first, talk: MINUTES_PER_TABLE, most: MAX_TABLES, stops: mapped.map(([id]) => ({ id, booths: places.get(id)!, pulls: true })) }) : null;
      if (loop?.legs.length) start = loop.start;
      const stops = (loop?.legs ?? []).map((l) => ({ id: l.id, label: l.booth, path: l.path }));
      let minutes = (loop?.walking ?? 0) + stops.length * MINUTES_PER_TABLE;
      // Where the map says nothing, a minute's walk each.
      for (const [id] of off) if (stops.length < MAX_TABLES && (!stops.length || minutes + MINUTES_PER_TABLE + 1 <= budget)) { stops.push({ id, label: "", path: [] }); minutes += MINUTES_PER_TABLE + 1; }
      return { budget, minutes, stops };
    });
  };
  // Tables that were seen to keep their place, so that the round does not grow while somebody walks it. Once all are, the next ones come up.
  const every = order();
  let rounds = plan(every.slice(0, CANDIDATES));
  if (been.size && rounds.at(-1)!.stops.every((x) => been.has(x.id))) rounds = plan(every.filter(([id]) => !been.has(id)).slice(0, CANDIDATES));
  const on = new Set(rounds.flatMap((r) => r.stops.map((s) => s.id)));
  const tables = every.filter(([id]) => on.has(id)).map(([id, f]): BeforeTable => {
    const d = says.get(id);
    return { ...names.get(id)!, reason: f.reason, welcome: d?.welcome === 1, line: d?.line ?? "", get: f.get.map(line), bring: f.bring.map(line) };
  });
  const welcoming = [...hall.tables.values()].filter((t) => says.get(t.id)?.welcome === 1 && !on.has(t.id) && !been.has(t.id)).map((t) => ({ ...names.get(t.id)!, line: says.get(t.id)!.line }))
    .sort((a, b) => a.booth.localeCompare(b.booth, "en", { numeric: true })).slice(0, 20);
  return { tables, rounds, welcoming, map, start, names };
}

/** Cards of the kind this vendor deals in, alone at a table full of something else. */
function fillers(hall: Hall, own: readonly Listed[], theirs: readonly Listed[], found: ReadonlyMap<number, Found>, { carries, ownHas, cents }: { carries: (l: Listed) => boolean; ownHas: ReadonlySet<string>; cents: (l: Listed) => number | null }): [number, Found][] {
  const tally = (cards: readonly Listed[]) => { const n = new Map<string, number>(); for (const l of cards) for (const k of hall.won(l).thing.kinds) n.set(k, (n.get(k) ?? 0) + 1); return n; };
  const kinds = new Set([...tally(own)].filter(([, n]) => n >= 10 && n >= own.length * 0.3).map(([k]) => k));
  if (!kinds.size) return [];
  const by = new Map<number, Listed[]>();
  for (const l of theirs) if (carries(l) && !found.has(l.show_vendor_id) && !ownHas.has(printing(l)) && hall.won(l).thing.kinds.some((k) => kinds.has(k))) by.set(l.show_vendor_id, [...(by.get(l.show_vendor_id) ?? []), l]);
  return [...by].flatMap(([id, cards]): [number, Found][] => {
    const all = hall.cardsAt(id), n = tally(all), says = hall.tables.get(id)!.says;
    const odd = cards.filter((l) => { const k = hall.won(l).thing.kinds.find((x) => kinds.has(x))!; return n.get(k)! <= Math.max(3, all.length * 0.05) && !says?.kinds.includes(k); });
    if (all.length < 10 || !odd.length) return [];
    const get = odd.sort((a, b) => (cents(b) ?? 0) - (cents(a) ?? 0)).slice(0, 2).map((l): Pick_ => ({ l, grade: 1, why: `one of few ${kindLabel(hall.won(l).thing.kinds.find((x) => kinds.has(x))!)} cards there` }));
    return [[id, { get, bring: [], reason: "fits", score: Math.min(10, get.reduce((s, p) => s + Math.log10(1 + (cents(p.l) ?? 0) / 100), 0)) }]];
  }).sort((a, b) => b[1].score - a[1].score || a[0] - b[0]);
}

export interface BeforePage { show: Show; state: Before; mine: MyDoors; /** Only while it is on. */ view: BeforeView | null }
/** The page of one vendor. Reading it writes nothing. */
export function beforePage(userId: number, showId: number, at: Clock = new Date()): BeforePage | null {
  const show = getShow(showId), reg = show && getRegistration(userId, showId), state = show && beforeDoors(show, at);
  if (!show || !reg || !state) return null;
  const doors = myDealerDoors(reg.id);
  if (state.state !== "on" || reg.removed_at || pauseOf(userId)) return { show, state, mine: doors, view: null };
  const been = beenIn(doorsAt(show.id).find((r) => r.show_vendor_id === reg.id), state.day);
  const { names, ...round } = build(userId, show, reg, state.at, state.example ? (at instanceof Date ? at.getTime() : Date.parse(at)) : state.from, new Set(been));
  return {
    show, state, mine: doors,
    view: { v: 1, who: userId, slug: show.slug, show: show.name, timezone: show.timezone, at: state.at, until: state.until, said: state.said, example: state.example, booth: reg.booth, ...round, been: been.flatMap((id) => names.get(id) ?? []) },
  };
}
/** For the one line on the vendor's case page: while it is on, until when. Asks for one row. */
export function beforeNote(show: Show, at: Clock = new Date()): { until: number; example: boolean } | null {
  if (showPhase(show, at) === "past") return null;
  const b = beforeDoors(show, at);
  return b?.state === "on" ? { until: b.until, example: b.example } : null;
}
/** Somebody with a table bought this card there, and it is not in their case yet: that show. */
export function caseForArrival(userId: number, cardId: number, at: Clock = new Date()): Pick<Show, "id" | "name"> | null {
  const row = getDb().prepare("SELECT h.show_id AS id FROM handovers h WHERE h.new_card_id = ? AND h.to_id = ? ORDER BY h.id DESC LIMIT 1").get(cardId, userId) as { id: number | null } | undefined;
  const show = row?.id ? getShow(row.id) : undefined, reg = show && getRegistration(userId, show.id);
  if (!show || !reg || showPhase(show, at) === "past" || getDb().prepare("SELECT 1 FROM show_cards WHERE show_vendor_id = ? AND card_id = ?").get(reg.id, cardId)) return null;
  return { id: show.id, name: show.name };
}
