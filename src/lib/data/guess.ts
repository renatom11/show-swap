// "Guess the grade": a vendor covers the label of a slab with a note and stands it on the table. Whoever looks at the real card says a grade and
// hears at once what the label says. Over several tables that becomes "your eye" (src/lib/guess/eye.ts).
//
// THE ANSWER LEAVES THE SERVER ONLY WITH A GUESS. tableToGuess() is what everybody gets before: a key, a name without its grade, the company (its
// slab shows that) and nothing else: not the number of the card's page, not its picture, which often shows the label, not its value.
// src/app/guess.test.ts compares what is sent for an 8 with what is sent for a 3. The same slab is in the vendor's public case with its grade, so
// somebody can look it up. It is a game for oneself: no page of the game points there.
//
// WHICH SLABS: on the table, not on hold, not sold, not a personal collection card, with a plain number from a company whose scale we know. That is
// asked each time and never written down, so a slab that is held, sold or put away is out of the game by itself, and back when it is back.
//
// WHAT A GUESS WRITES: one row of the table's counts, without a name, and one of the person's own (nobody else ever reads it). Signed out, and in
// the demo's shared accounts, the second one is a cookie. Past the limits below the answer is given all the same and nothing is counted.
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { cardTitle, showPhase, showToday, type Clock } from "@/lib/format";
import { offWords, spreadOf, type Guess, type Tally } from "@/lib/guess/eye";
import { MAX_ACCOUNT, joinGuesses, readGuesses, writeGuesses } from "@/lib/guess/kept";
import { cardOnTable, fairGrade, gradesOf, type Company } from "@/lib/guess/scale";
import type { GuessAnswer } from "@/lib/guess/told";
import type { Show, ShowVendor } from "@/lib/types";
import { breaksAt } from "./away";
import { readCovers, writeCovers, type Cover } from "./covers";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { helpsAt } from "./helping";
import { doorsNow } from "./hours";
import { compareNocase, isThere, listedIn, openCases, type Listed } from "./sheets";
import { getShow } from "./shows";
import { assertActive, listBlocked, pauseOf, whyApart } from "./standing";
import { tx } from "./util";
import { getRegistration } from "./vendors";

/** Slabs of one table at once. More would be a second case to look after. */
export const MAX_COVERED = 3;
/** Ended ones that are remembered. */
const REMEMBERED = 20;
/** The counts go so many days after the show. */
export const GUESS_DAYS = 7;
/** Guesses without an account that are counted in an hour, at one table and in all, and people at one slab: written rows are few, and a script never tires. */
export const GUESS_CAPS = { table: 120, all: 400, slab: 2000 };

type Reg = Pick<ShowVendor, "id" | "user_id" | "covers">;
type Dated = Pick<Show, "id" | "slug" | "starts_on" | "ends_on" | "timezone">;

/** Can its label be covered? */
export const canCover = (l: Pick<Listed, "status" | "location" | "intent" | "grader" | "grade" | "lent">): boolean =>
  !l.lent && l.status === "available" && l.location === "on_floor" && l.intent !== "pc" && fairGrade(l) !== null;

interface Out { cover: Cover; card: Listed }
function coveredIn(reg: Reg): Out[] {
  const covers = readCovers(reg.covers).filter((c) => c.on);
  if (!covers.length) return [];
  const by = new Map(listedIn(reg.id, reg.user_id).map((l) => [l.id, l]));
  return covers.flatMap((cover) => { const card = by.get(cover.show_card_id); return card?.card_id === cover.card_id ? [{ cover, card }] : []; });
}
const onTable = (reg: Reg): Out[] => coveredIn(reg).filter((o) => canCover(o.card));

// ---------------------------------------------------------------- the vendor

