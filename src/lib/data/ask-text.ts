// Turning what a stranger types in a search box into a question worth counting, or into nothing at all.
// Pure text: the ask log (asks.ts) stores only what comes out of here.
import { properWords } from "@/lib/search/meaning";
import { POLITE } from "@/lib/search/spoken";
import { normalizeText } from "./util";
import { isVagueWant } from "./wants";

/** Longer than any card is ever searched by; longer text is a message, not a search. */
export const MAX_ASK_LENGTH = 60;
const MAX_ASK_WORDS = 8;
/** A search looks at this many words (tokenize). */
const MOST_SEARCHED = 10;

const words = (s: string) => new Set(s.split(" "));

/** Also dropped when grouping: "charizard base set" and "pokemon charizard base" are the same question. */
const SAME_ANYWAY = words("set tcg pokemon single singles");
// Maps: "constructor" is in every plain object.
const SAME_AS = new Map(Object.entries({
  first: "1st", holographic: "holo", hologram: "holo", holofoil: "holo", autograph: "auto", autographed: "auto", ed: "edition",
}));

/** The same for counting, and left as typed for reading. */
const SAME_KEY = new Map(Object.entries({ rc: "rookie", rcs: "rookie", rookies: "rookie" }));

/** Questions about the building. */
const VENUE = words("wifi password bathroom bathrooms restroom restrooms toilet toilets parking atm ticket tickets entrance exit hours directions refund");

/** Whole words only, so real names that contain them stay. Not every bad word: the ones nobody should meet on a vendor's screen. */
const ABUSE = words(
  "fuck fucks fucking fucked fucker fuckers motherfucker motherfuckers shit shitty bullshit bitch bitches cunt cunts asshole assholes " +
    "whore whores slut sluts nigger niggers nigga niggas faggot faggots fag fags retard retards retarded kike kikes spic spics chink chinks " +
    "tranny trannies wetback wetbacks gook gooks porn porno pornhub xxx nude nudes naked penis vagina pussy pussies blowjob dildo cum " +
    "rape rapist raped pedo pedophile paedophile nazi nazis hitler kkk kys suicide scammer scammers thief",
);

const URL_LIKE = /:\/\/|\bwww\.|\b[a-z0-9-]+\.(com|net|org|io|co|gg|me|ly|app|shop|store|info|biz|ru|xyz|link|site|online)\b/i;
/** Seven digits in a row (a phone or a cert number), or a phone number written in groups. */
const PHONE_LIKE = /\d{7}|\+\d[\d\s().-]{7,}|\(?\b\d{3}\)?[\s.-]*\d{3}[\s.-]+\d{4}\b/;

export interface Ask {
  /** Same for every way of asking the same thing: words sorted, filler gone. Also a search query in its own right. */
  key: string;
  /** The words that count, in the order they were typed. */
  words: string;
}

/** Contact details or abuse, for a short line that everybody will read. */
export const unfitWords = (text: string): boolean =>
  text.includes("@") || URL_LIKE.test(text) || PHONE_LIKE.test(text) || normalizeText(text).split(" ").some((t) => ABUSE.has(t));

/** Null when the text is not a question about a card: too long, too vague, contact details, abuse, or about the venue. */
export function parseAsk(raw: string): Ask | null {
  const q = String(raw ?? "").trim();
  if (!q || q.length > MAX_ASK_LENGTH || q.includes("@") || URL_LIKE.test(q) || PHONE_LIKE.test(q)) return null;
  const typed = normalizeText(q).split(" ").filter(Boolean);
  if (typed.length > MAX_ASK_WORDS || typed.some((t) => ABUSE.has(t) || VENUE.has(t))) return null;
  const kept = typed
    // "psa10" is "psa 10".
    .flatMap((t) => /^(psa|bgs|cgc|sgc)(\d+(?:\.\d+)?)$/.exec(t)?.slice(1) ?? [SAME_AS.get(t) ?? t])
    .filter((t) => !POLITE.has(t) && !SAME_ANYWAY.has(t));
  // "zard", "リザードン" and "charizard" are one question, by its proper name. Too many words to be searched for stay as typed.
  const proper = [...new Set(properWords(kept))];
  const unique = proper.length > MOST_SEARCHED ? [...new Set(kept)] : proper;
  const text = unique.join(" ");
  if (!text || isVagueWant(text)) return null;
  return { key: [...new Set(unique.map((t) => SAME_KEY.get(t) ?? t))].sort().join(" "), words: text };
}

/** The search text without "looking for", "please", "card": words a search would hunt for on the card itself, in vain. */
export function withoutPoliteWords(q: string): string {
  const kept = q.split(/\s+/).filter((w) => !POLITE.has(normalizeText(w)));
  return kept.join(" ") || q.trim();
}

export { properLabel as askLabel } from "@/lib/search/label";
