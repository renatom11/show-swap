// What a table that is not on ShowSwap is told, on a visitor's phone and on a printed slip. Every number here was counted somewhere (src/lib/data/knock.ts); without enough people there is none.
import { cardinal } from "@/lib/what-now/numbers";
import { kindLabel } from "@/lib/sell/kinds";

const num = (n: number) => n.toLocaleString("en-US");

const SAID: Record<string, string> = {
  "pokemon:old": "Pokémon cards from 1999 to 2003", "pokemon:mid": "Pokémon cards from EX to XY", "pokemon:new": "Pokémon cards from Sun & Moon to now", "pokemon:jp": "Japanese Pokémon cards",
  "sport:old": "sports cards from before 1980", "non sport": "non-sport cards",
};
const SPORTS = new Set(["football", "basketball", "baseball", "hockey", "soccer", "racing", "wrestling"]);
/** A kind of card (src/lib/sell/kinds.ts) inside a sentence. */
export const kindCards = (kind: string): string => SAID[kind] ?? `${SPORTS.has(kind) ? kind : kindLabel(kind)} cards`;

/** People who looked for this kind and found nothing. `today`: how many of them today, 0 when that is too few to say. */
export interface Unanswered { kind: string; people: number; today: number }

const COUNT = ["eleven", "twelve"];
/** At the start of a sentence: in words up to twelve. */
export const people = (n: number): string => {
  const w = n > 12 ? num(n) : (COUNT[n - 11] ?? cardinal(n));
  return `${w[0].toUpperCase()}${w.slice(1)} people`;
};
/** The one true sentence for somebody behind a table. Without enough people it has no number in it. `card`: the card itself, where the reader may know it. */
export function knockLine(u: (Unanswered & { card?: string }) | null, phase: "upcoming" | "live"): string {
  if (!u || u.people < 3) return "Visitors look up a card on ShowSwap and walk to the table that has it.";
  const what = u.card ? `“${u.card}”` : kindCards(u.kind);
  if (phase === "upcoming") return `${people(u.people)} looked for ${what} at this show already, and no table on ShowSwap has listed what they want.`;
  return `${people(u.today || u.people)} looked for ${what} at this show${u.today ? " today" : ""}, and no table on ShowSwap has what they want.`;
}

/** The same to one line of the organizer's list, after "Booth S6, Slab City Hobby. Is that you?" (src/lib/paper-list). The link follows. */
export const inviteRest = (p: { show: string; when: string; most: (Unanswered & { card?: string }) | null; phase: "upcoming" | "live" }): string =>
  `This is about your table at ${p.show}, ${p.when}. ${knockLine(p.most, p.phase)} List ten cards in three minutes, and people find your booth:`;
/** What an organizer sends to a vendor who is not here yet. `when`: "Jan 9, 2027". */
export const inviteText = (p: { show: string; when: string; most: (Unanswered & { card?: string }) | null; phase: "upcoming" | "live"; url: string }): string =>
  `Do you have a table at ${p.show}, ${p.when}? ${knockLine(p.most, p.phase)} List ten cards in three minutes, and people find your booth: ${p.url}`;