function ownEntry(userId: number, showCardId: number): { reg: ShowVendor; show: Show; card: Listed } {
  const at = getDb().prepare("SELECT sv.id, sv.user_id, sv.show_id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ?").get(showCardId) as { id: number; user_id: number; show_id: number } | undefined;
  if (!at) throw new NotFoundError("That card is not in a case any more");
  if (at.user_id !== userId) throw new NotAllowedError("That is another vendor’s case");
  const reg = getRegistration(userId, at.show_id)!, show = getShow(at.show_id), card = listedIn(at.id, userId).find((l) => l.id === showCardId);
  if (!show || !card) throw new NotFoundError("That card is not in a case any more");
  return { reg, show, card };
}
/** One tap. Again: nothing changes. Returns the show's address. */
export function coverSlab(userId: number, showCardId: number, at: Clock = new Date()): string {
  assertActive(userId);
  const { reg, show, card } = ownEntry(userId, showCardId);
  if (reg.removed_at) throw new NotAllowedError("Your case at this show was taken down");
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  if (!canCover(card)) throw new ValidationError(fairGrade(card) ? "Only a slab that lies on your table and is not on hold or your own collection can be guessed" : "Nobody could guess this one fairly. It takes a slab with a plain number on its label");
  const all = readCovers(reg.covers).filter((c) => c.show_card_id !== card.id || c.card_id === card.card_id), had = all.find((c) => c.show_card_id === card.id);
  if (had?.on) return show.slug;
  // Sold or taken home since: over by itself.
  const out = new Set(coveredIn(reg).filter((o) => isThere(o.card) && o.card.location !== "off_site").map((o) => o.cover.key));
  if (out.size >= MAX_COVERED) throw new ValidationError(`${MAX_COVERED} covered slabs are enough for one table. End one first`);
  const next = [...all.filter((c) => c !== had).map((c) => ({ ...c, on: out.has(c.key) })), { show_card_id: card.id, card_id: card.card_id, key: had?.key ?? newKey(), on: true }];
  writeCovers(reg.id, next.slice(-REMEMBERED));
  return show.slug;
}
const newKey = () => (BigInt(`0x${randomBytes(6).toString("hex")}`)).toString(36).padStart(8, "0").slice(-8);
export function uncoverSlab(userId: number, showCardId: number): string {
  const { reg, show } = ownEntry(userId, showCardId), all = readCovers(reg.covers);
  if (all.some((c) => c.show_card_id === showCardId && c.on)) writeCovers(reg.id, all.map((c) => (c.show_card_id === showCardId ? { ...c, on: false } : c)));
  return show.slug;
}
/** For the rows of My case. */
export const coveredCards = (reg: Reg): Set<number> => new Set(coveredIn(reg).filter((o) => isThere(o.card)).map((o) => o.card.id));

export interface CoveredSlab { show_card_id: number; title: string; /** "" while people can guess it. */ not: string; words: string }
/** Most slabs in a case are 10s, and those can only be guessed too low: they come last in the list to pick from. */
const ten = (l: Listed) => Number(fairGrade(l)?.grade === 10);
/** The vendor's own page about it. `can`: what else could be covered. */
export function guessDesk(userId: number, show: Dated): { reg: ShowVendor; covered: CoveredSlab[]; can: { show_card_id: number; title: string }[] } | null {
  const reg = getRegistration(userId, show.id);
  if (!reg) return null;
  const out = coveredIn(reg).filter((o) => isThere(o.card) && o.card.location !== "off_site"), said = out.length ? talliesOf(reg.id) : {}, keys = new Set(out.map((o) => o.card.id));
  return {
    reg,
    covered: out.map(({ cover, card }) => {
      const fair = fairGrade(card), seen = said[cover.key] ?? {}, people = Object.values(seen).reduce((a, b) => a + b, 0);
      const spread = fair && spreadOf(seen, gradesOf(fair.company), fair.grade, null);
      const not = card.status === "reserved" ? "It is on hold, so nobody is asked about it for now." : card.location !== "on_floor" ? "It is behind the case, so nobody is asked about it for now." : canCover(card) ? "" : "It has no plain grade any more, so nobody is asked about it.";
      return { show_card_id: card.id, title: cardTitle(card), not, words: spread ? spread.words.replace(" others guessed this one", " people guessed") : people ? "The first guesses are in. From three on you see how they went." : "Nobody has guessed yet." };
    }),
    can: showPhase(show) === "past" ? [] : listedIn(reg.id, userId).filter((l) => !keys.has(l.id) && canCover(l)).sort((a, b) => ten(a) - ten(b) || compareNocase(a.name, b.name) || a.id - b.id).map((l) => ({ show_card_id: l.id, title: cardTitle(l) })),
  };
}

