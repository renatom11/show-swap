// What is said about a hall where only some of the tables are on ShowSwap, wherever a search finds nothing or a case is counted. Pure text
// and light: the pages, the alerts and the copy of a show on the phone all say it the same way.
import { cardinal } from "@/lib/what-now/numbers";
import { NO_CARDS, NO_CARDS_LINE } from "./none";

const num = (n: number) => n.toLocaleString("en-US");
/** "10 cards", or for a case that says it lists only part: "10 cards shown, more at the table". A table that has none says that, and never a zero. */
export const cardsShown = (n: number, partial: unknown): string => !n && partial === NO_CARDS ? NO_CARDS_LINE : `${num(n)} ${n === 1 ? "card" : "cards"}${partial && n > 0 ? " shown, more at the table" : ""}`;

/** `joined`: tables with at least one card in their case. `here`: all that are on ShowSwap, with cards or not; the same as `joined` when missing. `tables`: in the hall, 0 when nobody said. */
export interface Hall { joined: number; here?: number; tables: number }
const hereOf = (h: Hall) => Math.max(h.joined, h.here ?? 0);
type Phase = "upcoming" | "live" | "past";

/** With fewer on ShowSwap than this, their number is never the large one of a picture: it would make a full hall look empty. */
export const MANY_TABLES = 10;
/** `tables`: what the organizer said, 0 when they did not. `vendors`: all that are on ShowSwap, a table without cards too. */
export interface HallCount { tables: number; vendors: number; cards: number; phase: Phase }
/**
 * How large a show is, in the parts every page, picture, text and screen puts together: the organizer's number first, and it stays "about", then
 * how many of the tables are on ShowSwap. "" for what is not known. Once that many have joined, their number is the better one.
 */
export function counted({ tables, vendors, cards, phase }: HallCount): { hall: string; here: string; cards: string } {
  const hall = tables > vendors ? `About ${num(tables)} ${tables === 1 ? "table" : "tables"}` : "", past = phase === "past";
  return {
    hall,
    here: !hall ? (vendors ? `${num(vendors)} ${vendors === 1 ? "vendor" : "vendors"}` : "")
      : !vendors ? (past ? "none was on ShowSwap" : "none on ShowSwap yet") : `${num(vendors)} ${past ? (vendors === 1 ? "was " : "were ") : ""}on ShowSwap${phase === "upcoming" ? " so far" : ""}`,
    cards: cards ? `${num(cards)} ${cards === 1 ? "card" : "cards"}` : "",
  };
}
/** Some of the tables have not told us: "not here" would be a guess. From nine in ten on they have, and a hall nobody has counted may hold any number. */
export const isPartial = (h: Hall) => !h.tables || h.joined * 10 < h.tables * 9;
/** Under the name of a show, over its map and on the big board: "About 35 tables · 2 on ShowSwap so far · 3 cards", or "2 vendors · 3 cards". Never a zero. */
export function standingLine(c: HallCount): string {
  const { hall, here, cards } = counted(c), past = c.phase === "past";
  if (!c.vendors) return hall ? `${hall} · ${here}` : past ? "No table listed its cards" : "No table has listed its cards yet";
  return `${hall && `${hall} · `}${here}${cards ? ` · ${cards}` : ", no cards listed"}`;
}
/** The same as sentences, for a text to send and for what a link shows. "" when there is nothing to count. `left`: what is said after the cards. */
export function standingWords(c: HallCount, left = ""): string {
  const { hall, here, cards } = counted(c), one = c.vendors === 1, past = c.phase === "past";
  if (!c.vendors) return hall && `${hall}.`;
  const on = hall ? here : `${here} ${past ? (one ? "was " : "were ") : one ? "is " : "are "}on ShowSwap${c.phase === "upcoming" ? " so far" : ""}`;
  return `${hall && `${hall}. `}${hall && !past ? on.replace(" on ", one ? " is on " : " are on ") : on}${cards && `, with ${cards}${left}`}.`;
}
/** They have all joined, as far as anybody can tell. */
export const isFull = (h: Hall) => h.tables > 0 && h.joined >= h.tables;

