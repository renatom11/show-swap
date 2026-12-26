// "Not me, but B07 does": which booths to name when a vendor does not have what somebody asks for, and in which order.
// Pure, because a phone without signal answers from its saved copy of the show with the same rules.
//
// The order is a promise to every vendor in the room, so it is kept simple enough to say in one line next to the list: what can be had
// now, then whose turn it is, then who is nearest. Nothing in it can be moved by tapping: how often others sent somebody counts per
// vendor and not per tap, and a thank-you only counts when the person who is looking gave it.
import { cardGradeLine, cardSetLine } from "@/components/format";
import { backWords } from "@/lib/away";
import type { FloorMap } from "@/lib/floormap";
import { isGone, isHere, meantInPocket, nearInPocket, searchPocket } from "@/lib/pocket/find";
import type { PocketCard, PocketShow } from "@/lib/pocket/format";
import { bothOf } from "@/lib/search/either";
import { askedFor } from "@/lib/search/spoken";
import { isOnly, surnameIn } from "@/lib/search/surname";
import { waysFrom, type Way } from "@/lib/route/say";
import type { Card, CardLocation, Intent, ShowCardStatus } from "@/lib/types";

/** What somebody would find at the booth. */
export type Chance = "now" | "away" | "lot" | "held" | "see";
const CHANCE: Record<Chance, number> = { now: 0, away: 1, lot: 2, held: 3, see: 4 };

export interface FoundCard { show_card_id: number; name: string; /** Set, number, variant and grade. */ line: string }
export interface OtherBooth {
  show_vendor_id: number;
  vendor: string;
  /** As the vendor typed it. */
  booth: string;
  card: FoundCard;
  /** More of their cards that answer the question. */
  more: number;
  chance: Chance;
  behind: boolean;
  /** "2:15", while nobody is at the table; and who minds it. */
  back: string;
  stand_in: string;
  way: Way | null;
  /** How often this vendor has sent somebody there today, and how many others have. */
  mine: number;
  others: number;
  /** They sent this vendor somebody, who came. */
  thanked: boolean;
}
/** One of the vendor's own cards that is not in this case. */
export interface HomeCard { card_id: number; /** Marked "not for sale". */ keep: boolean; name: string; line: string; /** One of their lists it is on: often the name of a box. */ list: string; /** Where their file says it lies, "Bin 12". */ place?: string; /** Only a note of theirs says so. */ noted?: true }

export interface RoomAnswer {
  q: string;
  /** Nobody has what was typed, and this is about what was probably meant (src/lib/search/correct.ts). */
  meant?: string;
  /** Somebody here with a name like the one that was typed, beside those who have it (nameNear in src/lib/search/correct.ts). */
  near?: string;
  /** Null: not known, the phone has no signal. */
  home: HomeCard[] | null;
  /** How many there are at home in all, when `home` is only the first of them. */
  homeAll?: number;
  /** `home` is about `near`: of the name as typed they have none. */
  homeOf?: string;
  /** It was about a place of their own, "bin 12": all of it is in `home`, and the hall was not asked. */
  own?: true;
  booths: OtherBooth[];
  /** Vendors here who own one that is not at the show. The person can ask them to bring it. */
  apart: OtherBooth[];
  /** One was here and is sold or traded. */
  gone: boolean;
  /** "Seen once, in Novi in November with Vintage Vault." */
  sighting: string;
  /** Nobody has it listed: how much of the hall was searched (src/lib/tables/hall.ts). */
  hall?: string;
}

/** A card in somebody else's case, from the database or from the phone's copy. */
export type RoomCard = Pick<Card, "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade" | "condition"> & {
  show_card_id: number; show_vendor_id: number; vendor_name: string; booth: string; location: CardLocation; status: ShowCardStatus; intent: Intent; lot: number;
};
export interface RoomFacts {
  /** By registration id. */
  away: ReadonlyMap<number, { about: string; stand_in: string }>;
  mine: ReadonlyMap<number, number>;
  others: ReadonlyMap<number, number>;
  thanked: ReadonlySet<number>;
}
export const NO_FACTS: RoomFacts = { away: new Map(), mine: new Map(), others: new Map(), thanked: new Set() };

const chanceOf = (c: RoomCard, away: boolean): Chance => (c.intent === "pc" ? "see" : c.status === "reserved" ? "held" : c.lot ? "lot" : away ? "away" : "now");

