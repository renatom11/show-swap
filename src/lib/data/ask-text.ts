// Turning what a stranger types in a search box into a question worth counting, or into nothing at all.
// Pure text: the ask log (asks.ts) stores only what comes out of here.
import { normalizeText } from "./util";
import { isVagueWant } from "./wants";

/** Longer than any card is ever searched by; longer text is a message, not a search. */
export const MAX_ASK_LENGTH = 60;
const MAX_ASK_WORDS = 8;

const words = (s: string) => new Set(s.split(" "));

/** Said to a person, not printed on a card. */
const POLITE = words(
  "a an and any anybody anyone the of for or in with my me i im you your u do does did got have has is are there looking need want " +
    "wants find buy buying sell selling trade trading some please pls thanks card cards",
);
/** Also dropped when grouping: "charizard base set" and "pokemon charizard base" are the same question. */
const SAME_ANYWAY = words("set tcg pokemon single singles");
const SAME_AS: Record<string, string> = {
  first: "1st", holographic: "holo", hologram: "holo", holofoil: "holo", autograph: "auto", autographed: "auto", ed: "edition",
};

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

/** Null when the text is not a question about a card: too long, too vague, contact details, abuse, or about the venue. */
export function parseAsk(raw: string): Ask | null {
  const q = String(raw ?? "").trim();
  if (!q || q.length > MAX_ASK_LENGTH || q.includes("@") || URL_LIKE.test(q) || PHONE_LIKE.test(q)) return null;
  const typed = normalizeText(q).split(" ").filter(Boolean);
  if (typed.length > MAX_ASK_WORDS || typed.some((t) => ABUSE.has(t) || VENUE.has(t))) return null;
  const kept = typed
    // "psa10" is "psa 10".
    .flatMap((t) => /^(psa|bgs|cgc|sgc)(\d+(?:\.\d+)?)$/.exec(t)?.slice(1) ?? [SAME_AS[t] ?? t])
    .filter((t) => !POLITE.has(t) && !SAME_ANYWAY.has(t));
  const unique = [...new Set(kept)];
  const text = unique.join(" ");
  if (!text || isVagueWant(text)) return null;
  return { key: [...unique].sort().join(" "), words: text };
}

/** The search text without "looking for", "please", "card": words a search would hunt for on the card itself, in vain. */
export function withoutPoliteWords(q: string): string {
  const kept = q.split(/\s+/).filter((w) => !POLITE.has(normalizeText(w)));
  return kept.join(" ") || q.trim();
}

const UPPER = words("psa bgs cgc sgc nm lp mp vmax vstar gx rc sp xrc");
/** "charizard base 4 102 psa 9" -> "Charizard Base 4/102 PSA 9". */
export function askLabel(typed: string): string {
  return typed
    .split(" ")
    .map((w) => (UPPER.has(w) ? w.toUpperCase() : w === "ex" ? w : w.charAt(0).toUpperCase() + w.slice(1).replace(/^c[a-z]/, (c) => (/^mc[a-z]{3}/.test(w) ? c.charAt(0) + c.charAt(1).toUpperCase() : c))))
    .join(" ")
    .replace(/\b(\d{1,3}) (\d{2,3})\b/g, "$1/$2");
}
