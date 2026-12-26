// "Your table in three minutes": a booth number and ten cards, for somebody behind a table with people waiting. The phone keeps every line
// it was given and sends it until it is here (src/app/my-shows/[slug]/quick), so everything in this file can happen twice: a line has a key
// made on the phone, and a key is one card.
import { sameAnswer } from "@/lib/same-day";
import { partGrows } from "./part";
import { SameDayError, askFirst, saying } from "./same-day";
import type { SameAnswer, SameAsk } from "@/lib/same-day";
import { plainText } from "@/lib/plain-text";
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";
import { sameBooth } from "@/lib/paper-list";
import { isSport } from "@/lib/boxes/sets";
import { clausesOf } from "@/lib/sell/clauses";
import { kindsIn, limitsOf, nameIn, type Limits, type Not } from "@/lib/sell/limits";
import { KINDS, MAX_LINE, MAX_NAME, MAX_NAMES, buyingWords, cleanBuying, isBuying, thingOfLine, type Buying } from "@/lib/sell/kinds";
import { speciesIn } from "@/lib/kids/species";
import { printOnly } from "@/lib/tables/better";
import { isGame, readSaid } from "@/lib/tables/year";
import { readWhole } from "@/lib/tables/card";
import { isNonSport } from "@/lib/tables/nonsport";
import { NO_CARDS } from "@/lib/tables/none";
import { LINE_MAX, MAKERS, isBought, lineAbout, lineHasPrice, readLine, type CardLine } from "@/lib/tables/line";
import type { Card, Show, ShowVendor } from "@/lib/types";
import { getUser } from "./accounts";
import { parseAsk } from "./ask-text";
import { guessOf, lookedForToday } from "./asks";
import { addCardsToCase, removeManyFromCase, setLocation } from "./case";
import { whereWas } from "./case-out";
import { myBuying, saveBuying } from "./buying";
import { createCard, deleteCard, updateCard, type CardInput } from "./cards";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { getShowMap } from "./maps";
import { MARKED_GONE, isHandedOver } from "./handed";
import { noticesFor } from "./missing";
import { assertLine } from "./own-line";
import { isThere, listedIn, openCases, type Listed } from "./sheets";
import { lentLocked } from "./lent-settle";
import { fits, look } from "@/lib/same-card";
import { SETTLED_DAYS } from "./small-groups";
import { assertActive } from "./standing";
import { whoIsMeant } from "./surname";
import { fold, foldedInto, hangsOn, hasFolded, unfold } from "./twice";
import { getShow } from "./shows";
import { normalizeText, tx } from "./util";
import { alertWants } from "./want-match";
import { countCase, getRegistration, registerForShow, tellGrading, updateRegistration } from "./vendors";

/** What somebody types behind a table: so many cards that are still there. The rest goes in the long list, which is the import with a field to type in. */
export const MAX_QUICK = 40;
/** In one request: a phone that was without signal for an hour has no more than this. */
const MAX_SENT_LINES = 80;
/** Bought over the table at one show, one tap each. */
export const MAX_BOUGHT = 400;

// ---------------------------------------------------------------- whose booth it is

type Holder = { show_vendor_id: number; name: string; booth: string };
/** The other vendor at this show who is at one of the booths this text names, if there is one. A case that was taken down holds no booth. */
export const boothHolder = (showId: number, booth: string, exceptUserId = 0): Holder | null => boothHolders(showId, booth, exceptUserId)[0] ?? null;
/** All of them. */
export function boothHolders(showId: number, booth: string, exceptUserId = 0): Holder[] {
  if (isNoBooth(booth)) return [];
  const map = getShowMap(showId), labels = map ? boothIndex(map.booths.map((b) => b.label)) : null;
  const at = new Set(labels ? matchBooths(booth, labels) : []), out: Holder[] = [];
  for (const c of openCases(showId)) {
    if (c.user_id === exceptUserId || isNoBooth(c.booth)) continue;
    if (sameBooth(booth, c.booth) || (labels && matchBooths(c.booth, labels).some((l) => at.has(l)))) out.push({ show_vendor_id: c.id, name: c.name, booth: c.booth });
  }
  return out;
}
export class BoothTakenError extends ValidationError {
  constructor(readonly holder: { show_vendor_id: number; name: string; booth: string }) {
    super(`Booth ${holder.booth} is taken by ${holder.name} on ShowSwap. Check the number, or leave it empty for now. If somebody took your booth, report their table on its page.`);
  }
}
/**
 * An account that is not SETTLED_DAYS old cannot say that it is at a booth another vendor has: whoever made it a minute ago may be
 * anybody. Vendors who have been here longer can share a table, as before. `strict`: nobody can, for the way in by a code on the table.
 */