/** What decides between two booths, strongest first. */
const KEYS: { by: (b: OtherBooth) => number; why: (first: OtherBooth, next: OtherBooth) => string }[] = [
  {
    by: (b) => CHANCE[b.chance],
    why: (a, b) => ({
      now: "", away: `Nobody is at the table of ${b.vendor} right now, so ${a.vendor} comes first.`, lot: `${b.vendor} has it only together with other cards.`,
      held: `${b.vendor} is holding theirs for somebody.`, see: `${b.vendor} has it to see, not to sell.`,
    })[b.chance],
  },
  { by: (b) => b.mine, why: (a, b) => `Taking turns: you already sent somebody to ${b.vendor} today, so ${a.vendor} comes first.` },
  { by: (b) => b.others, why: (a, b) => `Taking turns: fewer vendors sent people to ${a.vendor} than to ${b.vendor} today.` },
  { by: (b) => Number(!b.thanked), why: (a) => `${a.vendor} sent somebody to you, so they come first.` },
  { by: (b) => b.way?.paces ?? Infinity, why: () => "The nearest one is first. Next time it is somebody else’s turn." },
];
export function inTurn(booths: readonly OtherBooth[]): OtherBooth[] {
  return [...booths].sort((a, b) => {
    for (const k of KEYS) { const [x, y] = [k.by(a), k.by(b)]; if (x !== y) return x < y ? -1 : 1; }
    return a.booth.localeCompare(b.booth, "en", { numeric: true }) || a.show_vendor_id - b.show_vendor_id;
  });
}
/** Why the first is the first. "" when there is nothing to explain. */
export function whyFirst([first, next]: readonly OtherBooth[]): string {
  const k = first && next && KEYS.find((x) => x.by(first) !== x.by(next));
  return k ? k.why(first, next) : next ? "Taking turns: next time it is somebody else’s." : "";
}

/** One line per vendor, with the card of theirs that is easiest to have. */
export function boothsWith(cards: readonly RoomCard[], map: FloorMap | null, from: string, facts: RoomFacts = NO_FACTS): OtherBooth[] {
  const byVendor = Map.groupBy(cards, (c) => c.show_vendor_id);
  const out = [...byVendor.values()].map((theirs): OtherBooth => {
    const away = facts.away.get(theirs[0].show_vendor_id);
    // With somebody minding the table a card can be had: then the row only says who is there.
    const empty = Boolean(away && !away.stand_in);
    const rank = (c: RoomCard) => CHANCE[chanceOf(c, empty)] * 2 + Number(c.location === "behind_case");
    const best = theirs.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    const id = best.show_vendor_id;
    return {
      show_vendor_id: id, vendor: best.vendor_name, booth: best.booth.trim(), more: theirs.length - 1, chance: chanceOf(best, empty), behind: best.location === "behind_case",
      card: { show_card_id: best.show_card_id, name: best.name, line: lineOf(best) },
      back: away?.about ?? "", stand_in: away?.stand_in ?? "", way: null, mine: facts.mine.get(id) ?? 0, others: facts.others.get(id) ?? 0, thanked: facts.thanked.has(id),
    };
  });
  if (map && out.length) {
    const ways = waysFrom(map, from, out.map((b) => b.booth));
    out.forEach((b, i) => { b.way = ways[i]; });
  }
  return inTurn(out);
}
export const lineOf = (c: Parameters<typeof cardSetLine>[0] & Parameters<typeof cardGradeLine>[0]) => [cardSetLine(c), cardGradeLine(c)].filter(Boolean).join(" · ");

/** What the copy on this phone can say. It knows no turns, no breaks, no cards at home and nobody's blocks but the vendor's own (`skip`). */
export function answerFromCopy(show: PocketShow, me: number, q: string, skip: readonly number[] = []): RoomAnswer {
  const said = askedFor(q), all = searchPocket(show, { q: said }), any = all.length ? "" : bothOf(q, { finds: (p) => searchPocket(show, { q: p }).length > 0, meant: (p) => meantInPocket(show, p) });
  const meant = all.length ? null : any ? { q: any, found: true } : meantInPocket(show, said), near = all.length ? nearInPocket(show, said) : "";
  const theirs = (list: readonly PocketCard[]) => list.filter((c) => c.show_vendor_id !== me && !skip.includes(c.show_vendor_id));
  // As whoHasIt: those with the whole name, and else those that say only the surname.
  const whole = theirs(meant?.found ? searchPocket(show, { q: meant.q }) : all), name = whole.some((c) => !isGone(c)) ? null : surnameIn(meant?.found ? meant.q : said, all, true);
  const only = name ? theirs(searchPocket(show, { q: name.rest })).filter((c) => !isGone(c) && isOnly(c, name.surname)) : [], found = only.length ? only : whole;
  const from = show.vendors.find((v) => v.id === me)?.booth ?? "";
  const away = found.filter((c) => !isGone(c) && !isHere(c));
  return {
    q, home: null, booths: boothsWith(found.filter(isHere), show.map, from), apart: boothsWith(away.filter((c) => c.intent !== "pc"), null, from), gone: found.some(isGone), sighting: "",
    ...(meant?.found && { meant: meant.q }), ...(near && { near }),
  };
}

/** What the person hears about the card there, besides the way. */
export function chanceText(b: OtherBooth): string {
  const back = b.back ? `${backWords(b.back)}${b.stand_in ? `, ${b.stand_in} minds the table` : ""}.` : "";
  const card = { now: "", away: "", lot: "Sold together with other cards only.", held: "Held for somebody right now. Ask what happens if they don’t come.", see: "To see, not for sale." }[b.chance];
  return [card, b.behind && b.chance !== "held" ? "It is behind the case: ask for it." : "", back].filter(Boolean).join(" ");
}
