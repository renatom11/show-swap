// "Next to one in a slab": somebody holds a raw card and wants to see it beside one that a grading company has had in its hands. The hall is
// full of those, so this names up to three tables, the best match first. Matching is src/lib/beside/match.ts, what to look at is checks.ts.
//
// WHAT IT GIVES AWAY: a table, its booth and which card to ask for. Never a grade, a number, a value or how many there are, one card at a time,
// and only while the doors are open. NOTHING IS WRITTEN: no vendor, helper or organizer learns who compared what, or what they saw.
//
// WHICH SLABS: lying open on the table, not on hold, not personal, with a plain grade ("altered" is nothing to compare with), and not under a
// note for "Guess the grade". Not at a table whose vendor is away, or who said "no looks" (./eyes: for one card or for the case).
import { kept } from "@/lib/db";
import { goodFor, matchOf, setKeyOf, type Match, type Tier } from "@/lib/beside/match";
import { labels, wayBack } from "@/lib/best/round";
import { printingOf } from "@/lib/best/printing";
import type { Clock } from "@/lib/format";
import { fairGrade } from "@/lib/guess/scale";
import { norm } from "@/lib/pricing/cardtext";
import { stepsFrom } from "@/lib/route/steps";
import { setLabel } from "@/lib/sets/identify";
import type { Card, Show } from "@/lib/types";
import { breaksAt } from "./away";
import { searchShowIds } from "./case";
import { readCovers } from "./covers";
import { canCover } from "./guess";
import { doorsNow } from "./hours";
import { getShowMap } from "./maps";
import { cardsIn, openCases, sameNocase, type Listed, type OpenCase } from "./sheets";
import { closedTo } from "./standing";
import { standsAt } from "./walk";

/** One to go to and two more, so that nobody has to wait at a busy table. */
export const MAX_BESIDE = 3;
export interface BesideTable { vendor: string; booth: string; /** The card to ask for, and whose slab it is in. */ name: string; company: string; tier: Tier; good: string; way: string; paces: number | null }
export interface Beside { tables: BesideTable[]; /** Tables that have the very same card, and those that have one of its set. */ same: number; set: number }
/** The raw card. `whole`: only its set is known. */
export interface Subject { card: Card; whole: boolean }

const isOpen = (show: Show, at: Clock) => doorsNow(show, at)?.state === "open";
function* slabsIn(c: OpenCase, like: (l: Listed) => boolean): Generator<Listed> {
  const covered = c.covers ? new Set(readCovers(c.covers).filter((x) => x.on).map((x) => x.show_card_id)) : null;
  for (const l of c.cards) if (l.grader && like(l) && canCover(l) && !covered?.has(l.id)) yield l;
}
/** Whether there is anything here to compare with. For the list of ways into a show: reads nothing that its page has not read. */
export const hasSlabs = (show: Show, open: boolean): boolean => open && openCases(show.id).some((c) => !slabsIn(c, () => true).next().done);

interface Found { l: Listed; c: OpenCase; m: Match }
/** The best slab of every table that has one. */
function found(show: Show, { card, whole }: Subject, viewer: number | null, at: Clock): Found[] {
  if (!isOpen(show, at) || !printingOf(card)) return [];
  const set = setKeyOf(card), like = (l: Listed) => (set ? l.set_key === set : !l.set_key && sameNocase(l.name, card.name));
  const out = openCases(show.id).flatMap((c): Found[] => {
    if (c.user_id === viewer) return [];
    let best: Found | null = null;
    for (const l of slabsIn(c, like)) {
      const m = l.card_id === card.id ? null : matchOf(card, cardsIn(c.id).get(l.card_id)!, whole);
      if (m && (!best || rank(m) < rank(best.m))) best = { l, c, m };
    }
    return best ? [best] : [];
  });
  if (!out.length) return [];
  const away = breaksAt(show, at), closed = closedTo(viewer ?? 0);
  const no = kept<{ id: number }>("SELECT f.show_vendor_id AS id FROM show_vendors sv JOIN eyes_off_cases f ON f.show_vendor_id = sv.id WHERE sv.show_id = ?", show.id).map((r) => r.id);
  const noCard = kept<{ id: number }>("SELECT o.show_card_id AS id FROM eyes_off_cards o JOIN show_cards sc ON sc.id = o.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ?", show.id).map((r) => r.id);
  return out.filter(({ l, c }) => !away.has(c.id) && !closed.has(c.user_id) && !no.includes(c.id) && !noCard.includes(l.id));
}
/** For the page of somebody's own card: is there a table to go to, and with what? Less to read than besideAt. */
export function besideKind(show: Show, card: Card, viewer: number, at: Clock = new Date()): "same" | "set" | null {
  const all = found(show, { card, whole: false }, viewer, at);
  return all.some((f) => f.m.tier === 1) ? "same" : all.length ? "set" : null;
}
const rank = (m: Match) => m.tier * 2 + (m.unsure ? 1 : 0);
/** Another order for each person, always the same for one: the vendors with the best slabs share the visitors between them. */
const lot = (id: number, seed: number) => Math.imul(Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(seed + 1, 0xc2b2ae35), 0x27d4eb2f) >>> 0;

