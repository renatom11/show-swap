// "What this hall is missing": up to three kinds of card that people coming to a show are after and no table there has listed, for its
// organizer, with vendors who showed that kind somewhere else. After the show, what people did not find, for next year's tables.
//
// What keeps it from being about somebody:
// - Only kinds of card ("Pokémon cards from 1999 to 2003", maybe graded), never a card, a search or a want.
// - From FEWEST_PEOPLE people up, who count for others (./small-groups) and are not the organizer; and in steps of 3, 5, 10, 15 ...
// - Counted at most every REFRESH_HOURS and stored, so looking again, or making an account or a want in between, shows nothing new.
//   After the show it is counted once more and then stays.
// - Want lists and searches may be the same people, so they are never added up. A search has no account.
// Vendors are found by the kind of card alone. That one of theirs is on somebody's list is not said to anyone.
import { getDb, keptWork } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import type { GapCount, GapForm } from "@/lib/hall-gaps/words";
import { step } from "@/lib/hall-gaps/words";
import { kindsOf, thingOfLine } from "@/lib/sell/kinds";
import { fitsPrinting } from "@/lib/sets/identify";
import type { Hall } from "@/lib/tables/hall";
import type { Card, Show } from "@/lib/types";
import { ASKS_KEPT_DAYS, unansweredAt } from "./asks";
import { NotAllowedError, NotFoundError } from "./errors";
import { hallOf } from "./knock";
import { comingTo } from "./set-room";
import { builtSetsOf, type SetChase } from "./sets";
import { cardsIn, howIn, listedById, openCases, type Listed } from "./sheets";
import { shownWith } from "./shown";
import { getShow } from "./shows";
import { FEWEST_PEOPLE, counted } from "./small-groups";
import { activeWantsFor, caseMatcher } from "./want-match";

/** As many as an organizer can do something about. */
export const MOST_GAPS = 3;
/** Vendors remembered for a gap. The page shows fewer, and some drop out before it does (./invites). */
const MOST_VENDORS = 10;
/** With fewer cards of a kind on show it was not what they brought. */
const FEWEST_CARDS = 3;
const REFRESH_HOURS = 20;
/** Shows further back say little about what a vendor still has. */
const SEEN_DAYS = 365;
/** From so many shows on, older ones are not looked at. */
const MOST_SHOWS = 60;
const DAY_MS = 86_400_000;

/** As it is stored. `vendors`: which case (show_vendors) held how many cards of the kind, best first. One case for each vendor. */
export interface StoredGap extends GapCount { vendors: [showVendorId: number, cards: number][] }
export interface Counted {
  /** Enough people have said what they want for a gap to show, if there were one. */
  heard: boolean;
  /** The show before this one by the same organizer. 0: none, or its searches are deleted. */
  before: number;
  gaps: StoredGap[];
}
const NOTHING: Counted = { heard: false, before: 0, gaps: [] };

// ---------------------------------------------------------------- kinds

type KindFields = Pick<Card, "name" | "category" | "set_name" | "year" | "card_number" | "variant" | "grader" | "grade">;
/** One kind for each card, so that nobody is counted for the same card twice. */
const one = (kinds: readonly string[]) => (kinds.includes("sport:old") ? "sport:old" : kinds[0] ?? "");

/** What somebody typed is of the kind it says, or else of the kind that most cards with these words in a case somewhere are. */
function kindReader(): (text: string, category?: string) => string {
  const seen = new Map<string, string>();
  const read = getDb().prepare("SELECT name, category, set_name, year, card_number, variant, grader, grade FROM cards WHERE id IN (SELECT value FROM json_each(?))");
  return (text, category = "") => {
    const key = `${text}|${category}`, had = seen.get(key);
    if (had !== undefined) return had;
    let kind = one(thingOfLine("", text).kinds);
    if (!kind || kind === "pokemon") {
      const n = new Map<string, number>(), cards = read.all(JSON.stringify([...shownWith([text])].slice(0, 15))) as KindFields[];
      for (const c of cards) { const k = one(kindsOf(c).kinds); n.set(k, (n.get(k) ?? 0) + 1); }
      const [most, times] = [...n].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
      kind = (times * 2 > cards.length && most) || kind || one(kindsOf({ name: text, category, set_name: "", year: null }).kinds);
    }
    seen.set(key, kind);
    return kind;
  };
}

