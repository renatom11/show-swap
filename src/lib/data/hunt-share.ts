// "Hunt together", the part under the walk: whose turn each table is, and what that does to one person's list (./walk asks it for
// everybody, and it costs somebody without a group one row). The page and what people tap are in ./hunt.
//
// WHAT THE OTHERS MAY KNOW of a person is their first name, the wants and missing numbers they left ticked, the stop they go to next, and what they answer
// about a card. A hold, a trade, a card added by hand or a want they kept to themselves makes a table theirs without a word to anybody:
// `fixed` and `Arranged.must` never leave this layer.
//
// The arrangement is kept (hunt_groups.plan), because people remember "B07 is mine". It is looked at again on every read, and written
// only when a table goes to somebody else.
import { NOT_TODAY } from "@/lib/away";
import { getDb } from "@/lib/db";
import { boothIndex, matchBooths, type BoothIndex, type FloorMap } from "@/lib/floormap";
import { showPhase, type Clock } from "@/lib/format";
import { slotLabel } from "@/lib/sets/checklist";
import { splitHall, type SplitTable, type Walker } from "@/lib/hunt/split";
import { fitsPrinting, type Printing } from "@/lib/sets/identify";
import type { Show, Want } from "@/lib/types";
import { breaksAt } from "./away";
import { getShowMap } from "./maps";
import { builtSetsOf, type SetChase } from "./sets";
import { isAtTable, openCases, type Listed } from "./sheets";
import { chunks, placeholders, tx } from "./util";
import { minuteAt } from "./walk";
import { caseMatcher } from "./want-match";

export type Says = "good" | "poor" | "gone";
export type HuntReply = "hold" | "coming" | "pass";
/** Why tables changed hands. Never says whose doing it was. */
export type HuntWhy = "left" | "joined" | "away" | "late" | "back" | "asked";
export interface HuntNews { more: number[]; less: number[]; why: HuntWhy; at: string }
export interface HuntPlan { of: Record<string, number>; news: Record<string, HuntNews> }

export interface GroupRow { id: number; show_id: number; code: string; open: number; meet_where: string; meet_at: number | null; meet_day: string; plan: string; created_at: string }
interface PersonRow {
  user_id: number; show_id: number; group_id: number; name: string; wants: string; sets: string; fixed: string; self: string; been: string; replies: string; solo: number; joined_at: string;
  here: string | null; next_vendor: number | null; day: string | null; updated_at: string | null;
}
export interface Person {
  id: number; name: string; wants: number[]; /** Set they build -> the numbers they left ticked. */ sets: Record<string, string[]>; fixed: number[]; self: number[]; been: number[]; solo: boolean;
  /** Card -> what they said, and to which answer. */
  replies: Record<string, [HuntReply, Says]>;
  /** From their walk, when they have tapped something on it today. */
  next: number | null; here: string; tapped: string | null;
}
export interface Look { show_card_id: number; by_id: number; says: Says; at: string }
export interface Crew { group: GroupRow; people: Person[]; looks: Map<number, Look> }
type Find = ReturnType<typeof caseMatcher<Listed>>;
/**
 * What is on the tables. Read it BEFORE a transaction and hand it on: in one, no kept list is used, and going through every case of a big
 * show again costs 16,000 rows. Nothing anybody taps on a walk or in a group changes a case, but for a hold, which the next look sees.
 */
export interface Hall { find: Find; /** Every card here that goes in this pocket of this set. */ pocket: (key: string, slot: string) => readonly Listed[]; tables: Map<number, Table> }
export function hallOf(showId: number): Hall {
  const cases = openCases(showId);
  const cards = cases.flatMap((c) => c.cards).filter(isAtTable).sort((a, b) => a.id - b.id);
  let pockets: Map<string, Listed[]> | undefined;
  return {
    find: caseMatcher(cards),
    pocket: (key, slot) => {
      if (!pockets) {
        pockets = new Map();
        for (const c of cards) if (c.set_key && c.intent !== "pc") { const at = `${c.set_key} ${c.slot}`, l = pockets.get(at); if (l) l.push(c); else pockets.set(at, [c]); }
      }
      return pockets.get(`${key} ${slot}`) ?? [];
    },
    tables: new Map(cases.map((c): [number, Table] => [c.id, { id: c.id, name: c.name, booth: c.booth, owner: c.user_id }])),
  };
}

