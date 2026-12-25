// How people ask: "where is D09", "Pokemon present for 9 year old, $40", "avez-vous Dracaufeu". The words as typed always come first. Only
// when they find nothing is a search read again, here, in one order for the show's page, the search over all shows and the copy on a phone:
// wishes, then a type of Pokemon, then the same without what is said around it, then a slip of the thumb. No database in sight.
import { normalizeText } from "@/lib/db/text";
import type { Meant } from "./correct";
import type { Place, PlaceVendor } from "./place";
import { POLITE, SAID } from "./spoken";
import { typeIn, type PokemonType } from "./types";
import { wishesIn, type Wishes } from "./wishes";

const FRONT: readonly RegExp[] = [
  /^(?:hi|hello|hey|excuse me|sorry|please|bonjour|salut|ok(?:ay)?|um|uh)(?=[\s,!])[\s,!]*/i,
  // "Where can I sell my cards" keeps its verb.
  /^(?:where|how|who) (?:can|do|could|should) i (?=sell\b)/i,
  /^where(?:'?s| (?:is|are|can i (?:find|buy|get|see)|do i (?:find|get)|would i find))(?=\s)/i,
  /^(?:how (?:do|can) (?:i|we) (?:get|walk|go) to|how to get to|(?:the )?way to|directions? to|take me to|bring me to)(?=\s)/i,
  /^who(?:'?s| is| are)? ?(?:at|in|has|have|got|sells?|buys?)?(?=\s)/i,
  /^what(?:'?s| is| are) ?(?:at|in)?(?=\s)/i, /^(?:when|how much|how many) (?:is|are|does|do|will|for)(?=\s)/i,
  /^(?:do|does|did|have|has|got) (?:you(?: guys| all)?|ya|y'?all|any(?:one|body)|some(?:one|body))(?: (?:here|there))?(?: (?:have|has|got|sell|carry|seen))?(?: any)?(?=\s)/i,
  /^(?:is|are) there(?: any)?(?=\s)/i, /^(?:is|are)(?=\s)/i, /^any(?:one|body) (?:has|have|got|with|selling|here (?:have|with))(?=\s)/i,
  /^(?:i'?m |i am |we'?re |we are )?(?:looking|searching|hunting) (?:for|to (?:buy|find|get))(?=\s)/i, /^(?:i|we) (?:want|need|would like|'?d like)(?: to (?:buy|find|get|see))?(?=\s)/i,
  /^(?:can|could|may) (?:i|we|you) (?:get|buy|find|see|have|show me)(?=\s)/i, /^(?:show|find|get) me(?=\s)/i,
  /^(?:où|ou) (?:est|sont|se trouvent?)(?=\s)/i, /^(?:est[- ]ce que )?(?:vous avez|avez[- ]vous|tu as|as[- ]tu)(?=\s)/i, /^(?:je|on|nous) cherch(?:e|ons)(?=\s)/i,
];
/** Only after one of those: "The Ringmaster" is a name. */
const ARTICLE = /^(?:(?:the|an?|any|some|your|des|du|de la|les?|la|une?)(?=\s)|l'(?=\S))/i;
const END = /[\s,]+(?:(?:please|pls|thanks|thank you|svp|merci|located|here|today|right now|worth|cost|at (?:the|this) show|for sale here)|(?:s'il vous pla[iî]t))$/i;
/** "B07 back": the question is about the table, and its line says when. */
const BACK = /\s+(?:(?:come|coming|be|get) )?back(?: yet)?$/i;
const AGE = String.raw`\d{1,2}[\s-]*(?:years?|yrs?|y\/?o)(?:[\s-]*olds?)?`, CHILD = String.raw`(?:sons?|daughters?|kids?|child(?:ren)?|boys?|girls?|grandsons?|granddaughters?|grandchild(?:ren)?|grandkids?|nephews?|nieces?|toddlers?)`;
const WHOSE = String.raw`(?:my|our|an?|his|her|their|some)`;
/** Only with something that says it is a person: "Son Goku" is a card. */
const KIDS = new RegExp(String.raw`(?<![\p{L}\d])(?:(?:for|of)\s+)?(?:(?:${WHOSE}|(?<=for\s+)the)\s+)?(?:(?:little|young)\s+)?(?:${AGE}(?:\s+${CHILD})?|(?<=(?:for(?:\s+the)?|${WHOSE}|little|young)\s+)${CHILD})(?![\p{L}\d])`, "giu");
const GIFT = /(?<![\p{L}\d])(?:(?:as|for)\s+)?(?:an?\s+)?(?:(?:birthday|christmas|xmas)\s+)?(?:gifts?|presents?|cadeaux?)(?:\s+ideas?)?(?![\p{L}\d])/giu;
const CARTE = /(?<![\p{L}\d])cartes?(?:\s+(?:de|d'|du))?(?![\p{L}\d])/giu;
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/^[\s,.;:!?-]+|[\s,;:!?-]+$/g, "").replace(/^(?:for|pour|of|with|and)\s+|[\s,]+(?:for|pour|of|with|and)$/gi, "").trim();

export interface Asked {
  /** What is left. "" when it was all said around nothing. */
  q: string;
  /** The same for a booth or a place: without "back", and with "sell my cards". */
  spot: string;
  kids: boolean; gift: boolean;
}
/** The words without what is said around them, or null when there is nothing to leave out. */
export function askedIn(typed: string): Asked | null {
  const whole = tidy(typed.replace(/[’‘]/g, "'"));
  let q = whole, was;
  do {
    was = q;
    for (const r of FRONT) q = tidy(q.replace(r, " "));
    if (q !== whole) q = tidy(q.replace(ARTICLE, " "));
    q = tidy(q.replace(END, ""));
  } while (q !== was);
  const out = (r: RegExp) => { const had = q; q = tidy(q.replace(r, " ")); return q !== had; };
  const kids = out(KIDS), gift = out(GIFT);
  out(CARTE);
  const spot = tidy(q.replace(BACK, ""));
  if (q !== whole && normalizeText(q).split(" ").every((w) => !w || POLITE.has(w) || SAID.has(w))) q = "";
  return q === whole && spot === q ? null : { q, spot, kids, gift };
}

/** Where a search is held against: a show, all of them, or the copy of one. */
export interface Asking<V extends PlaceVendor = PlaceVendor> {
  place(q: string): Place<V> | null;
  /** There is a card with these words. */
  finds(q: string): boolean;
  meant(q: string): Meant | null;
  /** There is a Pokemon of that type. */
  has(type: PokemonType): boolean;
  kinds: readonly string[];
}
export interface Understood<V extends PlaceVendor = PlaceVendor> {
  /** What is named in the hall: above the cards. */
  spot: Place<V> | null;
  /** What was read out of the words besides a name. */
  wishes: Wishes | null;
  /** The words to look for. */
  words: string;
  /** What is shown instead of them, or would be if somebody had it. */
  meant: Meant | null;
  /** It is a question, and nothing here answers it: no card that nobody has. */
  lost: boolean;
}
const LINE = { booth: "", mark: null, exit: false, kids: false, help: false, vendors: [], whole: false };

/** `found`: the words as typed find a card. Then only a "$" is read, and a booth, a vendor or a place named beside it. */
export function understand<V extends PlaceVendor>(q: string, found: boolean, at: Asking<V>): Understood<V> {
  const spot = q ? at.place(q) : null, plain: Understood<V> = { spot, wishes: null, words: q, meant: null, lost: false };
  if (!q || (found && !q.includes("$"))) return plain;
  // A booth, a vendor or a place is not read as "vintage" and a name.
  let wish = wishesIn(q, at.kinds);
  if (spot && wish?.q) wish = null;
  const words = wish ? wish.q : q, asked = askedIn(q);
  const beside = !spot && asked?.kids ? { ...LINE, kids: true } : spot;
  if (wish && (!words || at.finds(words))) return { ...plain, spot: beside, wishes: wish.wishes, words };
  if (spot || found) return plain;
  const type = typeIn(words);
  if (type && (type.sure || at.has(type.type))) return { ...plain, spot: beside, wishes: { ...wish?.wishes, type: type.type }, words: type.q };
  if (asked) {
    // "They back" is only shorter as a place: read again it would be itself, and again.
    const named = (asked.q && at.place(asked.q)) || (asked.spot && at.place(asked.spot)) || null;
    const inner = named ? { ...plain, spot: named, words: asked.spot } : asked.q === q ? { ...plain, meant: at.meant(q) } : asked.q ? understand(asked.q, at.finds(asked.q), at) : { ...plain, words: "", lost: !asked.kids && !asked.gift };
    const said = asked.kids || (asked.gift && !asked.q) ? { ...LINE, ...inner.spot, ...(asked.kids && { kids: true }), ...(asked.gift && !asked.q && { gift: true }), whole: inner.spot?.whole ?? !asked.q } : inner.spot;
    const hit = !named && Boolean(inner.words) && !inner.wishes && !inner.meant && at.finds(inner.words);
    return {
      ...inner, spot: said, meant: hit ? { q: inner.words, found: true } : inner.meant,
      // Somebody asked, and it is no card: "where is the parking".
      lost: inner.lost || (!hit && !said && !inner.wishes && !inner.meant?.found && isQuestion(q)),
    };
  }
  const meant = words ? at.meant(words) : null;
  return { ...plain, wishes: wish?.wishes ?? null, words, meant, lost: !meant && isQuestion(q) };
}
/** Not "do you have": that one asks for a card. */
export const isQuestion = (q: string) => /^\s*(?:(?:hi|hello|hey|excuse me|sorry)[\s,]+)?(?:where|wheres|when|whens|why|how|what|whats|who|whos|which|is|are|où|ou est|quand|comment|combien|pourquoi|quel(?:le)?s?)(?=[\s'’])/i.test(q);

/** "Pikachu français": the languages a vendor can have written on a card, and what is left without them. */
const LANGUAGES: Record<string, string> = { japanese: "Japanese", japonais: "Japanese", french: "French", francais: "French", german: "German", italian: "Italian", spanish: "Spanish", korean: "Korean", chinese: "Chinese" };
export function languageIn(words: string): { word: string; name: string; rest: string } | null {
  const all = words.split(/\s+/), i = all.findIndex((w) => Object.hasOwn(LANGUAGES, normalizeText(w).replace(/(?<=ais)es?$/, "")));
  if (i < 0) return null;
  const name = LANGUAGES[normalizeText(all[i]).replace(/(?<=ais)es?$/, "")];
  return { word: name.toLowerCase(), name, rest: all.filter((_, at) => at !== i).join(" ") };
}

/** The same search for the dividers of the boxes nobody lists: the years that were read out of the words are on those. */
export function boxWords(u: Pick<Understood, "words" | "meant" | "wishes">): string {
  const said = u.meant?.q ?? u.words, { from, to } = u.wishes ?? {};
  return from || to ? `${said} ${from ?? 1800}-${to ?? 2099}`.trim() : said;
}
