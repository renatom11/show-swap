// What a phone says about the people at the table. Names as they were typed, never a "he" or "she", and nothing about anybody that is
// not in the cards they brought: what they want is only ever said about a card of the reader's own.
import type { Common, Gets } from "./reasons";
import { shortName } from "./reasons";

type Named = { name: string };
const listed = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`);
const short = (cards: readonly { card: Named }[]) => listed([...new Set(cards.map((c) => shortName(c.card.name)))]);

export interface Between { mine?: Gets; theirs?: Gets; common?: Common }

/** "has the Umbreon VMAX you want, and wants your Gengar" */
export function reason({ mine, theirs, common }: Between): string {
  const parts: string[] = [];
  if (mine?.want.length) parts.push(`has the ${short(mine.want)} you want`);
  else if (mine?.hole.length) parts.push(`has the ${short(mine.hole)} you need for ${mine.hole[0].set}`);
  if (theirs?.want.length) parts.push(`wants your ${short(theirs.want)}`);
  else if (theirs?.hole.length) parts.push(`needs your ${short(theirs.hole)} for a set`);
  if (parts.length) return parts.join(", and ");
  if (mine?.near.length) return `brought ${short(mine.near)}, close to your want “${mine.near[0].want.query}”`;
  if (theirs?.near.length) return `wants something close to your ${short(theirs.near)}`;
  if (common?.kind === "name") return `also brought ${common.label} cards`;
  if (common?.kind === "set") return `also brought cards from ${common.label}`;
  if (common) return `also brought ${common.label} cards`;
  return "";
}

/** "Start with Marcus, who has the Umbreon VMAX you want, and wants your Gengar." */
export function startWith(name: string, between: Between, metBefore = false): string {
  const why = reason(between);
  if (!why) return `Nothing on your lists matches at this table. Ask ${name} to see the binder.`;
  return `${metBefore ? "Go back to" : "Start with"} ${name}, who ${why}.`;
}
/** "Saturday, Dec 26" */
export const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