// ---------------------------------------------------------------- finding one

/** How many slabs lie there to be guessed, for the page of the case. Only while the doors are open, like the photo of the case. */
export const slabsToGuess = (show: Dated, reg: Reg, at: Clock = new Date()): number => {
  const n = reg.covers && showPhase(show, at) === "live" ? onTable(reg).length : 0;
  return n && doorsNow(show, at)?.state === "open" ? n : 0;
};
/** The table they stand at next on their walk. Reads what they guessed only where there is something to guess. */
export function guessAtStop(show: Dated, showVendorId: number, userId: number, at: Clock = new Date()): boolean {
  const stop = guessTables(show, at).find((t) => t.id === showVendorId);
  if (!stop) return false;
  const done = new Set(eyeOf(userId).map((g) => g.key));
  return stop.keys.some((k) => !done.has(k));
}
export interface GuessStop { id: number; owner: number; vendor: string; booth: string; keys: string[] }
/** Tables with a covered slab and somebody behind them. `open`: whether the doors are, where that is known already. */
export function guessTables(show: Dated, at: Clock = new Date(), open?: boolean, viewer: number | null = null): GuessStop[] {
  if (showPhase(show, at) !== "live") return [];
  const all = openCases(show.id).filter((c) => c.covers).flatMap((c): GuessStop[] => { const out = onTable(c); return out.length ? [{ id: c.id, owner: c.user_id, vendor: c.name, booth: c.booth, keys: out.map((o) => o.cover.key) }] : []; });
  if (!all.length || !(open ?? doorsNow(show, at)?.state === "open")) return [];
  const away = breaksAt(show, at), blocked = new Set(viewer === null ? [] : listBlocked(viewer).map((b) => b.id));
  return all.filter((t) => !away.has(t.id) && !blocked.has(t.owner)).sort((a, b) => a.booth.localeCompare(b.booth, "en", { numeric: true }) || a.id - b.id);
}

// ---------------------------------------------------------------- guessing

export interface ToGuess { key: string; name: string; line: string; company: Company }
export interface GuessTable { id: number; vendor: string; booth: string; /** They stand behind it themselves. */ own: boolean; slabs: ToGuess[] }
/** What anybody gets to see before a guess. Null: no such table here, or it was taken down. */
export function tableToGuess(show: Dated, showVendorId: number, userId: number | null, at: Clock = new Date()): GuessTable | null {
  const reg = openCases(show.id).find((c) => c.id === showVendorId);
  if (!reg) return null;
  return {
    id: reg.id, vendor: reg.name, booth: reg.booth, own: reg.user_id === userId,
    slabs: showPhase(show, at) !== "live" ? [] : onTable(reg).map(({ cover, card }) => ({ key: cover.key, ...cardOnTable({ ...card, year: yearOf(card.card_id) }), company: fairGrade(card)!.company })),
  };
}
const yearOf = (cardId: number) => (getDb().prepare("SELECT year FROM cards WHERE id = ?").get(cardId) as { year: number | null } | undefined)?.year ?? null;

const talliesOf = (regId: number): Record<string, Tally> => {
  const row = getDb().prepare("SELECT said FROM guess_tables WHERE show_vendor_id = ?").get(regId) as { said: string } | undefined;
  try { return row ? (JSON.parse(row.said) as Record<string, Tally>) : {}; } catch { return {}; }
};

export function answerTo(g: Guess): GuessAnswer {
  return { key: g.key, label: `${g.company} ${g.grade}`, said: g.guess, off: offWords(g.guess, g.grade), others: spreadOf(talliesOf(g.table)[g.key] ?? {}, gradesOf(g.company), g.grade, g.counted ? g.guess : null) };
}

/** Taps whose answer got lost on the way come again. Seen here, they are not counted a second time. */
const taps = new Set<string>();
let counted = { from: 0, all: 0, by: new Map<number, number>() };
function roomFor(guest: boolean, table: number): boolean {
  if (!guest) return true;
  const now = Date.now();
  if (now - counted.from > 3600_000 || now < counted.from) counted = { from: now, all: 0, by: new Map() };
  const here = counted.by.get(table) ?? 0;
  if (counted.all >= GUESS_CAPS.all || here >= GUESS_CAPS.table) return false;
  counted.all++;
  counted.by.set(table, here + 1);
  return true;
}

