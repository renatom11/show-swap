// What an answer about a hold or a trade says, in two words and a sign, from the sentence of its alert (src/lib/data/hold-news.ts, trades.ts):
// for a line that has room for several of them. hold-words.test.ts makes every one of those sentences and reads it back.

/** `yes`: the card is kept for them, or the trade is on. */
export interface Sign { yes: boolean; label: "On hold for you" | "Not held" | "Hold ended" | "Trade agreed" | "Trade refused" | "Trade stopped"; card: string }

const YES = /^.+? is holding (.+?) for you(?: after all)?: /, AND_NOT = / They can’t hold (.+)\.$/;
const AGREED = /^.+? said yes to your trade for (.+)\. Meet at (.+)\.$/;
const ROUND = /^Everyone is in for the trade at .+?\.(?: Meet at (?:(booth [^,]+), )?.+?\.| They come to (your table) at .+?\.)? Bring your .+; you leave with (.+)\.$/;
const NO: [RegExp, Sign["label"]][] = [
  [/^.+? can’t hold (.+) for you: /, "Not held"], [/^.+? was holding (.+) for you at .*your hold has ended\./, "Hold ended"],
  [/^You asked .+? to hold (.+) at .*nobody is holding it for you\./, "Not held"], [/^.+? said no to your trade for (.+)\.$/, "Trade refused"], /* "called off": alerts from before the easier word. */ [/^.+? (?:stopped|called off) your trade for (.+)\.$/, "Trade stopped"],
];
/** One, or two for an answer that is both. [] for anything else. */
export function signsOf(text: string): Sign[] {
  const yes = YES.exec(text), not = yes && AND_NOT.exec(text);
  if (yes) return [{ yes: true, label: "On hold for you", card: yes[1] }, ...(not ? [{ yes: false, label: "Not held", card: not[1] } as const] : [])];
  const deal = AGREED.exec(text);
  if (deal) return [{ yes: true, label: "Trade agreed", card: `${deal[1]}, ${deal[2]}` }];
  const round = ROUND.exec(text), at = round && (round[1] ?? round[2]);
  if (round) return [{ yes: true, label: "Trade agreed", card: `${round[3]}${at ? `, ${at}` : ""}` }];
  for (const [is, label] of NO) { const m = is.exec(text); if (m) return [{ yes: false, label, card: m[1] }]; }
  return [];
}
