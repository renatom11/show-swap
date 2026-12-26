// "Want to buy it?": what a vendor sees about a card somebody holds out to them, before they answer. The rules are in src/lib/offered.
//
// WHAT IT GIVES AWAY. How many people look for the card, from three people on (./small-groups), and never who. The number belongs to the card
// and not to the grade that was tapped: "8 people", then "5 people" for a PSA 8, would tell what three of them want. For the grade it says
// "at least three of them" or "fewer". And it is only ever one of a few steps (3, 5, 10, 15, 20 …, step() of the page about the hall): "5" and then
// "6" on the day somebody told the vendor what they are after, or "5 for Lugia, 4 for Lugia Neo", would be one person's wish. Nobody at all and one or two people read the same. Blocking somebody does not move the number.
// NOTHING IS WRITTEN: that a card was offered is no question of a visitor (./asks), so it counts as nobody's wish. Who offers it is never asked.
// "I bought it" is a line of the quick table (./quick).
import { getDb, kept } from "@/lib/db";
import { cardSearchText } from "@/lib/db/text";
import { cardSetLine } from "@/components/format";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { NONE, NO_OFFER, cardKey, isSaid, isSame, isSlab, likeIt, otherTables, ownHere, readOffer, shapeWord, whichCard, type HallCard, type OfferAnswer, type OwnOne, type Shape } from "@/lib/offered/match";
import { getQuotes, marketLinks, type PriceableCard } from "@/lib/pricing";
import { step } from "@/lib/hall-gaps/words";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";
import { identify } from "@/lib/sets/identify";
import { askedFor } from "@/lib/search/spoken";
import { printOnly } from "@/lib/tables/better";
import { readWhole } from "@/lib/tables/card";
import { LINE_CONDITIONS, LINE_GRADERS, LINE_GRADES, readLine } from "@/lib/tables/line";
import type { Card, Show, ShowVendor } from "@/lib/types";
import { ownCardsLeft } from "./case-desk";
import { pullOf, unmetDemand, type DemandCard, type Wish } from "./demand";
import { NotAllowedError, ValidationError } from "./errors";
import { doorsNow } from "./hours";
import { meantAtShow } from "./meant";
import { cardsIn, listedAt, openCases, type Listed } from "./sheets";
import { shownWith } from "./shown";
import { closedTo } from "./standing";
import { getRegistration } from "./vendors";

type Print = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant">;
type Hall = HallCard & { card_id: number };
/** "Topps Nolan Ryan rookie": a name that was a whole line, as one is read today. */
const readNow = (c: Hall): Hall => { const now = printOnly(c); return now === c ? c : { ...now, line: true }; };

/** Every shape a card can be in. Who looks for the card is whoever would take one of these. */
const SHAPES: readonly Shape[] = [
  { grader: "", grade: "", condition: "" }, ...LINE_CONDITIONS.map((condition) => ({ grader: "", grade: "", condition })),
  ...LINE_GRADERS.flatMap((grader) => LINE_GRADES.map((grade) => ({ grader, grade, condition: "" }))),
];
/** Words of one card. Without an end, somebody could write ten cards on one line and count who wants any of them. */
const MOST_WORDS = 10;

interface Look { people: number; like: OfferAnswer["like"] }
/** Who at this show looks for each of these cards. `shapes`: as they are held out. */
function lookingFor(userId: number, showId: number, cards: readonly { print: Print; shape: Shape }[]): Look[] {
  const rows = cards.map(({ print, shape }) => {
    const base = { ...print, cert_number: "" }, slot = identify({ ...base, grader: "", grade: "", condition: "" });
    // "VG-EX" is a shape too, of one card at a time.
    return (isSaid(shape) && !SHAPES.some((s) => shapeWord(s) === shapeWord(shape)) ? [...SHAPES, shape] : SHAPES).map((s): DemandCard & { shape: Shape } => ({
      card_id: 0, owner_id: userId, name: print.name, set_name: print.set_name, card_number: print.card_number, variant: print.variant, grader: s.grader, grade: s.grade,
      text: cardSearchText({ ...base, ...s }), set_key: slot?.set_key ?? "", slot: slot?.slot ?? "", total: slot?.total ?? null, shape: s,
    }));
  });
  const wishes = unmetDemand(userId, showId, rows.flat(), true);
  return cards.map(({ shape }, i) => {
    const all = pullOf([...new Set(rows[i].flatMap((r) => wishes.get(r) ?? []))]);
    if (!all) return { people: 0, like: "" };
    const mine = isSaid(shape) ? rows[i].find((r) => shapeWord(r.shape) === shapeWord(shape)) : undefined;
    const some: Wish[] | undefined = mine && (wishes.get(mine) ?? []);
    return { people: step(all.people), like: !some ? "" : pullOf(some) ? "some" : "few" };
  });
}