/** Of one case: how many cards of each kind it showed, and how many of those are still to be had. [slabs, others] each. */
interface CaseKinds { shown: Record<string, [number, number]>; there: Record<string, [number, number]>; /** The first card was put in. */ first: string }
const caseKinds = (showVendorId: number): CaseKinds =>
  keptWork(`kinds ${showVendorId}`, [`case ${showVendorId}`, `print ${showVendorId}`], () => {
    const out: CaseKinds = { shown: {}, there: {}, first: "" };
    // From the lists that are kept anyway: one card more is a few rows, and not the whole case again.
    const print = cardsIn(showVendorId);
    const rows = howIn(showVendorId).flatMap((l) => (l.location === "off_site" || l.intent === "pc" ? [] : [{ ...(print.get(l.card_id) as KindFields), status: l.status, at: l.at }]));
    const first = rows.reduce((x, r) => Math.min(x, r.at), Infinity);
    if (first && first < Infinity) out.first = new Date(first).toISOString();
    for (const r of rows) {
      const kind = one(kindsOf(r).kinds), i = r.grader.trim() || r.grade.trim() ? 0 : 1;
      if (!kind) continue;
      (out.shown[kind] ??= [0, 0])[i]++;
      if (r.status === "available" || r.status === "reserved") (out.there[kind] ??= [0, 0])[i]++;
    }
    return out;
  });
const ofForm = (n: [number, number] | undefined, form: GapForm) => (!n ? 0 : form === "slab" ? n[0] : form === "raw" ? n[1] : n[0] + n[1]);

// ---------------------------------------------------------------- counting

/** Who is after a kind of card, and whether everything of it they asked for is a slab, or is not. */
class Crowd<P> {
  private by = new Map<string, Map<P, Set<GapForm>>>();
  add(kind: string, who: P, form: GapForm): void {
    if (!kind) return;
    const people = this.by.get(kind) ?? new Map<P, Set<GapForm>>();
    this.by.set(kind, people);
    people.set(who, (people.get(who) ?? new Set()).add(form));
  }
  kinds(): string[] { return [...this.by.keys()]; }
  size(kind: string): number { return this.by.get(kind)?.size ?? 0; }
  form(kind: string): GapForm {
    const people = [...(this.by.get(kind)?.values() ?? [])];
    const only = (f: GapForm) => people.filter((s) => s.size === 1 && s.has(f)).length;
    return (["slab", "raw"] as const).find((f) => only(f) >= FEWEST_PEOPLE && only(f) * 3 >= people.length * 2) ?? "";
  }
}

function wanted(show: Show, here: readonly Listed[], kindOf: ReturnType<typeof kindReader>): { crowd: Crowd<number>; heard: boolean } {
  const crowd = new Crowd<number>(), said = new Set<number>();
  const coming = counted(show.organizer_id, comingTo(show.id));
  if (coming.size < FEWEST_PEOPLE) return { crowd, heard: false };
  const find = caseMatcher(here);
  for (const w of activeWantsFor(show.organizer_id, show.id)) {
    if (!coming.has(w.user_id)) continue;
    said.add(w.user_id);
    if (!find(w).length) crowd.add(kindOf(w.query), w.user_id, w.form === "graded" || w.min_grade !== null ? "slab" : w.form === "raw" ? "raw" : "");
  }
  const chases = getDb().prepare("SELECT * FROM set_chases WHERE status = 'on' AND +user_id IN (SELECT value FROM json_each(?)) ORDER BY id").all(JSON.stringify([...coming])) as SetChase[];
  const bySlot = new Map<string, Listed[]>();
  for (const c of here) if (c.set_key) { const k = `${c.set_key}#${c.slot}`; bySlot.set(k, [...(bySlot.get(k) ?? []), c]); }
  for (const s of builtSetsOf(chases)) {
    if (!s.missing.length) continue;
    said.add(s.user_id);
    const some = s.missing.some((slot) => bySlot.get(`${s.key}#${slot}`)?.some((c) => c.owner_id !== s.user_id && fitsPrinting(c.variant, s.printing) && (c.total === null || s.total === null || c.total === s.total)));
    if (!some) crowd.add(one(kindsOf({ name: "", category: s.category, set_name: s.name, year: null }).kinds), s.user_id, "");
  }
  return { crowd, heard: said.size >= FEWEST_PEOPLE };
}

