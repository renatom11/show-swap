// "What are these cards?" A sheet of old cards never says "baseball", and people who look at Baseball then never see the table. The sport is
// taken from cards with the same name that do say one, only when all of them agree, and always shown before it is saved.
import { getDb } from "@/lib/db";
import { isSport } from "@/lib/boxes/sets";
import { norm } from "@/lib/pricing/cardtext";
import { MAKERS } from "@/lib/tables/line";
import { whoOf } from "@/lib/taste/traits";
import type { Card } from "@/lib/types";
import { updateCard } from "./cards";
import { NotAllowedError, ValidationError } from "./errors";
import { MARKED_GONE } from "./handed";
import { shownWith } from "./shown";
import { assertActive } from "./standing";
import { tx } from "./util";

const NO_NAME = /\b(?:packs?|box(?:es)?|bags?|lots?|sets?|cards?|checklist)\b/i;
/** The people on a card: "Trammell/Molitor" are two. */
const whoOn = (name: string) => (NO_NAME.test(name) ? [] : name.split(/\s*[/&]\s*|\s+and\s+/i).map((n) => whoOf(n.replace(/\s[-–—]\s.*$/, ""), true)?.key ?? "").filter((k) => k.length > 2));

/** The one sport that every card with this name is from: their own cards first, then those in cases. "" when nobody has one, or they do not agree. */
export function sportGuesser(userId: number): (name: string) => string {
  const own = (getDb().prepare("SELECT DISTINCT name, category FROM cards WHERE owner_id = ? AND category <> ''").all(userId) as { name: string; category: string }[]).map((c) => ({ words: norm(c.name).split(" "), category: c.category }));
  // Not what somebody else said of a whole pasted list with one tap: one Bobby Orr among their baseball cards would make him a baseball player for everybody.
  const cases = getDb().prepare("SELECT DISTINCT c.name, c.category FROM cards c WHERE c.id IN (SELECT value FROM json_each(?)) AND c.category <> '' AND NOT EXISTS (SELECT 1 FROM list_lines l WHERE l.card_id = c.id)"), known = new Map<string, string>();
  const one = (cards: { words: string[]; category: string }[], who: string) => {
    const all = who.split(" "), found = new Map(cards.filter((c) => all.every((w) => c.words.includes(w))).map((c) => [norm(c.category), c.category.trim()]));
    return found.size === 0 ? null : found.size === 1 && [...found.values()].every((c) => isSport(c) && norm(c) !== "non sport") ? [...found.values()][0] : "";
  };
  const of = (who: string) => {
    let sport = known.get(who);
    if (sport === undefined) known.set(who, (sport = one(own, who) ?? one((cases.all(JSON.stringify(shownWith([who]))) as { name: string; category: string }[]).map((c) => ({ words: norm(c.name).split(" "), category: c.category })), who) ?? ""));
    return sport;
  };
  return (name) => { const sports = new Set(whoOn(name).map(of)); return sports.size === 1 ? [...sports][0] : ""; };
}

/** Old cards, or cards of somebody who makes them of athletes. What a game's card has not said is another matter. */
const NO_SPORT = (c: Pick<Card, "set_name" | "year">) => MAKERS.test(c.set_name) || (c.year !== null && c.year < 1993);
/** Cards in a case that nobody finds by sport. */
export const withoutSport = (regId: number, userId: number): Card[] =>
  (getDb().prepare(`SELECT c.* FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? AND c.owner_id = ? AND trim(c.category) = '' AND c.quantity > 0 AND sc.status IN ('available','reserved') AND NOT ${MARKED_GONE("c")} ORDER BY c.name, c.id`).all(regId, userId) as Card[]).filter(NO_SPORT);

/** What the vendor said, by card. One that has a sport already keeps it. Returns how many got one. */
export function saySports(userId: number, said: ReadonlyMap<number, string>): number {
  assertActive(userId);
  return tx(() => {
    let n = 0;
    const own = getDb().prepare("SELECT 1 FROM cards WHERE id = ? AND owner_id = ? AND trim(category) = ''");
    for (const [id, sport] of said) {
      if (!sport.trim() || !own.get(id, userId)) continue;
      try { updateCard(userId, id, { category: sport.trim().slice(0, 40) }); n++; } catch (e) { if (!(e instanceof ValidationError || e instanceof NotAllowedError)) throw e; } // in somebody else's case just now
    }
    return n;
  });
}