function hallCard(l: Listed, at: ReadonlyMap<number, { name: string; booth: string }>): Hall {
  const c = cardsIn(l.show_vendor_id).get(l.card_id)!, v = at.get(l.show_vendor_id)!;
  return readNow({ ...c, card_id: l.card_id, show_card_id: l.id, show_vendor_id: l.show_vendor_id, vendor_name: v.name, booth: l.table || v.booth, status: l.status, location: l.location, intent: l.intent });
}
/** The cards of this hall that these words find, without the tables of people the vendor does not deal with. */
function inHall(userId: number, showId: number, words: string): Hall[] {
  const ids = new Set(shownWith([words]));
  if (!ids.size) return [];
  const closed = closedTo(userId), cases = new Map(openCases(showId).map((c) => [c.id, c]));
  return listedAt(showId).filter((l) => ids.has(l.card_id) && !closed.has(l.owner_id)).map((l) => hallCard(l, cases));
}
/** Nobody here has one: a listing of it at another show says which card it is. Only cards that anybody can look at. */
function elsewhere(words: string): Hall[] {
  const ids = shownWith([words]).slice(0, 12);
  return ids.length ? (getDb().prepare(
    `SELECT c.*, c.id AS card_id, sc.id AS show_card_id, sc.show_vendor_id AS show_vendor_id, '' AS vendor_name, '' AS booth, 'sold' AS status, 'off_site' AS location
     FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value CROSS JOIN show_cards sc ON sc.card_id = c.id CROSS JOIN show_vendors sv ON sv.id = sc.show_vendor_id AND sv.removed_at = '' ORDER BY sc.id`,
  ).all(JSON.stringify(ids)) as Hall[]).map(readNow) : [];
}
/** The vendor's own copies that are in no case here. */
function atHome(userId: number, words: string, key: string, here: ReadonlySet<number>): OwnOne[] {
  const needles = searchNeedles(words);
  if (!needles?.length) return [];
  const ids = ownCardsLeft(userId).filter((c) => !here.has(c.card_id) && matchesNeedles(c.text, needles)).slice(0, 12).map((c) => c.card_id);
  if (!ids.length) return [];
  const cards = getDb().prepare("SELECT c.* FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value").all(JSON.stringify(ids)) as Card[];
  return cards.map(printOnly).filter((c) => !key || cardKey(c) === key).map((c) => ({ id: 0, shape: shapeWord(c), at: "" }));
}
/** The soonest show after this one that they have a table at. */
function nextShow(userId: number, room: Show, at: Clock): Show | null {
  return kept<Show>("SELECT s.* FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND sv.removed_at = '' AND s.removed_at = '' ORDER BY s.starts_on, s.id", userId)
    .find((s) => s.id !== room.id && s.starts_on > room.starts_on && showPhase(s, at) !== "past") ?? null;
}

export function assertTable(userId: number, show: Show, at: Clock = new Date()): ShowVendor {
  const reg = getRegistration(userId, show.id);
  if (!reg) throw new NotAllowedError("You are not a vendor at this show");
  if (reg.removed_at) throw new NotAllowedError("Your case at this show was taken down");
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  return reg;
}

const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
/** On My case: while the show is on, and on the day before it, when tables are set up and vendors buy from each other. Nothing else opens by it. */
export const offersOpen = (show: Pick<Show, "starts_on" | "ends_on" | "timezone">, at: Clock = new Date()): boolean =>
  showPhase(show, at) === "live" || showToday(show.timezone, at) === dayBefore(show.starts_on);
/** No visitor has been in yet. */
const isEarly = (show: Show, at: Clock): boolean => showPhase(show, at) === "upcoming" || (showToday(show.timezone, at) === show.starts_on && doorsNow(show, at)?.state === "before");