const HOUR = 3_600_000;
const time = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));

/** The group somebody is in at a show. One row, and none for most people. */
export function groupIdOf(userId: number, showId: number): number | null {
  return (getDb().prepare("SELECT group_id AS id FROM hunt_people WHERE user_id = ? AND show_id = ?").get(userId, showId) as { id: number } | undefined)?.id ?? null;
}
/** Everybody in it, first come first, and what they have answered each other. */
export function crewOf(groupId: number, day: string): Crew | null {
  const db = getDb();
  const group = db.prepare("SELECT * FROM hunt_groups WHERE id = ?").get(groupId) as GroupRow | undefined;
  if (!group) return null;
  const rows = db
    .prepare("SELECT p.*, w.here, w.next_vendor, w.day, w.updated_at FROM hunt_people p LEFT JOIN walks w ON w.user_id = p.user_id AND w.show_id = p.show_id WHERE p.group_id = ? ORDER BY p.joined_at, p.user_id")
    .all(groupId) as PersonRow[];
  const looks = db.prepare("SELECT show_card_id, by_id, says, at FROM hunt_looks WHERE group_id = ?").all(groupId) as Look[];
  const people = rows.map((r): Person => {
    const on = r.day === day;
    return {
      id: r.user_id, name: r.name, wants: JSON.parse(r.wants), sets: JSON.parse(r.sets), fixed: JSON.parse(r.fixed), self: JSON.parse(r.self), been: JSON.parse(r.been), replies: JSON.parse(r.replies), solo: r.solo === 1,
      next: on ? r.next_vendor : null, here: on ? r.here ?? "" : "", tapped: on ? r.updated_at : null,
    };
  });
  return { group, people, looks: new Map(looks.map((l) => [l.show_card_id, l])) };
}

/** Is there an answer about this card that this person has not said anything to? */
export function isWaiting(p: Person, look: Look | undefined): boolean {
  if (!look || look.by_id === p.id) return false;
  const said = p.replies[look.show_card_id];
  return !said || (said[1] !== look.says && !(said[0] === "pass" && look.says === "gone"));
}

/** The numbers somebody shares and still misses, set by set. */
export interface SharedSet { id: number; key: string; name: string; total: number | null; printing: Printing; missing: string[] }
const sharedOf = new WeakMap<Person, SharedSet[]>();
export function sharedSets(p: Person): SharedSet[] {
  let sets = sharedOf.get(p);
  if (!sets) {
    const ids = Object.keys(p.sets).map(Number);
    const chases = ids.length ? (getDb().prepare("SELECT * FROM set_chases WHERE user_id = ? AND status = 'on' AND id IN (SELECT value FROM json_each(?)) ORDER BY id").all(p.id, JSON.stringify(ids)) as SetChase[]) : [];
    sets = builtSetsOf(chases).flatMap(({ id, key, name, total, printing, missing }) => {
      const may = new Set(p.sets[id]), left = missing.filter((s) => may.has(s));
      return left.length ? [{ id, key, name, total, printing, missing: left }] : [];
    });
    sharedOf.set(p, sets);
  }
  return sets;
}