export function assertBoothFree(userId: number, showId: number, booth: string, strict = false): void {
  if (!strict) {
    const user = getUser(userId);
    if (!user || user.created_at <= new Date(Date.now() - SETTLED_DAYS * 24 * 3600_000).toISOString()) return;
  }
  const holder = boothHolder(showId, booth, userId);
  if (holder) throw new BoothTakenError(holder);
}

/** The first step: a table at this show. Somebody who has one keeps it as it is, whatever they typed. */
export function openQuickTable(userId: number, showId: number, booth: string, at: Clock = new Date()): ShowVendor {
  assertActive(userId);
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  const had = getRegistration(userId, showId);
  if (had) return had;
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  const label = booth.trim().slice(0, 20);
  assertBoothFree(userId, showId, label, true);
  return registerForShow(userId, showId, label);
}
/** "There is more at my table than I list here", or 2: "We have no cards here". */
export function setPartial(userId: number, showVendorId: number, partial: boolean | 2): void {
  assertActive(userId);
  // Checks whose it is.
  const reg = updateRegistration(userId, showVendorId, {});
  if (partial === NO_CARDS && reg.partial !== NO_CARDS) assertLine(userId, reg.show_id, reg.blurb, true);
  if (partial === NO_CARDS && countCase(showVendorId, userId).there) throw new ValidationError("There are cards in your case here. Take them out first, then say that you have none");
  getDb().prepare("UPDATE show_vendors SET partial = ? WHERE id = ? AND partial <> ?").run(Number(partial), showVendorId, Number(partial));
  if (partial === NO_CARDS) tellGrading(showVendorId);
}

// ---------------------------------------------------------------- the cards

/** One line on the phone, as it is now. */
export interface QuickLine {
  /** Made by the phone, one per line. */
  key: string;
  text: string;
  /** Tapped below the line, and stronger than what the line says. */
  grader?: string; grade?: string; condition?: string;
  /** From a scan. */
  cert?: string;
  /** Taken out of this case. The card stays in My cards, and in every other case. */
  gone?: boolean;
  /** "Put it back": where it was and as it was. Without `text` there is nothing new to read. */
  back?: boolean;
  /** Bought (isBought): the listing that says which card it is (./offered), so that set, number and printing need no typing. */
  of?: number;
  /** The words are the ones the server has taken already, so the card they became stays as it is, whatever anybody has made of it since. */
  same?: boolean;
  /** Not sent: the card as it is in My case, so that a line reads the same on every page. */
  read?: LineRead;
  /** Bought: where it lies. Only once that was tapped, so that a line that is sent again does not move a card. */
  behind?: boolean;
  /** Tapped below the line: one of the answers to "What kind?". */
  kind?: string;
  /** The answer to `asks`. */
  where?: SameAnswer;
  /** Bought, and tapped: it is one more of the copies that are in the case. */
  one?: boolean;
}
export interface LineRead { name: string; about: string }
export interface QuickResult {
  /** By key. `error`: this line cannot be a card as it is, and why. Everything else has arrived. */
  lines: Record<string, { error?: string; /** With an error: not put in, because this is asked first (./same-day.ts). */ asks?: SameAsk; /** With an error: there is no card for this line. Without it the card is there as it was. */ out?: true; /** The name is one word: who it can be (./surname.ts). */ who?: string[]; read?: LineRead; /** Nothing says what kind of card it is: what it can be, the best guess first. */ kinds?: string[]; /** Taken out: the card, which is in My cards still. */ card?: number; /** Bought: this many of the very same card are in the case, and with `one` the new one is among them. */ copies?: number }>;
  /** Cards of the case that can be seen. */
  shown: number;
  /** How many of the cards from here MIN_ASKERS people or more looked for at this show today. 0 also for fewer people. */
  looked: number;
  /** How many cards came in this way. */
  mine: number;
  /** How many more can be typed here. */
  room: number;
  /** Cards that were written, to look up what they go for. */
  touched: number[];
}