export interface OfferAsk { text: string; /** A listing they picked, or NONE. 0: nothing picked. */ of: number; /** Tapped, and stronger than what the text says. */ shape: Shape | null }
/** `helper`: somebody who helps at the table reads it. They see what a visitor could find out, and how many people look; no values, no other show, nothing from home. */
export function offeredCard(userId: number, show: Show, ask: OfferAsk, helper = false, at: Clock = new Date()): OfferAnswer {
  const reg = assertTable(userId, show, at), { words: typed, shape: said } = readOffer(ask.text), shape = ask.shape && isSaid(ask.shape) ? ask.shape : said;
  let words = typed.split(" ").slice(0, MOST_WORDS).join(" ");
  const out: OfferAnswer = { ...NO_OFFER, q: words, ...(isEarly(show, at) && { early: true as const }) };
  if (!words) return out;
  let found = inHall(userId, show.id, words);
  if (!found.length && ask.of !== NONE) {
    found = elsewhere(words);
    const meant = found.length ? null : meantAtShow(show.id, words);
    if (meant?.found && !meant.odd) { words = meant.q; out.meant = meant.q; found = inHall(userId, show.id, words); }
  }
  const which = whichCard(found, words, ask.of);
  if (!which.card && which.picks.length) return { ...out, picks: which.picks, more: which.more };

  const card = which.card, line = readPrint(ask.text, card);
  const same = card ? found.filter((c) => isSame(c, card)) : [];
  const [look] = lookingFor(userId, show.id, [{ print: line, shape }]);
  out.card = card ? { of: card.show_card_id, name: card.name, line: cardSetLine(card) } : { of: 0, name: line.name, line: [line.year, line.card_number && `#${line.card_number}`].filter(Boolean).join(" · ") };
  // The name of a card that was one line is no better than what was typed now. Then that is what is kept, read as the long list reads it.
  const now = card?.line ? readWhole(askedFor(ask.text)) : null;
  if (now?.set_name && now.name.toLowerCase() === card!.name.toLowerCase()) out.card = { of: 0, name: now.name, line: cardSetLine(now) };
  Object.assign(out, look);
  out.tables = otherTables(same, reg.id);
  out.own = ownHere(same, reg.id);
  if (helper) return out;

  const next = nextShow(userId, show, at);
  if (next) out.next = { name: next.name, people: lookingFor(userId, next.id, [{ print: line, shape }])[0].people };
  const mineHere = new Set(found.filter((c) => c.show_vendor_id === reg.id).map((c) => c.card_id));
  out.own.push(...atHome(userId, words, card ? cardKey(card) : "", mineHere));
  out.market = marketOf(same, shape);
  out.links = marketLinks({ ...line, ...shape, id: 0 } as unknown as PriceableCard);
  return out;
}
/** What is printed on it: from the listing, or as far as the typed words say, read the way "I bought it" will read them. */
function readPrint(text: string, card: Hall | null): Print {
  if (card) return card;
  const r = readLine(askedFor(text));
  return { name: r.name.split(" ").slice(0, MOST_WORDS).join(" "), category: "", set_name: "", card_number: r.card_number, year: r.year, variant: "" };
}
/** How many listed copies are asked for a reference, the ones most like it first. */
const MOST_COPIES = 6;
function marketOf(same: readonly Hall[], shape: Shape): OfferAnswer["market"] {
  const copies = likeIt(same, shape).slice(0, MOST_COPIES);
  if (!copies.length) return null;
  const known = new Map<number, Card>(copies.map((c) => [c.card_id, c as unknown as Card])), quotes = getQuotes(copies.map((c) => c.card_id), known);
  for (const c of copies) {
    // What somebody else's export says about their copy is no reference for this one.
    const q = quotes[c.card_id].filter((x) => x.source !== "import");
    if (q.length) return { for: shapeWord(c) === shapeWord(shape) ? "" : shapeWord(c) || (isSlab(c) ? "a slab" : "one that is not graded"), quotes: q };
  }
  return null;
}

/** The same for the cards somebody asks about before they come over (./selling): one line each. By place in `cards`. */
export function offeredLines(userId: number, show: Show, cards: readonly (Print & Shape)[], at: Clock = new Date()): Pick<OfferAnswer, "people" | "tables" | "own" | "early">[] {
  const reg = assertTable(userId, show, at);
  if (!cards.length) return [];
  const early = isEarly(show, at);
  const looks = lookingFor(userId, show.id, cards.map((c) => ({ print: c, shape: c })));
  const cases = new Map(openCases(show.id).map((c) => [c.id, c])), closed = closedTo(userId);
  const byName = Map.groupBy(listedAt(show.id).filter((l) => !closed.has(l.owner_id)), (l) => l.name.toLowerCase());
  return cards.map((c, i) => {
    const key = cardKey(c), same = (byName.get(c.name.toLowerCase()) ?? []).map((l) => hallCard(l, cases)).filter((h) => cardKey(h) === key);
    return { people: looks[i].people, tables: otherTables(same, reg.id), own: ownHere(same, reg.id), ...(early && { early: true as const }) };
  });
}