/**
 * Next to a search that found nothing: how much of the hall was searched. "8 of about 150 tables are on ShowSwap, so it may well be here."
 */
export function hallLine(h: Hall, phase: Phase): string {
  const here = hereOf(h), past = phase === "past", are = past ? (here === 1 ? "was" : "were") : here === 1 ? "is" : "are";
  if ((h.tables > 0 && here >= h.tables) || (!here && !h.tables)) {
    return past ? "Not every vendor listed every card." : phase === "live" ? "Not every vendor lists every card, so it is still worth asking at the tables." : "Vendors add cards right up to the show.";
  }
  if (!h.tables) {
    const n = `${num(here)} ${here === 1 ? "table" : "tables"} ${are} on ShowSwap${phase === "upcoming" ? " so far" : ""}`;
    return past ? `${n}. Others may have had it.` : phase === "live" ? `${n}. Others may have it, so it is worth asking.` : `${n}. Others may bring it.`;
  }
  const n = `${here ? num(here) : "None"} of about ${num(h.tables)} tables ${are} on ShowSwap${phase === "upcoming" ? " so far" : ""}`;
  const few = h.joined * 2 < h.tables;
  if (past) return `${n}, so ${few ? "it may well have been there" : "one of the others may have had it"}.`;
  if (phase === "live") return `${n}, so ${few ? "it may well be here" : "one of the others may have it"}.`;
  return `${n}, so ${few ? "it may well turn up" : "one of the others may bring it"}.`;
}

/** How the name of a shop ends. Not "cards": "Mewtwo cards" is no vendor. */
const SHOP = /\s(?:hobby|hobbies|collectibles?|collectables?|memorabilia|breaks|sports ?cards|shop|store|cards? co(?:mpany)?)$/i, ANY = /^(?:(?:the|a|any|card|hobby|sports?|trading|pokemon|vintage|old|used|local|good|best|rare|cheap|shop|store|cards|collectibles?|memorabilia|breaks) ?)+$/i;
const AFTER = /(?:\s+(?:ii|iii|2|north|south|east|west|of \p{L}+|(?:&|and) sons?|llc|inc))+$/iu;
/** Somebody looks for a vendor and not for a card, as far as the words say. Asked only when no card, vendor or place was found, and never compared with any list. */
export function isShopName(q: string): boolean {
  const said = q.trim().replace(/[.!?]+$/, "").replace(AFTER, "");
  return said.length <= 60 && SHOP.test(said) && !ANY.test(said) && !/\d\d/.test(said) && !/^(?:find|show|where|who|what|do|does|is|are|i|looking)\b/i.test(said);
}
/** A name that is not here: nothing about whether that vendor comes, because nobody asked them. `h`: 0 tables when not said. */
export function notHereLine(h: Hall, phase: Phase): string {
  const past = phase === "past", here = hereOf(h), are = past ? (here === 1 ? "was" : "were") : here === 1 ? "is" : "are", ask = past ? "" : phase === "live" ? " Ask at the entrance." : " Ask the organizer.";
  if (here >= h.tables) return `Not every table of this show ${past ? "was" : "is"} here, so ${past ? "it may have been in the hall" : phase === "live" ? "it may well be in the hall" : "it may well come"}.${ask}`;
  return `${here ? num(here) : "None"} of about ${num(h.tables)} tables ${are}, so ${past ? "it may well have been in the hall" : phase === "live" ? "it may well be in the hall" : "it may well come"}.${ask}`;
}

/** After the first cards: how many of them people looked for here today. "" for none. `total`: how many there are. */
export function lookedForLine(n: number, total: number): string {
  if (n <= 0) return "";
  if (total === 1) return "People here looked for it today.";
  const w = n > 10 ? num(n) : cardinal(n);
  return `${w[0].toUpperCase()}${w.slice(1)} of these ${n === 1 ? "was" : "were"} looked for here today.`;
}