/** A card as a line that reads the same: for a phone that has lost its own list. */
const lineOf = (c: Card) => [c.quantity > 1 && `${c.quantity}x`, c.year, c.name, c.set_name, c.card_number && (c.card_number.includes("/") ? c.card_number : `#${c.card_number}`), c.variant].filter(Boolean).join(" ");
const readOf = (c: Pick<Card, "name" | "set_name" | "card_number" | "year" | "variant" | "quantity">): LineRead => ({ name: c.name, about: lineAbout({ ...c, copies: c.quantity }) });
const flat = (v: unknown, max: number) => (typeof v === "string" ? plainText(v.replace(/\s+/g, " ")).trim().slice(0, max) : "");
function cleanLines(v: unknown): QuickLine[] {
  const out = new Map<string, QuickLine>();
  for (const x of Array.isArray(v) ? (v as unknown[]).slice(0, MAX_SENT_LINES) : []) {
    const l = (x && typeof x === "object" ? x : {}) as Record<string, unknown>, key = flat(l.key, 40);
    // A plain object keeps them.
    if (!/^[a-z0-9-]{4,40}$/.test(key)) continue;
    out.set(key, { key, text: flat(l.text, LINE_MAX), grader: flat(l.grader, 12), grade: flat(l.grade, 8), condition: flat(l.condition, 20), cert: flat(l.cert, 20), gone: l.gone === true, back: l.back === true, same: l.same === true, of: Number.isSafeInteger(l.of) ? Number(l.of) : 0, ...(typeof l.behind === "boolean" && { behind: l.behind }), ...(l.where !== undefined && { where: sameAnswer(l.where) }), ...(CHOICES.has(flat(l.kind, 20)) && { kind: flat(l.kind, 20) }), ...(l.one === true && { one: true }) });
  }
  return [...out.values()];
}