/** `set`: it is for a missing number, and not for a want. */
export interface Hit { card: Listed; query: string; set?: true }
/** Card -> what it is for, for each person: only wants and missing numbers they share, and only cards that are on a table here. */
export function sharedHits(people: readonly Person[], show: Show, { find, pocket }: Pick<Hall, "find" | "pocket">): Map<number, Map<number, Hit>> {
  const out = new Map(people.map((p) => [p.id, new Map<number, Hit>()]));
  for (const p of people) for (const set of sharedSets(p)) for (const slot of set.missing) {
    // One copy at each table is enough to go and look: the first that nobody holds.
    const at = new Map<number, Listed>();
    for (const c of pocket(set.key, slot)) {
      if (c.owner_id === p.id || !fitsPrinting(c.variant, set.printing) || (c.total !== null && set.total !== null && c.total !== set.total)) continue;
      const had = at.get(c.show_vendor_id);
      if (!had || (had.status === "reserved" && c.status !== "reserved")) at.set(c.show_vendor_id, c);
    }
    for (const card of at.values()) out.get(p.id)!.set(card.id, { card, query: `Fills #${slotLabel(slot)} in your ${set.name}.`, set: true });
  }
  const whose = new Map(people.flatMap((p) => p.wants.map((w) => [w, p.id] as const)));
  if (!whose.size) return out;
  for (const ids of chunks([...whose.keys()].sort((a, b) => a - b))) {
    const wants = getDb().prepare(`SELECT * FROM wants WHERE id IN (${placeholders(ids.length)}) AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id`).all(...ids, show.id) as Want[];
    for (const w of wants) if (whose.get(w.id) === w.user_id) for (const card of find(w)) out.get(w.user_id)!.set(card.id, { card, query: w.query });
  }
  return out;
}

export interface Table { id: number; name: string; booth: string; owner: number }
export interface Arranged extends Crew {
  hits: Map<number, Map<number, Hit>>;
  tables: Map<number, Table>;
  /** Table -> the people who still have a card there that nobody has looked at. */
  need: Map<number, Set<number>>;
  /** Table -> the people who go there whatever the group does. Not for anybody else's eyes. */
  must: Map<number, Set<number>>;
  /** Table -> who looks there for the others. */
  of: Map<number, number>;
  news: Record<string, HuntNews>;
}

const minutesLate = (p: Person, at: number) => {
  const quiet = p.tapped === null ? 0 : (at - Date.parse(p.tapped)) / 60_000;
  return !(quiet >= 20) ? 0 : Math.min(60, 15 * (1 + Math.floor((quiet - 20) / 15)));
};
const labelsOf = new WeakMap<FloorMap, BoothIndex>();
function labels(map: FloorMap | null, booth: string): string[] {
  if (!map) return [];
  let index = labelsOf.get(map);
  if (!index) labelsOf.set(map, (index = boothIndex(map.booths.map((b) => b.label))));
  return matchBooths(booth, index);
}
/** Worked out once for as long as nothing it depends on changes. */
const worked = new Map<number, { key: string; map: FloorMap | null; of: Map<number, number> }>();
const MAX_WORKED = 200;

