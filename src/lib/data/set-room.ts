// Which holes in somebody's sets can be filled at a show, and at whose booth; and the other way round, for vendors, how many
// of their cards several set builders are missing. walk.ts calls into this file, so nothing here may import it.
import { getDb, kept, keptWork } from "@/lib/db";
import { fitsPrinting } from "@/lib/sets/identify";
import { compareSlots, slotLabel } from "@/lib/sets/checklist";
import { isNoBooth } from "@/lib/floormap";
import type { Clock } from "@/lib/format";
import type { CardLocation, CaseEntry, Show } from "@/lib/types";
import { NotAllowedError } from "./errors";
import { getCaseEntries, marketValues, type MarketValue } from "./market";
import { noteSaid } from "./note";
import { builtSetsOf, myBuiltSets, ownedInSets, type BuiltSet, type SetChase, type SlotCard } from "./sets";
import { FEWEST_PEOPLE, counted } from "./small-groups";
import { getShowStats, listShows } from "./shows";
import { getRegistration } from "./vendors";
import { isThere, listedAt } from "./sheets";

/** A vendor hears that a card is missing from sets only when this many different builders miss it. The ask log's rule (asks.ts). */
export const MIN_BUILDERS = FEWEST_PEOPLE;

export interface HoleOffer {
  /** Which hole: "<set id>:<slot>". */
  hole: string;
  set_id: number; set_name: string; slot: string;
  entry: CaseEntry;
  value: MarketValue | null;
}
interface Hit { vendor_id: number; status: string; show_id: number; show_card_id: number; location: CardLocation; variant: string; set_key: string; slot: string; total: number | null }

/** Show cards somebody holds for themselves: a held card is still one they could walk away with, and nobody else could. "<show card>:<person>". */
export function holdsAt(showIds: readonly number[]): Set<string> {
  const held = showIds.flatMap((id) => listedAt(id)).filter((l) => l.status === "reserved").map((l) => l.id);
  if (!held.length) return new Set();
  const rows = getDb()
    .prepare("SELECT show_card_id AS card, requester_id AS who FROM reservations WHERE status = 'confirmed' AND show_card_id IN (SELECT value FROM json_each(?))")
    .all(JSON.stringify(held)) as { card: number; who: number }[];
  return new Set(rows.map((r) => `${r.card}:${r.who}`));
}

/**
 * Everything in a case at these shows that is from one of these sets, read once for any number of people: returns what fills one of
 * somebody's holes and that they could walk away with.
 */
function hitsAt(showIds: readonly number[], keys: readonly string[], holds: Set<string> = holdsAt(showIds)): (userId: number, sets: readonly BuiltSet[]) => { hit: Hit; set: BuiltSet }[] {
  const asked = new Set(keys);
  const rows = [...new Set(showIds)].flatMap((show_id) => listedAt(show_id).filter((l) => l.set_key && asked.has(l.set_key) && l.intent !== "pc" && isThere(l))
    .map((l): Hit => ({ vendor_id: l.owner_id, status: l.status, show_id, show_card_id: l.id, location: l.location, variant: l.variant, set_key: l.set_key, slot: l.slot, total: l.total })))
    .sort((a, b) => a.show_card_id - b.show_card_id);
  // Set -> number -> the cards there.
  const pockets = new Map<string, Map<string, Hit[]>>();
  for (const r of rows) {
    let set = pockets.get(r.set_key);
    if (!set) pockets.set(r.set_key, (set = new Map()));
    const at = set.get(r.slot);
    if (at) at.push(r);
    else set.set(r.slot, [r]);
  }
  return (userId, sets) => {
    const out: { hit: Hit; set: BuiltSet }[] = [];
    for (const set of sets) for (const slot of set.missing) for (const hit of pockets.get(set.key)?.get(slot) ?? []) {
      if (hit.vendor_id === userId || (hit.status === "reserved" && !holds.has(`${hit.show_card_id}:${userId}`)) || !fitsPrinting(hit.variant, set.printing)) continue;
      // "4/130" in a case labelled Base Set is not the 4 of a 102-card set.
      if (hit.total !== null && set.total !== null && hit.total !== set.total) continue;
      out.push({ hit, set });
    }
    return out.sort((a, b) => a.hit.show_card_id - b.hit.show_card_id);
  };
}
/** The same for one person. */
function hits(userId: number, showIds: readonly number[], sets: readonly BuiltSet[]): { hit: Hit; set: BuiltSet }[] {
  const wanted = sets.filter((s) => s.missing.length);
  return wanted.length && showIds.length ? hitsAt(showIds, wanted.map((s) => s.key))(userId, wanted) : [];
}