const CATEGORY: Record<string, string> = { pokemon: "Pokemon", magic: "Magic", "yu gi oh": "Yu-Gi-Oh!" };
const KNOWN = new Set(KINDS.map(([k]) => k));
const SPORTS = ["Baseball", "Basketball", "Football", "Hockey", "Non-sport"], CHOICES = new Set(["Pokemon", "Magic", "Yu-Gi-Oh!", ...SPORTS, "Soccer"]);
/** Before this year there was no such game. */
const GAMES_FROM = 1993;
/** What My cards calls it, "" when nothing says. `line`: with the maker and the set still in the name. `kinds`: what to ask, when that is only a guess. */
function categoryOf(showId: number, text: string, line: CardLine): { category: string; kinds: string[] } {
  if (isNonSport(text)) return { category: "Non-sport", kinds: [] };
  const whole = readWhole(text), old = MAKERS.test(text) || (whole.year ?? GAMES_FROM) < GAMES_FROM, said = whole.sport ?? saidOf(line);
  if (said) return { category: said, kinds: [] };
  const ask = parseAsk(line.name), name = parseAsk(whole.name);
  if (!ask) return { category: "", kinds: [] };
  if (!old && speciesIn(line.name)) return { category: "Pokemon", kinds: [] };
  // The name by itself first: "1980 Topps Rickey Henderson" is on no card word for word, and Rickey Henderson is on many.
  let g = guessOf(line.name, ask.key);
  if (!g.sure && name && name.key !== ask.key && name.key.includes(" ")) { const own = guessOf(name.words, name.key); if (own.sure) g = own; }
  if (!g.sure && !g.category) g.category = (getDb().prepare("SELECT category FROM show_asks WHERE show_id = ? AND key = ? LIMIT 1").get(showId, ask.key) as { category: string } | undefined)?.category ?? "";
  // A Topps card is no Magic card, and one from 1962 is of no game.
  if (old && g.category && !isSport(g.category)) g = { category: "", sure: false };
  if (g.sure) return { category: g.category, kinds: [] };
  return { category: g.category, kinds: [...new Set([...(CHOICES.has(g.category) ? [g.category] : []), ...(old ? [] : ["Pokemon", "Magic", "Yu-Gi-Oh!"]), ...SPORTS])] };
}
/** What the words of the line say by themselves. */
function saidOf(line: CardLine): string {
  const text = [line.name, line.card_number].filter(Boolean).join(" ");
  const [kind = ""] = thingOfLine("", text).kinds, game = kind.split(":")[0];
  if (kind && kind !== "sport:old") return CATEGORY[game] ?? (KNOWN.has(game) ? game.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : "");
  return "";
}
/** A listing of the same card, for what is printed on it. The number of one that is gone may be another card's by now, so the words have to agree. */
function printOf(of: number, text: string): Pick<Fields, "name" | "category" | "set_name" | "card_number" | "year" | "variant"> | null {
  const row = of > 0 && (getDb().prepare("SELECT c.name, c.category, c.set_name, c.card_number, c.year, c.variant FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id WHERE sc.id = ? AND sv.removed_at = ''").get(of) as Card | undefined), c = row && printOnly(row);
  const said = new Set(normalizeText(text).split(" "));
  return c && normalizeText(`${c.name} ${c.set_name}`).split(" ").every((w) => said.has(w)) ? { name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant } : null;
}
type Fields = Required<Pick<CardInput, "name" | "category" | "set_name" | "card_number" | "variant" | "condition" | "grader" | "grade" | "cert_number" | "quantity" | "notes">> & { year: number | null };
/** `had`: the card this line made. A line that still says what is on it changes nothing but its shape, whatever was filled in by hand since. */
export function cardOf(showId: number, l: QuickLine, had?: Card, userId = had?.owner_id ?? 0): Fields { return readQuickLine(showId, l, had, userId).fields; }
/** Somebody with more old cards than cards of games: a number in front of a name is a year there. */
const oldTable = (userId: number) => {
  const cards = getDb().prepare("SELECT category, year FROM cards WHERE owner_id = ? AND (year < 1996 OR category <> '')").all(userId) as { category: string; year: number | null }[];
  return cards.filter((c) => c.year !== null && c.year < 1996 && !isGame(c.category)).length > cards.filter((c) => isGame(c.category)).length;
};
function readQuickLine(showId: number, l: QuickLine, had: Card | undefined, userId: number): { fields: Fields; kinds: string[] } {
  // A phone sends what was tapped, but anybody can send anything.
  if ([l.text, l.grader, l.grade, l.condition, l.cert].some((x) => x && lineHasPrice(x))) throw new ValidationError("Leave out the price. You agree on it at the table.");
  const r = readLine(l.text), print = isBought(l) ? printOf(l.of ?? 0, l.text) : null;
  if (!r.name) throw new ValidationError("Say which card it is, for example: Charizard Base PSA 6");
  const asIs = had && (l.same || lineOf(had) === l.text) && !(l.kind && l.kind !== had.category) ? had : undefined, kind = asIs ? null : l.kind ? { category: l.kind, kinds: [] } : categoryOf(showId, l.text, r);
  const whole = asIs ?? readWhole(l.text, undefined, kind!.category), { category, set_name, card_number, variant } = whole;
  // "83 Boggs", as a pasted list reads it. A number that can be something else stays where it is: nobody is asked here.
  const said = asIs ? null : readSaid({ ...whole, condition: r.condition, grade: r.grade }, isSport(category) || Boolean(variant) || oldTable(userId)), name = said?.name ?? whole.name, year = said ? said.year : whole.year;
  const tapped = Boolean(l.grade || l.condition);
  return { kinds: print ? [] : kind?.kinds ?? [], fields: {
    name, category, set_name, card_number, year, variant, quantity: asIs?.quantity ?? r.copies ?? had?.quantity ?? 1, notes: had?.notes ?? r.flaw ?? "", ...print, cert_number: l.cert ?? "",
    grader: tapped ? (l.grade ? l.grader ?? "" : "") : r.grader || (l.cert ? l.grader ?? "" : ""), grade: tapped ? l.grade ?? "" : r.grade, condition: tapped ? (l.grade ? "" : l.condition ?? "") : said?.condition ?? r.condition,
  } };
}

/** Key -> cards.id, also when it was taken out of the case: put back, it is the same line again. 0: there is no card. Below 0: one that was in My cards before, so its line here never changes it. */
interface Kept { [key: string]: number }
/** How many cards were bought at this show. */
const boughtOf = (kept: Kept) => Object.entries(kept).filter(([key, id]) => id && isBought({ key })).length;
/** How many typed ones are still there. What was sold, or taken out of the case, makes room. */
function typedOf(kept: Kept, cards: readonly Listed[]): number {
  const there = new Set(cards.filter(isThere).map((c) => c.card_id));
  return Object.entries(kept).filter(([key, id]) => id && !isBought({ key }) && there.has(Math.abs(id))).length;
}
const readKept = (regId: number): Kept | null => {
  const row = getDb().prepare("SELECT lines FROM quick_tables WHERE show_vendor_id = ?").get(regId) as { lines: string } | undefined;
  return row ? (JSON.parse(row.lines) as Kept) : null;
};

