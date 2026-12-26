// What an organizer reads about what their hall is missing, and what an invited vendor reads about why. Pure text. Every number was counted
// in src/lib/data/hall-gaps.ts, by kind of card, and only from three people up.
import { cardinal } from "@/lib/what-now/numbers";
import { kindCards } from "@/lib/tables/words";
import type { Hall } from "@/lib/tables/hall";

const num = (n: number) => n.toLocaleString("en-US");
type Phase = "upcoming" | "live" | "past";
/** "slab" or "raw" when at least three people, and most of them, asked for that. */
export type GapForm = "" | "slab" | "raw";

const STEPS = [3, 5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000];
/** People are only ever counted in these steps: the number does not move when one more person says that they are coming. 0 when they are too few. */
export const step = (n: number): number => STEPS.findLast((s) => s <= n) ?? 0;
/** "at least five people". */
export const atLeast = (n: number) => `at least ${n <= 10 ? cardinal(n) : num(n)} people`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export interface GapWhat { kind: string; form: GapForm }
/** "graded Pokémon cards from 1999 to 2003", inside a sentence. */
export const gapCards = ({ kind, form }: GapWhat) => `${form === "slab" ? "graded " : form === "raw" ? "ungraded " : ""}${kindCards(kind)}`;
export const gapTitle = (g: GapWhat) => cap(gapCards(g));

export interface GapCount extends GapWhat {
  /** People coming, from want lists and sets. */
  coming: number;
  /** People who searched this show. The two may be the same people, so they are never added up. */
  asked: number;
  /** People who searched the show before it by the same organizer. */
  before: number;
  /** Tables here that list some of the kind. */
  tables: number;
}

/** Up to two sentences: who is after it. Never "nobody has it". */
export function gapLines(g: GapCount, phase: Phase, before: string): string[] {
  const past = phase === "past", out: string[] = [];
  if (g.coming && g.coming >= g.asked) out.push(past ? `${cap(atLeast(g.coming))} who said they were coming had cards like these on their lists, and no table listed the ones they want.` : `${cap(atLeast(g.coming))} who are coming want cards like these, and no table has listed the ones they want.`);
  else if (g.asked) out.push(past ? `${cap(atLeast(g.asked))} searched for cards like these here and did not find what they were after.` : `${cap(atLeast(g.asked))} searched this show for cards like these and did not find what they were after.`);
  if (g.before && before) out.push(`At ${before}, ${atLeast(g.before)} searched for some and did not find them.`);
  return out;
}
export function tablesLine(g: Pick<GapCount, "tables">, phase: Phase): string {
  const past = phase === "past", n = g.tables;
  if (!n) return past ? "No table listed any of this kind." : "No table has listed any of this kind yet.";
  return `${n > 10 ? num(n) : cap(cardinal(n))} ${n === 1 ? "table" : "tables"} ${past ? "listed" : n === 1 ? "lists" : "list"} others of this kind.`;
}

/** A gap may be a table that is not on ShowSwap: said before the first one. */
export function hallShare(h: Hall, phase: Phase): string {
  const past = phase === "past", so = past ? "a gap below may have been on one of the others" : "a gap below may be on one of the others";
  if (h.tables > 0 && h.joined >= h.tables) return `Every table ${past ? "had" : "has"} cards on ShowSwap, though maybe not all of their cards.`;
  const here = Math.max(h.joined, h.here ?? 0), are = past ? (here > 1 ? "were" : "was") : here > 1 ? "are" : "is";
  if (h.tables > here) return `${here ? num(here) : "None"} of about ${num(h.tables)} tables ${are} on ShowSwap, so ${so}.`;
  if (h.tables > 0) return `Every table ${past ? "was" : "is"} on ShowSwap, though not each with its cards.`;
  const n = here ? `${num(here)} ${here === 1 ? "table" : "tables"}` : "No table";
  return `${n} ${are} on ShowSwap. If your hall ${past ? "had" : "has"} more tables than that, ${so}.`;
}

/** Why a vendor is asked, as it was on the day. Kept with the invitation. */
export interface Why extends GapWhat {
  people: number;
  from: "coming" | "asked" | "before";
  /** The show those people searched, when it was the one before. */
  before: string;
  /** How many such cards this vendor showed, and where. All of it was public. */
  cards: number;
  seen: string;
}
export function whyLines(w: Why, show: string): [people: string, you: string] {
  const what = gapCards(w), who = cap(atLeast(w.people));
  return [
    w.from === "coming" ? `${who} coming to ${show} want ${what}, and no table there has listed the ones they want.`
      : w.from === "asked" ? `${who} searched ${show} for ${what} and did not find what they were after.`
        : `${who} searched for ${what} at ${w.before}, the show before it, and did not find what they were after.`,
    `You showed ${num(w.cards)} cards of that kind at ${w.seen}.`,
  ];
}
