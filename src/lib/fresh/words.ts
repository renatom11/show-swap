// How it is said that something is new. Never where it came from, and never that somebody was somewhere to anybody but them.
import type { Since } from "@/lib/data";

const and = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`);

/** Why the walk goes back to a booth. `theirs`: the names of the new cards there that are on their list. */
export function whyBack({ when, cards }: Pick<Since, "when" | "cards">, theirs: readonly string[]): string {
  const was = `You were here ${when}.`;
  if (cards.length === 1) return `${was} ${theirs[0]} came in after that.`;
  return `${was} Since then: ${cards.length} new cards, ${theirs.length === 1 ? "one of them for you" : theirs.length === cards.length ? "all for you" : `${theirs.length} of them for you`} (${and(theirs)}).`;
}
/** At a booth that is done: news, and no reason to go back. */
export const newSince = ({ when, cards }: Pick<Since, "when" | "cards">): string => `${cards.length} new ${cards.length === 1 ? "card" : "cards"} since you were here ${when}`;