function searched(show: Show, readerId: number, at: Clock, kindOf: ReturnType<typeof kindReader>, answered: (key: string) => boolean = () => false): Crowd<string> {
  const crowd = new Crowd<string>();
  for (const q of unansweredAt(show, readerId, at)) {
    if (answered(q.key)) continue;
    const kind = kindOf(q.label, q.category), form = thingOfLine("", q.label).slab ? "slab" : "";
    for (const a of q.askers) crowd.add(kind, a, form);
  }
  return crowd;
}

const dayBefore = (day: string, n: number) => new Date(Date.parse(day) - n * DAY_MS).toISOString().slice(0, 10);

/** The latest show by the same organizer that is over, as long as its searches are kept. */
function showBefore(show: Show, at: Clock): Show | null {
  const day = showToday(show.timezone, at);
  const s = getDb().prepare("SELECT * FROM shows WHERE organizer_id = ? AND id <> ? AND removed_at = '' AND ends_on < ? AND ends_on >= ? ORDER BY ends_on DESC, id DESC LIMIT 1")
    .get(show.organizer_id, show.id, show.starts_on < day ? show.starts_on : day, dayBefore(day, ASKS_KEPT_DAYS)) as Show | undefined;
  return s ?? null;
}

/** Cases other vendors had at shows that have begun, by what was in them for everybody to see. */
function casesElsewhere(show: Show, at: Clock): { id: number; user: number; near: boolean; kinds: CaseKinds }[] {
  const today = showToday(show.timezone, at);
  const rows = getDb().prepare(
    `SELECT sv.id AS id, sv.user_id AS user_id, s.region AS region, s.ends_on AS ends_on, s.timezone AS timezone
     FROM (SELECT * FROM shows WHERE id <> ? AND removed_at = '' AND starts_on <= ? AND ends_on >= ? ORDER BY starts_on DESC, id DESC LIMIT ${MOST_SHOWS}) s
     JOIN show_vendors sv ON sv.show_id = s.id
     WHERE sv.removed_at = '' AND sv.user_id <> ? AND NOT EXISTS (SELECT 1 FROM show_vendors h WHERE h.show_id = ? AND h.user_id = sv.user_id)
     ORDER BY s.starts_on DESC, sv.id`,
  ).all(show.id, today, dayBefore(today, SEEN_DAYS), show.organizer_id, show.id) as { id: number; user_id: number; region: string; ends_on: string; timezone: string }[];
  const region = show.region.trim().toLowerCase();
  return rows.map((r) => ({ id: r.id, user: r.user_id, near: region !== "" && r.region.trim().toLowerCase() === region, kinds: caseKinds(r.id), over: r }))
    // Filled after the show: nobody saw it there.
    .filter(({ kinds, over }) => !kinds.first || showToday(over.timezone, kinds.first) <= over.ends_on);
}

function count(show: Show, at: Clock): Counted {
  const past = showPhase(show, at) === "past", reader = show.organizer_id, kindOf = kindReader();
  const here = listedById(show.id).filter((l) => l.location !== "off_site" && l.intent !== "pc" && (past || l.status === "available" || l.status === "reserved"));
  const lists = wanted(show, here, kindOf), asked = searched(show, reader, at, kindOf);
  const prior = past ? null : showBefore(show, at);
  const match = caseMatcher(here), listed = (query: string) => match({ user_id: 0, query, form: "any", min_grade: null, asked: true }).length > 0;
  const before = prior ? searched(prior, reader, at, kindOf, listed) : new Crowd<string>();
  const kinds = [...new Set([...lists.crowd.kinds(), ...asked.kinds(), ...before.kinds()])];
  const big = kinds.map((kind) => {
    const n = [lists.crowd.size(kind), asked.size(kind), before.size(kind)].map((x) => (x >= FEWEST_PEOPLE ? x : 0));
    const lead = n[0] && n[0] >= n[1] ? lists.crowd : n[1] ? asked : before;
    return { kind, n, form: lead.form(kind), most: Math.max(n[0], n[1]) || n[2] / 2 };
  }).filter((g) => g.n.some(Boolean));
  const cases = openCases(show.id).map((c) => caseKinds(c.id));
  const gaps = big.filter((g) => g.kind !== "pokemon" || !big.some((x) => x.kind.startsWith("pokemon:")))
    .map((g) => ({ ...g, tables: cases.filter((c) => ofForm((past ? c.shown : c.there)[g.kind], g.form) > 0).length }))
    // People first. Of two gaps as wide, the one that fewer tables could fill by bringing more.
    .sort((a, b) => step(b.most) - step(a.most) || a.tables - b.tables || b.most - a.most || a.kind.localeCompare(b.kind)).slice(0, MOST_GAPS);
  const others = gaps.length && !past ? casesElsewhere(show, at) : [];
  return {
    heard: lists.heard || gaps.length > 0 || enoughAsked(show),
    before: prior?.id ?? 0,
    gaps: gaps.map(({ kind, form, tables, n }) => {
      const best = new Map<number, { id: number; n: number; near: boolean }>();
      for (const c of others) {
        const cards = ofForm(c.kinds.shown[kind], form), had = best.get(c.user);
        if (cards >= FEWEST_CARDS && (!had || Number(c.near) > Number(had.near) || (c.near === had.near && cards > had.n))) best.set(c.user, { id: c.id, n: cards, near: c.near });
      }
      return {
        kind, form, tables, coming: step(n[0]), asked: step(n[1]), before: step(n[2]),
        vendors: [...best.values()].sort((a, b) => Number(b.near) - Number(a.near) || b.n - a.n || a.id - b.id).slice(0, MOST_VENDORS).map((v): [number, number] => [v.id, v.n]),
      };
    }),
  };
}
const enoughAsked = (show: Show) =>
  (getDb().prepare("SELECT COUNT(*) AS n FROM (SELECT DISTINCT asker FROM show_asks WHERE show_id = ? LIMIT ?)").get(show.id, FEWEST_PEOPLE) as { n: number }).n >= FEWEST_PEOPLE;