/** The entry in the case that a line became: for a dot in the photo of the case. */
export function quickEntry(userId: number, showId: number, key: string): number | null {
  const reg = getRegistration(userId, showId), card = reg && readKept(reg.id)?.[key];
  return card ? listedIn(reg.id, userId).find((c) => c.card_id === Math.abs(card))?.id ?? null : null;
}

const COUNTS_BY_NOW = "It counts as one of your copies by now. Change how many there are in My cards.";
/** The one line of this case that is the same card: the condition may be missing, and next to the same number a year or so. Two of them, NM and LP: nobody can tell which. */
function mateOf(userId: number, regId: number, cardId: number): Card | null {
  const db = getDb(), card = db.prepare("SELECT * FROM cards WHERE id = ? AND owner_id = ?").get(cardId, userId) as Card | undefined;
  if (!card || card.cert_number) return null;
  const rows = db.prepare("SELECT c.* FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? AND sc.lent = 0 AND sc.status IN ('available','reserved') AND c.owner_id = ? AND c.id <> ? AND c.quantity > 0 AND c.cert_number = '' AND c.grade = ?").all(regId, userId, cardId, card.grade) as Card[];
  const same = rows.filter((r) => {
    const open = r.name[0]?.toLowerCase() === card.name[0]?.toLowerCase() ? fits(look({ ...card, condition: card.condition || r.condition }), look(r)) : null;
    return open !== null && open <= (card.card_number && r.card_number ? 2 : 0);
  });
  return same.length === 1 && !lentLocked(userId, [same[0].id, cardId]).size ? same[0] : null;
}