/** Whose turn each table is right now. Writes only when that is somebody else than before. `why`: what the person who reads this has just done. */
export function arrange(crew: Crew, show: Show, at: Clock, hall: Hall, why?: HuntWhy): Arranged {
  const { group, people, looks } = crew, { tables } = hall;
  const live = showPhase(show, at) === "live", now = live ? minuteAt(show, at) : 0;
  const hits = sharedHits(people, show, hall);
  const away = live ? breaksAt(show, at) : new Map<number, { minute: number; about: string }>();
  const active = people.filter((p) => !p.solo);
  const need = new Map<number, Set<number>>(), must = new Map<number, Set<number>>();
  const put = (m: Map<number, Set<number>>, v: number, id: number) => { const s = m.get(v); if (s) s.add(id); else m.set(v, new Set([id])); };
  for (const p of active) {
    const been = new Set(p.been);
    for (const { card } of hits.get(p.id)!.values()) {
      const look = looks.get(card.id), said = p.replies[card.id]?.[0];
      if (look && look.by_id !== p.id) { if (said === "coming" && !isWaiting(p, look) && !been.has(card.show_vendor_id)) put(must, card.show_vendor_id, p.id); continue; }
      // On hold for somebody. If that is them, the walk knows, and it is in `fixed`.
      if (card.status === "reserved" || been.has(card.show_vendor_id)) continue;
      put(need, card.show_vendor_id, p.id);
    }
    for (const v of p.fixed) if (tables.has(v)) put(must, v, p.id);
    for (const v of p.self) if (need.get(v)?.has(p.id)) put(must, v, p.id);
    // On the way there for a card of their own: nobody sends them back.
    if (p.next !== null && need.get(p.next)?.has(p.id) && !away.has(p.next)) put(must, p.next, p.id);
  }

  const old = JSON.parse(group.plan) as Partial<HuntPlan>;
  const before = new Map(Object.entries(old.of ?? {}).map(([v, id]) => [Number(v), id]));
  // A table nobody comes to today is nobody's turn.
  const ids = [...new Set([...need.keys(), ...must.keys()])].filter((v) => away.get(v)?.about !== NOT_TODAY).sort((a, b) => a - b);
  const map = getShowMap(show.id);
  const split = ids.map((v): SplitTable => {
    const wanted = [...(need.get(v) ?? [])], there = active.filter((p) => p.been.includes(v));
    // Somebody was there and has said nothing about the rest. It is not another friend's turn, but that of whoever wants the card.
    const can = there.length ? wanted : active.filter((p) => tables.get(v)!.owner !== p.id).map((p) => p.id);
    return { id: v, booths: labels(map, tables.get(v)!.booth), can: wanted.length ? can : [], must: [...(must.get(v) ?? [])], back: away.get(v)?.minute ?? null };
  });
  const alone = (p: Person) => ids.filter((v) => need.get(v)?.has(p.id) || must.get(v)?.has(p.id)).length;
  const walkers = active.map((p): Walker => ({ id: p.id, here: p.here || null, next: p.next !== null && !away.has(p.next) ? p.next : null, late: live ? minutesLate(p, time(at)) : 0, alone: alone(p) }));
  const waiting = split.some((t) => t.back !== null);
  const key = JSON.stringify([split, walkers, [...before], waiting ? Math.floor(now / 10) : 0, why === "joined"]);
  let done = worked.get(group.id);
  if (!done || done.key !== key || done.map !== map) {
    done = { key, map, of: splitHall({ map, tables: split, walkers, now, before, fresh: why === "joined" }) };
    worked.delete(group.id);
    worked.set(group.id, done);
    if (worked.size > MAX_WORKED) worked.delete(worked.keys().next().value!);
  }
  const of = done.of;

  const news = { ...old.news };
  const moved = [...of].filter(([v, id]) => before.get(v) !== id);
  if (moved.length) {
    if (before.size) {
      const here = new Set(people.map((p) => p.id));
      const fresh = active.some((p) => ![...before.values()].includes(p.id));
      // Whoever has not set off yet is not surprised by anything.
      for (const p of active.filter((o) => o.tapped)) {
        // Whoever goes there anyway notices nothing.
        const more = moved.filter(([v, id]) => id === p.id && before.has(v) && !must.get(v)?.has(p.id)).map(([v]) => v);
        const less = moved.filter(([v]) => before.get(v) === p.id && !must.get(v)?.has(p.id)).map(([v]) => v);
        if (!more.length && !less.length) continue;
        const from = more.map((v) => people.find((o) => o.id === before.get(v)));
        const reason: HuntWhy = why ?? (moved.some(([v]) => before.has(v) && !here.has(before.get(v)!)) ? "left" : more.length && more.every((v, i) => from[i]?.been.includes(v)) ? "back"
          : fresh ? "joined" : moved.some(([v]) => away.has(v)) ? "away" : people.some((o) => minutesLate(o, time(at)) > 0) ? "late" : "asked");
        // Two things of one kind are told together. After something else, the latest is what matters.
        const last = shownNews(news[p.id], p, at), had = last?.why === reason ? last : null;
        news[p.id] = {
          more: [...new Set([...(had?.more ?? []), ...more])].filter((v) => !less.includes(v)), less: [...new Set([...(had?.less ?? []), ...less])].filter((v) => !more.includes(v)),
          why: reason, at: new Date(time(at)).toISOString(),
        };
      }
    }
    for (const k of Object.keys(news)) if (!people.some((p) => String(p.id) === k)) delete news[k];
    const plan: HuntPlan = { of: { ...Object.fromEntries(before), ...Object.fromEntries(of) }, news };
    getDb().prepare("UPDATE hunt_groups SET plan = ? WHERE id = ?").run((group.plan = JSON.stringify(plan)), group.id);
  }
  return { group, people, looks, hits, tables, need, must, of, news };
}
/** What changed for somebody since they last tapped anything on their walk. After an hour it is no news. */
export function shownNews(n: HuntNews | undefined, p: Person, at: Clock): HuntNews | null {
  return n && (n.more.length || n.less.length) && !(p.tapped && p.tapped >= n.at) && time(at) - Date.parse(n.at) < HOUR ? n : null;
}

