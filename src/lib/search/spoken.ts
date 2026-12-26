// A question as it is said across a table, cut down to the words that are on a card. Used by the ask log, and by a vendor's phone
// before it searches: nobody deletes "do you have" while somebody is waiting. No database in sight.
import { normalizeText } from "@/lib/db/text";

const words = (s: string) => s.split(" ");

/** Said to a person, not printed on a card. */
export const POLITE: ReadonlySet<string> = new Set(words(
  "a an and any anybody anyone the of for or in with my me i im you your u do does did got have has is are there looking need want " +
    "wants find buy buying sell selling trade trading some please pls thanks card cards",
));
/** More of the same, from talking instead of typing. Not "one": One Piece is a game. */
export const SAID: ReadonlySet<string> = new Set(words("from hi hey hello guys yall can could would by chance happen to it that this maybe um uh here today booth table"));

/** "Do you guys have the Lugia from Neo Genesis?" -> "Lugia Neo Genesis". The whole text when nothing else is left of it. */
export function askedFor(text: string): string {
  const kept = text.trim().split(/\s+/).filter((w, i, all) => {
    const plain = normalizeText(w);
    // "A mint one of Griffey", "a graded one". One Piece is a game.
    if (/^ones?$/.test(plain) && i > 0 && (i === all.length - 1 || normalizeText(all[i + 1]) === "of")) return false;
    // "Bins 10 to 13" is no small talk.
    return plain && ((plain === "to" && /\d$/.test(all[i - 1] ?? "") && /^\d/.test(all[i + 1] ?? "")) || !POLITE.has(plain) && !SAID.has(plain));
  });
  return (kept.join(" ").replace(/[?!.,]+$/, "") || text.trim()).slice(0, 100);
}

const KIND_WORDS = new Set(words("hockey football baseball basketball soccer pokemon pokémon magic mtg yugioh lorcana nhl nba nfl mlb sports"));
/**
 * "Any hockey?", "pokemon cards": the word, when it asks for a whole kind and for nothing else. A card is found by it when its vendor said which kind it
 * is, and a list of one's own often does not: so no page may say that nobody has any. "" for every other search.
 */
export function kindAsked(q: string): string {
  const said = normalizeText(askedFor(q)).split(" ").filter((w) => !POLITE.has(w) && !SAID.has(w));
  return said.length === 1 && KIND_WORDS.has(said[0]) ? said[0] : "";
}