export interface GuessInput { table: number; key: string; guess: number; /** Made up by the phone for each guess. */ tap: string }
/**
 * One guess, and it is final: sent again it is the first one that is answered. `mine`: what they have guessed so far. `guest`: signed out, or an
 * account that many people share. Whoever calls this keeps what comes back with their other guesses.
 */
export function giveGuess(who: { id: number | null; guest: boolean }, show: Show, sent: GuessInput, mine: readonly Guess[], at: Clock = new Date()): Guess {
  const had = mine.find((g) => g.key === sent.key);
  if (had) return had;
  const reg = openCases(show.id).find((c) => c.id === sent.table), cover = reg && readCovers(reg.covers).find((c) => c.key === sent.key);
  const card = reg && cover && reg.cards.find((l) => l.id === cover.show_card_id && l.card_id === cover.card_id), fair = card && fairGrade(card);
  if (!reg || !cover || !card || !fair) throw new NotFoundError("That slab is not there to guess any more. Ask at the table what its label says");
  if (reg.user_id === who.id) throw new ValidationError("This is your own slab");
  if (showPhase(show, at) === "upcoming") throw new ValidationError("Guessing starts when the show opens");
  if (!gradesOf(fair.company).includes(sent.guess)) throw new ValidationError("Pick one of the grades");
  // A late one gets its answer and no more: who guessed after the note was off, or knows the slab from behind the table, says nothing about it.
  const tap = `${cover.key} ${sent.tap}`, again = taps.has(tap);
  const counts = cover.on && canCover(card) && showPhase(show, at) === "live"
    && (who.id === null || (!pauseOf(who.id) && !whyApart(who.id, reg.user_id) && !helpsAt(who.id, show, at).includes(reg.id))) && (again || roomFor(who.guest, reg.id));
  if (counts && !again) {
    taps.add(tap);
    if (taps.size > 1000) taps.delete(taps.values().next().value!);
    count(reg.id, cover.key, sent.guess);
  }
  return { key: cover.key, guess: sent.guess, grade: fair.grade, company: fair.company, table: reg.id, counted: counts };
}
function count(regId: number, key: string, guess: number): void {
  tx(() => {
    const all = talliesOf(regId), here = all[key] ?? {};
    if (Object.values(here).reduce((a, b) => a + b, 0) >= GUESS_CAPS.slab) return;
    getDb().prepare("INSERT INTO guess_tables (show_vendor_id, said) VALUES (?, ?) ON CONFLICT (show_vendor_id) DO UPDATE SET said = excluded.said")
      .run(regId, JSON.stringify({ ...all, [key]: { ...here, [guess]: (here[guess] ?? 0) + 1 } }));
  });
}

// ---------------------------------------------------------------- your eye

/** Theirs alone: no function gives it to anybody else. */
export const eyeOf = (userId: number): Guess[] => readGuesses((getDb().prepare("SELECT guesses FROM grade_eyes WHERE user_id = ?").get(userId) as { guesses: string } | undefined)?.guesses, MAX_ACCOUNT);
/** Adds to what the account has. A slab it has guessed stays as it was. */
export function keepGuesses(userId: number, guesses: readonly Guess[]): Guess[] {
  return tx(() => {
    const had = eyeOf(userId), all = joinGuesses(had, guesses);
    if (all.length > had.length) getDb().prepare("INSERT INTO grade_eyes (user_id, guesses) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET guesses = excluded.guesses").run(userId, writeGuesses(all, MAX_ACCOUNT));
    return all;
  });
}

export function sweepGuesses(at: Clock = new Date()): void {
  const rows = getDb().prepare("SELECT g.show_vendor_id AS id, s.ends_on, s.timezone FROM guess_tables g JOIN show_vendors sv ON sv.id = g.show_vendor_id JOIN shows s ON s.id = sv.show_id").all() as { id: number; ends_on: string; timezone: string }[];
  const then = new Date(new Date(at).getTime() - GUESS_DAYS * 86_400_000);
  for (const r of rows) if (r.ends_on < showToday(r.timezone, then)) getDb().prepare("DELETE FROM guess_tables WHERE show_vendor_id = ?").run(r.id);
}