/** One line of somebody's own list, as ./walk has it. */
export interface OwnReason { card: number; vendor: number; reason: string; pulls: boolean; done: boolean }
/** A card to look at for friends. `coming`: those who have read the answer and are on their way. */
export interface ForFriends { names: string[]; says: Says | null; coming: string[] }
export interface Shared {
  /** Cards that are no reason to walk there: a friend looks, or has looked. */
  off: Set<number>;
  /** Cards they have passed on. */
  drop: Set<number>;
  friends: Map<number, ForFriends>;
  /** Cards for a missing number they share, at tables that are theirs to see to: a set brings no card on a walk by itself. */
  sets: Map<number, string>;
}

/** What the group does to one person's walk. Null for everybody without one. */
export function shareWalk(userId: number, show: Show, day: string, at: Clock, own: readonly OwnReason[], hall: () => Hall): Shared | null {
  const id = groupIdOf(userId, show.id);
  const crew = id === null ? null : crewOf(id, day), me = crew?.people.find((p) => p.id === userId);
  if (!crew || !me) return null;
  const there = hall();
  const mine = sharedHits([me], show, there).get(userId)!;
  const mineAt = new Set([...mine.values()].map((h) => h.card.show_vendor_id));
  const isShared = (r: OwnReason) => r.reason === "want" && mine.has(r.card);
  const fixed = [...new Set(own.filter((r) => !r.done && (r.pulls ? !isShared(r) : r.reason === "offer" && mineAt.has(r.vendor))).map((r) => r.vendor))].sort((a, b) => a - b);
  if (JSON.stringify(fixed) !== JSON.stringify(me.fixed)) {
    getDb().prepare("UPDATE hunt_people SET fixed = ? WHERE user_id = ? AND show_id = ?").run(JSON.stringify((me.fixed = fixed)), userId, show.id);
  }
  const a = arrange(crew, show, at, there);
  const out: Shared = { off: new Set(), drop: new Set(), friends: new Map(), sets: new Map() };
  for (const [card, { card: c, query, set }] of mine) {
    const look = crew.looks.get(card), said = me.replies[card]?.[0];
    if (look && look.by_id !== userId) {
      if (isWaiting(me, look) || said === "hold") out.off.add(card);
      else if (said === "pass") out.drop.add(card);
      else if (set && said === "coming") out.sets.set(card, query);
      continue;
    }
    const goes = a.of.get(c.show_vendor_id);
    if (!me.solo && goes !== undefined && goes !== userId && !a.must.get(c.show_vendor_id)?.has(userId)) out.off.add(card);
    else if (set && !me.solo && c.status !== "reserved") out.sets.set(card, query);
  }
  if (me.solo) return out;
  for (const p of crew.people) {
    if (p.id === userId || p.solo) continue;
    for (const [card, { card: c }] of a.hits.get(p.id)!) {
      const v = c.show_vendor_id, look = crew.looks.get(card);
      if (c.owner_id === userId) continue;
      // What they have just answered stays on the list until they are done at the table.
      const answered = look?.by_id === userId && !me.been.includes(v) && time(at) - Date.parse(look.at) < HOUR;
      if (!answered && !(a.of.get(v) === userId && !look && a.need.get(v)?.has(p.id) && !a.must.get(v)?.has(p.id) && c.status === "available")) continue;
      const f = out.friends.get(card) ?? { names: [], says: answered ? look!.says : null, coming: [] };
      f.names.push(p.name);
      if (answered && p.replies[card]?.[0] === "coming" && !isWaiting(p, look)) f.coming.push(p.name);
      out.friends.set(card, f);
    }
  }
  return out;
}