/** `seed`: any number that stays the same for a visitor who has no account. */
export function besideAt(show: Show, subject: Subject, viewer: number | null, seed = 0, at: Clock = new Date()): Beside {
  const all = found(show, subject, viewer, at);
  if (!all.length) return { tables: [], same: 0, set: 0 };
  const map = getShowMap(show.id), here = viewer !== null && map ? standsAt(viewer, show, map, at) : null;
  // Where they stand is known from their walk only. Somebody at the entrance is not told "the nearest": all of them come in there.
  const far = map && here ? stepsFrom(map, [here]) : null;
  const best = all.map((f) => ({ ...f, far: (map && far?.(labels(map, f.l.table || f.c.booth))) ?? Infinity }))
    .sort((a, b) => rank(a.m) - rank(b.m) || (a.far === b.far ? 0 : a.far - b.far) || lot(a.c.id, viewer ?? seed) - lot(b.c.id, viewer ?? seed)).slice(0, MAX_BESIDE);
  return {
    same: all.filter((f) => f.m.tier === 1).length, set: all.filter((f) => f.m.tier !== 1).length,
    tables: best.map(({ l, c, m }) => {
      const booth = l.table || c.booth, way = wayBack(map, here, booth);
      return {
        vendor: c.name, booth, name: l.name, company: fairGrade(l)!.company, tier: m.tier, good: goodFor(m),
        way: way === "here" ? "That is the table you were at last." : way?.say ?? "", paces: way && way !== "here" ? way.paces : null,
      };
    }),
  };
}

// ---------------------------------------------------------------- saying which card it is

export interface Pick { /** Any listing with this printing: it stands for the card and is never named. */ of: number; name: string; line: string }
export const MAX_PICKS = 8;
const lineOf = (c: Card) => [c.set_name, c.card_number && (/^[#A-Z]/i.test(c.card_number) ? c.card_number : `#${c.card_number}`), c.variant].filter(Boolean).join(" · ");
const cardOf = (l: Listed) => cardsIn(l.show_vendor_id).get(l.card_id)!;
/** The printings that a search in this hall finds, each once, and the sets named in it for a card that nobody lists. */
export function besidePicks(show: Show, q: string): { cards: Pick[]; sets: Pick[] } {
  const words = norm(q).split(" ").filter(Boolean), by = new Map(openCases(show.id).flatMap((c) => c.cards).map((l) => [l.id, l])), cards = new Map<string, Pick>();
  if (!words.length) return { cards: [], sets: [] };
  for (const { show_card_id } of searchShowIds(show.id, { q })) {
    const l = by.get(show_card_id), c = l && cardOf(l), key = c && printingOf(c)?.key;
    if (key && !cards.has(key)) cards.set(key, { of: l.id, name: c.name, line: lineOf(c) });
    if (cards.size === MAX_PICKS) break;
  }
  const sets = new Map<string, Pick>();
  for (const l of by.values()) {
    if (!l.set_key || sets.has(l.set_key) || !canCover(l)) continue;
    const name = l.set_key.split("~")[0].split(":").at(-1)!.split(" ");
    if (name.every((w) => words.includes(w))) { const c = cardOf(l); sets.set(l.set_key, { of: l.id, name: setLabel(l.set_key, c.set_name, c.year), line: l.set_key.startsWith("pokemon-japanese") ? "Japanese" : "" }); }
  }
  return { cards: [...cards.values()], sets: [...sets.values()].slice(0, 3) };
}
/** What `of` stands for. Null: it is in no case here any more. */
export function besideSubject(show: Show, of: number, whole: boolean): Subject | null {
  const l = openCases(show.id).flatMap((c) => c.cards).find((x) => x.id === of);
  return l ? { card: { ...cardOf(l), id: 0 }, whole } : null;
}
export const subjectWords = ({ card, whole }: Subject) => (whole ? { name: `A card from ${setLabel(setKeyOf(card), card.set_name, card.year)}`, line: "" } : { name: card.name, line: lineOf(card) });