export interface ShowHoles { show: Show; /** Different holes a card at the show fills. */ here: number; /** Holes only an off-site card fills. */ away: number }
/** Shows that are on or coming up, live ones first, with how many of these holes each one fills. */
export function showsForSets(userId: number, sets: readonly BuiltSet[], at: Clock = new Date()): ShowHoles[] {
  const shows = listShows({ upcoming: true, today: typeof at === "string" ? at : at.toISOString() });
  const here = new Map<number, Set<string>>(), away = new Map<number, Set<string>>();
  for (const { hit, set } of hits(userId, shows.map((s) => s.id), sets)) {
    const m = hit.location === "off_site" ? away : here;
    m.set(hit.show_id, (m.get(hit.show_id) ?? new Set()).add(`${set.id}:${hit.slot}`));
  }
  return shows.map((show) => {
    const h = here.get(show.id) ?? new Set();
    return { show, here: h.size, away: [...(away.get(show.id) ?? [])].filter((x) => !h.has(x)).length };
  });
}

export interface ShowHole { show_id: number; show_card_id: number; /** "<set id>:<slot>" */ hole: string; set_id: number; set_name: string; slot: string }
/** Every card in the room at these shows that fills one of somebody's holes, for comparing shows. `keys`: the sets that will be asked about. */
export function holesAtShows(showIds: readonly number[], keys: readonly string[], holds?: Set<string>): (userId: number, sets: readonly BuiltSet[]) => ShowHole[] {
  if (!showIds.length || !keys.length) return () => [];
  const all = hitsAt(showIds, keys, holds);
  return (userId, sets) => all(userId, sets).filter(({ hit }) => hit.location !== "off_site")
    .map(({ hit, set }) => ({ show_id: hit.show_id, show_card_id: hit.show_card_id, hole: `${set.id}:${hit.slot}`, set_id: set.id, set_name: set.name, slot: hit.slot }));
}

export interface RoomBooth {
  show_vendor_id: number; vendor_name: string; booth: string;
  /** Best copy per hole at this booth. */
  offers: HoleOffer[];
  /** Holes none of the booths before it fills. 0: worth it only for a better copy or a better deal. */
  fresh: number;
}
export interface Room {
  /** Fullest first; after that, the booth that adds the most to the ones before it. */
  booths: RoomBooth[];
  /** Different holes that can be filled here. */
  holes: number;
  /** Booths that together fill every one of them, the fewest that a walk-through finds. */
  enough: number;
  /** One card per hole, from those booths: the lowest market value where two of them have it. */
  picks: HoleOffer[];
  /** Holes no card in the room fills but one at a vendor's home would. */
  away: HoleOffer[];
}

/** Known and lower first; a card without a value after those with one. */
const cheaper = (a: HoleOffer, b: HoleOffer) => (a.value?.cents ?? Infinity) - (b.value?.cents ?? Infinity) || a.entry.show_card_id - b.entry.show_card_id;
const byHole = (a: HoleOffer, b: HoleOffer) => a.set_id - b.set_id || compareSlots(a.slot, b.slot);
function best(offers: readonly HoleOffer[]): HoleOffer[] {
  const out = new Map<string, HoleOffer>();
  for (const o of [...offers].sort(cheaper)) if (!out.has(o.hole)) out.set(o.hole, o);
  return [...out.values()].sort(byHole);
}

/** What a show can do for these sets. `vendorId`: only what this one vendor there can. */
export function getRoom(userId: number, showId: number, sets: readonly BuiltSet[], vendorId?: number): Room {
  const all = hits(userId, [showId], sets);
  const found = vendorId === undefined ? all : all.filter((f) => f.hit.vendor_id === vendorId);
  const entries = new Map(getCaseEntries(found.map((f) => f.hit.show_card_id)).map((e) => [e.show_card_id, e]));
  const values = marketValues([...entries.values()].map((e) => e.id));
  const offers = found.flatMap(({ hit, set }): HoleOffer[] => {
    const entry = entries.get(hit.show_card_id);
    return entry ? [{ hole: `${set.id}:${hit.slot}`, set_id: set.id, set_name: set.name, slot: hit.slot, entry, value: values[entry.id] ?? null }] : [];
  });
  const here = offers.filter((o) => o.entry.location !== "off_site");
  const open = new Set(here.map((o) => o.hole));
  const holes = open.size;

  const left = new Map<number, RoomBooth>();
  for (const o of here) {
    const e = o.entry;
    const b = left.get(e.show_vendor_id) ?? { show_vendor_id: e.show_vendor_id, vendor_name: e.vendor_name, booth: e.booth, offers: [], fresh: 0 };
    b.offers.push(o);
    left.set(e.show_vendor_id, b);
  }
  for (const b of left.values()) b.offers = best(b.offers);
  // Always the booth that fills the most holes still open: near the fewest stops, and easy to see why it is next.
  const booths: RoomBooth[] = [];
  // Everything but `fresh` stays the same from one round to the next, so that order is made once and the first with the most wins.
  const waiting = [...left.values()].sort((a, b) => b.offers.length - a.offers.length || Number(isNoBooth(a.booth)) - Number(isNoBooth(b.booth))
    || a.booth.localeCompare(b.booth, "en", { numeric: true }) || a.show_vendor_id - b.show_vendor_id);
  while (waiting.length) {
    let next = 0;
    if (open.size) waiting.forEach((b, i) => {
      b.fresh = b.offers.reduce((n, o) => n + Number(open.has(o.hole)), 0);
      if (b.fresh > waiting[next].fresh) next = i;
    });
    else waiting[0].fresh = 0;
    const [booth] = waiting.splice(next, 1);
    for (const o of booth.offers) open.delete(o.hole);
    booths.push(booth);
  }
  const enough = booths.filter((b) => b.fresh > 0);
  const inRoom = new Set(here.map((o) => o.hole));
  return {
    booths, holes, enough: enough.length, picks: best(enough.flatMap((b) => b.offers)),
    away: best(offers.filter((o) => o.entry.location === "off_site" && !inRoom.has(o.hole))),
  };
}