/** A want is deleted: its number may be the next one's, and that one is private until they say otherwise. For ./wants. */
export function unshareWant(userId: number, wantId: number): void {
  const db = getDb();
  for (const r of db.prepare("SELECT show_id, wants FROM hunt_people WHERE user_id = ?").all(userId) as { show_id: number; wants: string }[]) {
    const wants = JSON.parse(r.wants) as number[];
    if (wants.includes(wantId)) db.prepare("UPDATE hunt_people SET wants = ? WHERE user_id = ? AND show_id = ?").run(JSON.stringify(wants.filter((w) => w !== wantId)), userId, r.show_id);
  }
}
/** "Done here", or that taken back: for ./walk. */
export function huntWalked(userId: number, showId: number, showVendorId: number | null, done: boolean): void {
  const db = getDb();
  const row = db.prepare("SELECT been FROM hunt_people WHERE user_id = ? AND show_id = ?").get(userId, showId) as { been: string } | undefined;
  if (!row) return;
  const been = new Set(JSON.parse(row.been) as number[]), was = been.size;
  if (showVendorId === null) been.clear();
  else if (done) been.add(showVendorId);
  else been.delete(showVendorId);
  if (been.size !== was) db.prepare("UPDATE hunt_people SET been = ? WHERE user_id = ? AND show_id = ?").run(JSON.stringify([...been]), userId, showId);
}

/** Out, with everything they told the group. The last one takes the group along. What is left of the tables is split again when somebody looks. */
export function takeOutOfHunt(userId: number, showId: number): void {
  const db = getDb();
  tx(() => {
    const id = groupIdOf(userId, showId);
    if (id === null) return;
    db.prepare("DELETE FROM hunt_looks WHERE group_id = ? AND by_id = ?").run(id, userId);
    db.prepare("DELETE FROM hunt_people WHERE user_id = ? AND show_id = ?").run(userId, showId);
    if (!db.prepare("SELECT 1 FROM hunt_people WHERE group_id = ? LIMIT 1").get(id)) db.prepare("DELETE FROM hunt_groups WHERE id = ?").run(id);
  });
}
/** A block, or an account that is paused or deleted (./ending). Whoever blocks is the one who goes: the others keep their group and read nothing about it. */
export function partHunts(userId: number, withId?: number): void {
  const rows = getDb()
    .prepare("SELECT show_id FROM hunt_people p WHERE user_id = ? AND (? = 0 OR EXISTS (SELECT 1 FROM hunt_people o WHERE o.group_id = p.group_id AND o.user_id = ?))")
    .all(userId, withId ?? 0, withId ?? 0) as { show_id: number }[];
  for (const r of rows) takeOutOfHunt(userId, r.show_id);
}
/** A group is for one show. When that is over, nothing is left of it. */
export function sweepHunts(at: Clock = new Date()): void {
  const over = new Date(time(at) - 2 * 24 * HOUR).toISOString().slice(0, 10), db = getDb();
  const groups = db.prepare("SELECT g.id FROM hunt_groups g JOIN shows s ON s.id = g.show_id WHERE s.ends_on < ?").all(over) as { id: number }[];
  for (const { id } of groups) {
    db.prepare("DELETE FROM hunt_looks WHERE group_id = ?").run(id);
    db.prepare("DELETE FROM hunt_people WHERE group_id = ?").run(id);
    db.prepare("DELETE FROM hunt_groups WHERE id = ?").run(id);
  }
}