/** What was counted last, or a new count when that is old. For the data layer: `show` must have been checked. */
export function gapsAt(show: Show, at: Clock = new Date()): { counted: Counted; madeAt: string } {
  const now = (at instanceof Date ? at : new Date(at)), past = showPhase(show, at) === "past", db = getDb();
  const had = db.prepare("SELECT made_at, final, gaps FROM hall_gaps WHERE show_id = ?").get(show.id) as { made_at: string; final: number; gaps: string } | undefined;
  if (had && (past ? had.final : now.getTime() - Date.parse(had.made_at) < REFRESH_HOURS * 3600_000)) return { counted: JSON.parse(had.gaps) as Counted, madeAt: had.made_at };
  // Its searches are deleted, and want lists have moved on: too late to count.
  if (past && show.ends_on < dayBefore(showToday(show.timezone, at), ASKS_KEPT_DAYS)) return had ? { counted: JSON.parse(had.gaps) as Counted, madeAt: had.made_at } : { counted: NOTHING, madeAt: "" };
  const fresh = count(show, at), madeAt = now.toISOString();
  db.prepare("INSERT INTO hall_gaps (show_id, made_at, final, gaps) VALUES (?, ?, ?, ?) ON CONFLICT (show_id) DO UPDATE SET made_at = excluded.made_at, final = excluded.final, gaps = excluded.gaps")
    .run(show.id, madeAt, past ? 1 : 0, JSON.stringify(fresh));
  return { counted: fresh, madeAt };
}

/** The show, for its organizer and nobody else. */
export function ownShow(userId: number, showId: number): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can see what the hall is missing");
  return show;
}

export interface HallGaps { heard: boolean; hall: Hall; before: string; gaps: GapCount[]; madeAt: string }
/** For the page. ./invites says who could be asked. */
export function hallGaps(userId: number, showId: number, at: Clock = new Date()): HallGaps {
  const show = ownShow(userId, showId), { counted: c, madeAt } = gapsAt(show, at);
  return { heard: c.heard, hall: hallOf(show), before: c.before ? getShow(c.before)?.name ?? "" : "", gaps: c.gaps.map(({ kind, form, coming, asked, before, tables }) => ({ kind, form, coming, asked, before, tables })), madeAt };
}

/** After a show, while its searches are there: count what people did not find, though its organizer has not looked. One show at a time. */
export function sweepHallGaps(at: Clock = new Date()): void {
  const today = showToday("UTC", at);
  const show = getDb().prepare(
    `SELECT s.* FROM shows s LEFT JOIN hall_gaps g ON g.show_id = s.id
     WHERE s.ends_on < ? AND s.ends_on >= ? AND s.removed_at = '' AND COALESCE(g.final, 0) = 0 ORDER BY s.ends_on LIMIT 1`,
  ).get(dayBefore(today, 1), dayBefore(today, ASKS_KEPT_DAYS - 2)) as Show | undefined;
  if (show) gapsAt(show, at);
}
