// "Your day at the show": what one person really did at one show, or on one day of it, as plain data. src/lib/data/day.ts gathers it,
// ./words.ts puts it in words and src/lib/day-art draws it. Everything in here may end up on a picture somebody posts, so nothing
// that must not be there has a field for it: no amounts, no values, nobody's name but a vendor's with a public table.
import type { FloorMap } from "@/lib/floormap";
import type { Cell } from "@/lib/route";
import type { StampSubject } from "@/lib/stamp-art";

/** How a card came home. table: by the code on the vendor's phone. */
export type Via = "table" | "hold" | "trade" | "loop" | "lot";

export interface DayCard extends StampSubject {
  /** For the ticks. Says nothing outside this person's own page. */
  id: string;
  via: Via;
  /** The vendor, by the name on their case. "" when it was somebody without a table, or a table that is not public any more. */
  from: string;
  booth: string;
  /** A loop or a shared lot: how many people it took, this one included. */
  people: number;
  /** A trade of one card for one: the name of theirs that went. */
  gave: string;
  /** They had asked for it, saved it or listed it before they got to their first booth that day. */
  came_for: boolean;
}
/** A card that is not for sale and that they stood in front of. */
export interface DayStamp extends StampSubject { id: string; from: string; booth: string; came_for: boolean; /** The postmark: "Dec 23" and "2026". */ day: string; seen_year: string }
export interface DayStop {
  /** As people say it: "A12". "" when the vendor has none. */
  booth: string;
  name: string;
  /** Where the booth is on the map. Null: not on it. */
  at: Cell | null;
}
/** One day's line through the hall. `cells` is empty when there is no map, or none of the booths are on it. */
export interface DayWalk { stops: DayStop[]; cells: Cell[] }
/** A set they are building that has more pockets filled than before. `cards` are the ids that filled them. */
export interface DaySet { id: string; name: string; from: number; to: number; total: number | null; cards: string[] }
/** A card they looked at for somebody who could not be there. That somebody is nobody we may name, so there is no field for it. */
export interface DayLook { id: string; name: string; booth: string }

export interface DayShow { name: string; /** "Sat, Dec 26, 2026", or the range for a whole show. */ when: string }

interface Common {
  show: DayShow;
  hall: Pick<FloorMap, "cols" | "rows" | "booths" | "landmarks"> | null;
  /** How many shows ShowSwap knows of, this one included. */
  nth: number;
  /** Only when they chose to be named. */
  person: string;
}
export interface WalkFacts extends Common {
  side: "walk";
  cards: DayCard[]; stamps: DayStamp[]; walks: DayWalk[]; sets: DaySet[]; looks: DayLook[];
}
/** The same day from behind the table. */
export interface TableFacts extends Common {
  side: "table";
  booth: string;
  at: Cell | null;
  /** Cards on the table that day. */
  cards: number;
  /** Different people known to have been at the table, or 0 when that is fewer than anybody may be told. */
  people: number;
  /** The card most of them came to see. Same rule. */
  top: (StampSubject & { people: number }) | null;
  /** The card that answered most people's searches of the show. Same rule. */
  searched: (StampSubject & { people: number }) | null;
  /** Cards that went home with somebody else: the first few, and how many in all. */
  went: StampSubject[];
  went_count: number;
}
export type DayFacts = WalkFacts | TableFacts;

/** What the person leaves off. Everything is on unless it is named here, but their own name, which is off unless they turn it on. */
export interface Choices {
  /** "cards", "stamps", "sets", "looks", "line", "vendors", "nth", "people", "searched", "went", or the id of one card or stamp. */
  off: string[];
  me: boolean;
}
export const NO_CHOICES: Choices = { off: [], me: false };
export const GROUPS = ["cards", "stamps", "sets", "looks", "line", "vendors", "nth", "people", "searched", "went"] as const;
export type Group = (typeof GROUPS)[number];
const MAX_OFF = 200;

/** Choices from anywhere (a page, a stored row), or a clean copy with only what they can say. */
export function readChoices(input: unknown): Choices {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const off = Array.isArray(raw.off) ? raw.off.filter((x): x is string => typeof x === "string" && /^[a-z]{1,10}\d{0,15}$/.test(x)) : [];
  return { off: [...new Set(off)].slice(0, MAX_OFF), me: raw.me === true };
}

/**
 * The facts without what they left off. Everything after this (the words, the picture, the public page) only ever sees the result, so
 * a card that was left off cannot come back in a headline, a count or a set.
 */
export function choose(f: DayFacts, c: Choices, name: string): DayFacts {
  const off = new Set(c.off);
  const person = c.me ? plain(name) : "";
  const nth = off.has("nth") ? 0 : f.nth;
  if (f.side === "table") {
    return {
      ...f, nth, person,
      people: off.has("people") ? 0 : f.people, top: off.has("people") ? null : f.top, searched: off.has("searched") ? null : f.searched,
      went: off.has("went") ? [] : f.went, went_count: off.has("went") ? 0 : f.went_count,
    };
  }
  const unnamed = off.has("vendors");
  const seller = <T extends { from: string }>(x: T): T => (unnamed ? { ...x, from: "" } : x);
  const cards = off.has("cards") ? [] : f.cards.filter((x) => !off.has(x.id)).map(seller);
  const kept = new Set(cards.map((x) => x.id));
  return {
    ...f, nth, person, cards,
    stamps: off.has("stamps") ? [] : f.stamps.filter((x) => !off.has(x.id)).map(seller),
    looks: off.has("looks") ? [] : f.looks,
    // "61 to 63" would say that there were two cards they chose not to show.
    sets: off.has("sets") ? [] : f.sets.filter((s) => s.cards.every((id) => kept.has(id))),
    walks: off.has("line") ? [] : unnamed ? f.walks.map((w) => ({ ...w, stops: w.stops.map((s) => ({ ...s, name: "" })) })) : f.walks,
  };
}

/** Is there nothing to make a picture of? */
export function isEmpty(f: DayFacts): boolean {
  return f.side === "table" ? f.cards === 0 && !f.went_count : !f.cards.length && !f.stamps.length && !f.looks.length && !f.walks.some((w) => w.stops.length || w.cells.length);
}

const SIGN = "[$€£¥₹]|\\b(?:usd|eur|gbp|cad|aud)\\b";
const AMOUNT = "\\d[\\d.,]*\\s?k?";
const MONEY = new RegExp(`(?:${SIGN})\\s?${AMOUNT}|${AMOUNT}\\s?(?:(?:${SIGN})|(?:dollars?|bucks|euros?|pounds)\\b)|[$€£¥₹]`, "giu");
/**
 * Words somebody typed (a card, a table, a show), fit for the picture: one line, and without an amount. People do write "Lugia $400"
 * as the name of a card.
 */
export function plain(text: string): string {
  return text.normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(MONEY, " ").replace(/\(\s*\)|\[\s*\]/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:/–—-]+|[\s,;:/–—-]+$/g, "").trim();
}