/** Show card id -> what it is for, for the walk: "Fills #58 in your Base Set." */
export function holeNotes(userId: number, showId: number): Map<number, string> {
  return holesAt(userId, showId).notes;
}
/** The notes together with holesHere, for whoever needs both. */
export function holesAt(userId: number, showId: number): { notes: Map<number, string>; here: number; sets: BuiltSet[] } {
  const sets = myBuiltSets(userId), found = hits(userId, [showId], sets);
  return {
    sets,
    notes: new Map(found.map(({ hit, set }) => [hit.show_card_id, `Fills ${slotLabel(hit.slot)} in your ${set.name}.${set.note ? ` ${noteSaid(set.note)}` : ""}`])),
    here: countHoles(found),
  };
}
/** Which of these show cards are a number that they are missing right now. */
export function fillsHole(userId: number, showCardIds: readonly number[]): Set<number> {
  const db = getDb(), chases = db.prepare("SELECT * FROM set_chases WHERE user_id = ? AND status = 'on'").all(userId) as SetChase[];
  if (!chases.length) return new Set();
  const cards = db
    .prepare("SELECT sc.id, k.set_key, k.slot, k.total, c.variant FROM show_cards sc JOIN card_slots k ON k.card_id = sc.card_id JOIN cards c ON c.id = sc.card_id WHERE sc.id IN (SELECT value FROM json_each(?))")
    .all(JSON.stringify(showCardIds)) as { id: number; set_key: string; slot: string; total: number | null; variant: string }[];
  const keys = new Set(cards.map((c) => c.set_key)), sets = builtSetsOf(chases.filter((c) => keys.has(c.set_key)));
  return new Set(cards.filter((c) => sets.some((s) => s.key === c.set_key && s.missing.includes(c.slot) && fitsPrinting(c.variant, s.printing) && (c.total === null || s.total === null || c.total === s.total))).map((c) => c.id));
}
const countHoles = (found: ReturnType<typeof hits>) => new Set(found.filter(({ hit }) => hit.location !== "off_site").map(({ hit, set }) => `${set.id}:${hit.slot}`)).size;
/**
 * The other way round, for two people at one table: which of `ownerId`'s cards fill a hole in a set `builderId` builds.
 * Card id -> the hole. For the data layer: the caller decides who may be told what.
 */
export function cardsFilling(builderId: number, ownerId: number): Map<number, { hole: string; set_name: string; slot: string }> {
  const sets = myBuiltSets(builderId).filter((s) => s.missing.length);
  const byKey = new Map(sets.map((s) => [s.key, { set: s, missing: new Set(s.missing) }]));
  const out = new Map<number, { hole: string; set_name: string; slot: string }>();
  for (const c of sets.length ? ownedInSets([ownerId], [...byKey.keys()]) : []) {
    const { set, missing } = byKey.get(c.set_key)!;
    if (c.intent === "pc" || !missing.has(c.slot) || !fitsPrinting(c.variant, set.printing)) continue;
    if (c.total !== null && set.total !== null && c.total !== set.total) continue;
    out.set(c.id, { hole: `${set.id}:${c.slot}`, set_name: set.name, slot: c.slot });
  }
  return out;
}
/** For the show page: how many of their holes are in the room. */
export function holesHere(userId: number, showId: number): number {
  return holesAt(userId, showId).here;
}