/** Everything the phone has that the server has not said it knows. Sending it twice changes nothing. */
export function saveQuick(userId: number, showId: number, sent: unknown, at: Clock = new Date()): QuickResult {
  assertActive(userId);
  const show = getShow(showId), reg = getRegistration(userId, showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (!reg) throw new NotAllowedError("Join this show as a vendor first");
  if (reg.removed_at) throw new NotAllowedError("Your case at this show was taken down");
  const out: QuickResult = { lines: {}, shown: 0, looked: 0, mine: 0, room: 0, touched: [] };
  const db = getDb(), changed: number[] = [], fresh: number[] = [], bought = { on_floor: [] as number[], behind_case: [] as number[] };
  tx(() => {
    const before = readKept(reg.id), kept: Kept = { ...before };
    const own = db.prepare("SELECT * FROM cards WHERE id = ? AND owner_id = ?");
    const made = { quick: typedOf(kept, listedIn(reg.id, userId)), bought: boughtOf(kept) };
    const wasEmpty = !before && !db.prepare("SELECT 1 FROM show_cards WHERE show_vendor_id = ? LIMIT 1").get(reg.id);
    for (const l of cleanLines(sent)) {
      const sort = isBought(l) ? "bought" : "quick";
      try {
        const into = sort === "bought" && l.one ? foldedInto(userId, l.key) : undefined;
        if (into !== undefined) {
          const back = l.gone ? unfold(userId, l.key) : undefined;
          if (l.gone && back === undefined) throw new ValidationError(COUNTS_BY_NOW);
          if (back === undefined) { out.lines[l.key] = { copies: (own.get(into, userId) as Card | undefined)?.quantity }; continue; }
          partGrows(reg.id, into, -(own.get(back, userId) as Card).quantity);
          kept[l.key] = back; made.bought++;
        } else if (l.one && l.gone && kept[l.key] === 0) throw new ValidationError(COUNTS_BY_NOW);
        const known = kept[l.key], card = known ? (own.get(Math.abs(known), userId) as Card | undefined) : undefined;
        // Taken out here or in My cards: a phone that says so late, or still has the line, does not bring it back.
        if ((known === 0 && !(l.back && l.text)) || (known && !card)) { kept[l.key] = 0; if (l.back && !l.gone) throw new ValidationError("It is not in My cards any more."); out.lines[l.key] = {}; continue; }
        if (l.gone) {
          if (card) {
            const entry = db.prepare("SELECT id, status FROM show_cards WHERE show_vendor_id = ? AND card_id = ?").get(reg.id, card.id) as { id: number; status: string } | undefined;
            if (entry && entry.status !== "available") throw new ValidationError("Somebody has a hold on it, or it is sold. Change it in My case.");
            if (sort === "bought" && known > 0 && hasFolded(userId, card.id)) throw new ValidationError("You bought more of it, and they count as copies of this one. Undo those first.");
            // "Undo" of something bought: they did not buy it after all, so it is in none of their cases. What was typed is theirs, whatever becomes of it at this show.
            if (sort === "bought" && known > 0) deleteCard(userId, card.id);
            else if (entry) removeManyFromCase(userId, [entry.id]);
            if (sort === "bought" || entry) made[sort]--;
          }
          if (!card || sort === "bought") kept[l.key] = 0;
          else { out.lines[l.key] = { card: card.id }; continue; }
        } else {
          if (card && l.back) {
            if (!db.prepare("SELECT 1 FROM show_cards WHERE show_vendor_id = ? AND card_id = ?").get(reg.id, card.id)) {
              const { location, table } = whereWas(reg.id, card.id);
              if (!saying({ do: "later" }, () => addCardsToCase(userId, showId, [card.id], location, false, table)).added) throw new ValidationError("It was sold or lent somewhere else. Look at it in My cards.");
              made[sort]++;
            }
            if (!l.text) { out.lines[l.key] = { read: readOf(card) }; continue; }
          }
          const { fields: f, kinds } = readQuickLine(show.id, l, card, userId);
          if (card && known < 0) { out.lines[l.key] = { read: readOf(card) }; continue; }
          if (card) {
            const next = Object.entries(sort === "bought" ? { condition: f.condition, grader: f.grader, grade: f.grade } : f).filter(([k, v]) => String(card[k as keyof Card] ?? "") !== String(v ?? ""));
            if (next.length) { updateCard(userId, card.id, Object.fromEntries(next)); changed.push(card.id); }
            const entry = l.behind === undefined ? undefined : listedIn(reg.id, userId).find((c) => c.card_id === card.id), to = l.behind ? "behind_case" : "on_floor";
            if (entry && entry.location !== to) setLocation(userId, entry.id, to);
          } else {
            if (sort === "quick" && made.quick >= MAX_QUICK) throw new ValidationError(`This page takes ${MAX_QUICK} cards, not counting sold ones. The rest goes in the long list.`);
            if (sort === "bought" && made.bought >= MAX_BOUGHT) throw new ValidationError(`That is ${MAX_BOUGHT} cards at one show. Add the rest in My cards.`);
            // A slab that somebody reported missing is no card for a quick line: the notice comes first, where it can be read.
            if (f.cert_number && noticesFor(userId, [{ cert: f.cert_number, grader: f.grader }]).size) throw new ValidationError("There is a notice about a missing slab with this number. Add it in My cards, where you can read the notice.");
            // The same number from another company is another slab.
            let had = f.cert_number ? (db.prepare("SELECT id FROM cards WHERE owner_id = ? AND cert_number = ? AND (grader = '' OR ? IN ('', UPPER(grader))) ORDER BY id LIMIT 1").get(userId, f.cert_number, f.grader.toUpperCase()) as { id: number } | undefined) : undefined;
            if (had && sort === "bought") {
              if (listedIn(reg.id, userId).some((c) => c.card_id === had!.id && isThere(c))) throw new ValidationError("This slab is in your case already.");
              // Sold, and bought back: a card of its own, because the old one is part of the sale.
              if (isHandedOver(had.id) || db.prepare(`SELECT 1 FROM cards c WHERE c.id = ? AND ${MARKED_GONE("c")}`).get(had.id)) had = undefined;
            }
            const [was, as] = (had && Object.entries(kept).find(([, id]) => Math.abs(id) === had.id)) || [];
            if (was && as && listedIn(reg.id, userId).some((c) => c.card_id === had!.id)) throw new ValidationError("This slab is on your list already.");
            // It lies in another case on the same day: which one is it for?
            if (had) saying(l.where, () => { askFirst(userId, showId, [had!.id]); addCardsToCase(userId, showId, [had!.id], sort === "bought" && l.behind ? "behind_case" : "on_floor"); });
            // Taken out, and typed again: one line for one card.
            if (was) kept[was] = 0;
            const id = had?.id ?? createCard(userId, f).id;
            if (sort === "bought") bought[l.behind ? "behind_case" : "on_floor"].push(id); else fresh.push(id);
            kept[l.key] = had ? -id : id;
            made[sort]++;
          }
          const who = sort === "quick" ? whoIsMeant(show.id, f) : [];
          // One question at a time: who it is comes first.
          out.lines[l.key] = { ...(who.length ? { who } : kinds.length && sort === "quick" && { kinds }), ...(sort === "quick" && { read: readOf(f) }) };
          continue;
        }
        out.lines[l.key] = {};
      } catch (e) {
        if (!(e instanceof ValidationError || e instanceof NotAllowedError)) throw e;
        out.lines[l.key] = { error: e.message, ...(e instanceof SameDayError && { asks: e.ask }), ...(!kept[l.key] && { out: true }) };
      }
    }
    // All at once: the want lists of the show are read for every call.
    if (fresh.length) addCardsToCase(userId, showId, fresh);
    // A stack comes in card by card, and is still one stack to somebody who wants "charizard".
    for (const place of ["on_floor", "behind_case"] as const) if (bought[place].length) addCardsToCase(userId, showId, bought[place], place, true);
    // Only now is it in the case, next to the others.
    for (const l of cleanLines(sent)) {
      const id = kept[l.key], told = out.lines[l.key];
      if (!isBought(l) || l.gone || !(id > 0) || !told || told.error) continue;
      const mate = mateOf(userId, reg.id, id);
      if (!mate) continue;
      if (!l.one) { told.copies = mate.quantity; continue; }
      if (hangsOn()(id)) { told.error = "Somebody has a hold on it, so it stays a card of its own."; continue; }
      const { quantity } = own.get(id, userId) as Card;
      fold(userId, mate.id, id, quantity, l.key);
      // First whose it is: a copy that stands in no case is asked about (./same-day.ts).
      partGrows(reg.id, mate.id, quantity);
      updateCard(userId, mate.id, { quantity: mate.quantity + quantity });
      kept[l.key] = 0;
      if (changed.includes(id)) changed.splice(changed.indexOf(id), 1);
      told.copies = mate.quantity + quantity;
    }
    const json = JSON.stringify(kept);
    if (json !== JSON.stringify(before ?? {})) {
      db.prepare("INSERT INTO quick_tables (show_vendor_id, lines) VALUES (?, ?) ON CONFLICT (show_vendor_id) DO UPDATE SET lines = excluded.lines").run(reg.id, json);
      if (wasEmpty && made.quick + made.bought) db.prepare("UPDATE show_vendors SET partial = 1 WHERE id = ?").run(reg.id);
    }
  });
  // "PSA 6" was tapped after the card went in: somebody who wants a graded one hears now. Nobody hears twice.
  alertWants(reg.id, changed);
  return { ...out, ...counts(userId, show, reg, at), touched: [...fresh, ...bought.on_floor, ...bought.behind_case, ...changed] };
}
function counts(userId: number, show: Show, reg: ShowVendor, at: Clock): Pick<QuickResult, "shown" | "looked" | "mine" | "room"> {
  const kept = readKept(reg.id) ?? {}, mine = new Set(Object.values(kept).map(Math.abs)), cards = listedIn(reg.id, userId);
  const here = cards.filter((c) => mine.has(c.card_id)).map((c) => c.card_id);
  return { shown: cards.filter(isThere).length, mine: here.length, room: Math.max(0, MAX_QUICK - typedOf(kept, cards)), looked: showPhase(show, at) === "live" ? lookedForToday(userId, show, here, at).size : 0 };
}

export interface QuickView extends Omit<QuickResult, "lines" | "touched"> { /** What came in this way and is still there: for a phone that has lost its own list, or a second one. */ lines: QuickLine[]; /** They have said what they buy. */ buying: boolean }
export function quickView(userId: number, show: Show, reg: ShowVendor, at: Clock = new Date()): QuickView {
  const kept = Object.entries(readKept(reg.id) ?? {}).filter(([key, id]) => id && !isBought({ key })).map(([key, id]) => [key, Math.abs(id)] as const), cards = new Map<number, Card>();
  if (kept.length) for (const c of getDb().prepare("SELECT c.* FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value WHERE c.owner_id = ?").all(JSON.stringify(kept.map(([, id]) => id)), userId) as Card[]) cards.set(c.id, c);
  const there = new Set(listedIn(reg.id, userId).map((c) => c.card_id));
  return {
    ...counts(userId, show, reg, at), buying: myBuying(userId, show, at).saved,
    lines: kept.flatMap(([key, id]) => {
      const c = cards.get(id);
      if (!c || !there.has(id)) return [];
      return [{ key, text: lineOf(c), grader: c.grader, grade: c.grade, condition: c.condition, cert: c.cert_number, read: readOf(c) }];
    }),
  };
}

// ---------------------------------------------------------------- "What I buy", in one line

/** Whether a plain "no" is a no to all of this kind. "No Pokemon slabs" is not. */
const refuses = (n: Not, kind: string) => !n.name && !n.slab && !n.raw && !n.sealed && !n.bulk && !n.from && n.to === 9999 && (n.kinds.length
  ? (n.kinds.includes(kind) || (n.kinds.includes("pokemon") && kind.startsWith("pokemon"))) && (!(n.modern || n.vintage) || kind.startsWith("pokemon"))
  : (n.modern && kind === "pokemon:new") || (n.vintage && /:old$/.test(kind)));
/** What they said before, without what this line turns down. */
function without(b: Buying, l: Limits): Buying {
  const no = (kind: string) => l.not.some((n) => refuses(n, kind)), pokemon = l.not.some((n) => !n.modern && !n.vintage && refuses(n, "pokemon:new") && refuses(n, "pokemon:old"));
  return {
    ...b, kinds: b.kinds.filter((k) => !no(k)), names: b.names.filter((name) => !l.not.some((n) => n.name && normalizeText(n.name) === normalizeText(name)) && !(pokemon && thingOfLine("", name).kinds[0]?.startsWith("pokemon"))),
    sealed: b.sealed && !l.not.some((n) => n.sealed && !n.kinds.length), bulk: b.bulk && !l.not.some((n) => n.bulk && !n.kinds.length),
  };
}
/** "Vintage Pokemon, Jordan, sealed" -> what a vendor could have tapped: kinds where the words name one, names for the rest. "No Pokemon" is none of it. */
export function buyingFromLine(line: string): Buying {
  const said = line.slice(0, MAX_LINE), { wants, all } = clausesOf(said), l = limitsOf(said);
  const kinds: string[] = all ? [...KNOWN] : [], names: string[] = [];
  let sealed = false, bulk = false;
  for (const part of wants) {
    const t = thingOfLine("", part), many = kindsIn(part);
    // "Pre-1980 sports" is the old ones, and "vintage" by itself is too.
    const old = l.to < 1980 || /\bvintage\b/i.test(part), sports = many.length > 5 && many.includes("sport:old");
    const known = (sports && old) || (l.to < 1980 && !many.length && MAKERS.test(part)) ? ["sport:old"] : many.flatMap((k) => (k === "pokemon" ? ["pokemon:old", "pokemon:mid", "pokemon:new"] : KNOWN.has(k) ? [k] : []));
    sealed ||= t.sealed;
    bulk ||= t.bulk;
    kinds.push(...known);
    // "Raw or graded, whole collections" is how, and not what.
    if (!known.length && !t.sealed && !t.bulk && part.length <= MAX_NAME && names.length < MAX_NAMES && nameIn(part)) names.push(part);
  }
  const old = l.to < 1980 || wants.some((w) => /^(?:pre[- ]?war )?vintage(?: (?:only|cards?))?$/i.test(w));
  if (old && (kinds.some((k) => isSport(k)) || !(kinds.length || names.length))) kinds.push("sport:old");
  const form = /\braw (?:or|and|&) (?:graded|slab)|\b(?:graded|slabs?|slabbed) (?:or|and|&) raw\b/i.test(said) ? "any" : l.raw || l.not.some((n) => n.raw && !n.kinds.length) ? "slab" : l.slab || l.not.some((n) => n.slab && !n.kinds.length) ? "raw" : "any";
  return without(cleanBuying({ kinds, names, sealed, bulk, form, line }), l);
}
/** Next to what they said before, never instead of it. Only what the line turns down goes. */
export function saveQuickBuying(userId: number, show: Show, line: string): Buying {
  assertActive(userId);
  const { says: had, counts } = myBuying(userId, show), says = buyingFromLine(line), old = without(had, limitsOf(says.line));
  if (!isBuying(says) && !isBuying(old)) throw new ValidationError("Say what you buy in a few words, for example: vintage Pokemon, Jordan");
  const form = says.form !== "any" || /\b(?:raw|graded|slabs?)\b/i.test(line) ? says.form : old.form;
  return saveBuying(userId, { says: { ...old, form, kinds: [...old.kinds, ...says.kinds], names: [...old.names, ...says.names], sealed: old.sealed || says.sealed, bulk: old.bulk || says.bulk, line: says.line }, counts });
}
/** What was understood, for the moment after "Save": what they are sent, and what they are not. */
export const buyingRead = (b: Buying): { buy: string; not: string } => ({ buy: buyingWords(b), not: clausesOf(b.line).nots.join(" · ") });