/** The same by way of a card at the show. */
const COMING_FOR = [["walk_cards", "user_id"], ["reservations", "requester_id"], ["bring_requests", "user_id"]] as const;
/** People who have done something that says they will be at this show. */
const COMING = [
  "SELECT user_id FROM walks WHERE show_id = ?",
  "SELECT user_id FROM walk_seen WHERE show_id = ?",
  "SELECT user_id FROM wants WHERE show_id = ?",
  "SELECT user_id FROM show_vendors WHERE show_id = ?",
  "SELECT user_id FROM show_plans WHERE show_id = ? AND plan = 'going'",
  "SELECT user_id FROM sighting_asks WHERE show_id = ?",
];

export type BuilderCard = SlotCard & { show_card_id: number | null; location: CardLocation | null };
/**
 * This vendor's cards that at least MIN_BUILDERS different people coming to the show are missing from a set they build.
 * The minimum is per card and not for the list as a whole: with a minimum on the total, a vendor who knows that one regular
 * builds Skyridge could read that person's missing list off their own stock. Never who, never how many.
 */
export function cardsBuildersMiss(vendorId: number, showId: number): BuilderCard[] {
  if (!getRegistration(vendorId, showId)) throw new NotAllowedError("Join this show as a vendor to see what set builders are missing");
  const db = getDb();
  const keys = db
    .prepare("SELECT k.set_key AS k FROM cards c JOIN card_slots k ON k.card_id = c.id WHERE c.owner_id = ? AND k.set_key <> '' GROUP BY k.set_key")
    .all(vendorId) as { k: string }[];
  const chases = db
    .prepare(
      `SELECT * FROM set_chases WHERE status = 'on' AND user_id <> ? AND set_key IN (SELECT value FROM json_each(?))
       AND +user_id IN (SELECT value FROM json_each(?)) ORDER BY id`,
    )
    .all(vendorId, JSON.stringify(keys.map((r) => r.k)), JSON.stringify([...counted(vendorId, comingTo(showId))])) as SetChase[];
  if (new Set(chases.map((c) => c.user_id)).size < MIN_BUILDERS) return [];
  const byKey = new Map<string, { set: BuiltSet; missing: Set<string> }[]>();
  for (const set of builtSetsOf(chases)) byKey.set(set.key, [...(byKey.get(set.key) ?? []), { set, missing: new Set(set.missing) }]);
  const inCase = new Map(
    (db.prepare("SELECT sc.card_id AS card_id, sc.id AS id, sc.location AS location FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sv.user_id = ?")
      .all(showId, vendorId) as { card_id: number; id: number; location: CardLocation }[]).map((r) => [r.card_id, r]),
  );
  return ownedInSets([vendorId], [...byKey.keys()])
    .filter((c) => c.intent !== "pc")
    .filter((c) => byKey.get(c.set_key)!.filter(({ set, missing }) => // one chase per person and set, so chases are people
      missing.has(c.slot) && fitsPrinting(c.variant, set.printing) && (c.total === null || set.total === null || c.total === set.total)).length >= MIN_BUILDERS)
    .sort((a, b) => a.set_name.localeCompare(b.set_name) || compareSlots(a.slot, b.slot))
    .map((c) => ({ ...c, show_card_id: inCase.get(c.id)?.id ?? null, location: inCase.get(c.id)?.location ?? null }));
}
/** Everybody (user ids) who has done something that says they will be at this show. For the data layer only: never show it to anyone. */
export function comingTo(showId: number): number[] {
  // One query each: Cloudflare's SQLite refuses a UNION of more than five.
  const known = COMING.flatMap((sql) => kept<{ user_id: number }>(sql, showId));
  const { card_count } = getShowStats(showId);
  for (const [table, who] of COMING_FOR) {
    // A big show person by person, by the index, for most of them are found with their first card. A small one card by card. Going through
    // the whole table, or a big show's cards, costs thousands of rows after each tap of anybody. A sale changes nothing here,
    // and nor does a card that was put in: nobody has asked for it yet, and whoever does writes `table`.
    const { n } = getDb().prepare(`SELECT MAX(rowid) AS n FROM ${table}`).get() as { n: number | null };
    const sql = card_count < (n ?? 0)
      ? `SELECT DISTINCT x.${who} AS user_id FROM show_vendors sv CROSS JOIN show_cards sc ON sc.show_vendor_id = sv.id CROSS JOIN ${table} x ON x.show_card_id = sc.id WHERE sv.show_id = ?`
      : `SELECT u.id AS user_id FROM users u WHERE EXISTS (SELECT 1 FROM ${table} x CROSS JOIN show_cards sc ON sc.id = x.show_card_id CROSS JOIN show_vendors sv ON sv.id = sc.show_vendor_id
           WHERE x.${who} = u.id AND sv.show_id = ?)`;
    known.push(...keptWork(`coming ${table} ${showId}`, [table, "show_vendors", "show_cards+"], () => getDb().prepare(sql).all(showId) as { user_id: number }[], { patch: (had) => had }));
  }
  return [...new Set(known.map((r) => r.user_id))];
}
