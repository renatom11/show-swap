// How people ask: "where is D09", "Pokemon present for 9 year old, $40", "avez-vous Dracaufeu". The words as typed always come first. Only
// when they find nothing is a search read again, here, in one order for the show's page, the search over all shows and the copy on a phone:
// a whole sentence about the hall, two things at once, wishes, then a type of Pokemon, then the same without what is said around it, then a slip of the thumb,
// and last of all the name of a card that stands anywhere in it. No database in sight.
import { normalizeText } from "@/lib/db/text";
import type { Meant } from "./correct";
import { eitherIn, type Either } from "./either";
import { gradesIn } from "./grades";
import { properLabel } from "./label";
import { EITHER, plainName, wishAsPrinted } from "./match";
import { isSentence, namesIn } from "./named";
import { speciesNames } from "./names";
import { saysAll } from "@/lib/tables/none";
import { serves, tableIn, type Place, type PlaceVendor } from "./place";
import { plainly } from "./sentence";
import { POLITE, SAID } from "./spoken";
import { typeIn, typesIn, type PokemonType } from "./types";
import { wishesIn, type Wishes } from "./wishes";
import { gradeIn } from "./worth";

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
/** "Loves Charizard", "he is really into Mew". Only at the start, and in a round of its own: "Rosa Loves" and "Loves Baseball" are looked for first. "Love Ball" is a card. */
const LOVES = /^(?:(?:who|that|he|she|they|i|we)(?:(?:'s| is|'re| are|'m| am)?(?: (?:really|just|also|only|always|absolutely|so|very|now|a|big|huge))* (?:into|crazy about|nuts about|mad about|obsessed with|fans? of|collecting|love|like|collect|want)|(?: (?:really|just|also|only|always|absolutely))* (?:loves?|likes?|adores?|collects?|enjoys?|wants?|asked for))|(?:(?:is|are|really|just|also|very|so|a|big|huge) )*(?:into|crazy about|nuts about|mad about|obsessed with|fans? of|collecting)|(?:(?:really|just|also|only|absolutely) )*(?:loves|likes|adores|collects|enjoys|wants)|(?:'s |whose |his |her |their )?favou?rites?(?: (?:cards?|players?|pok[eé]mons?|ones?))? (?:is|are))(?=\s+\S)/i;
/** What is left of "my grandson is 9 and loves Mew". */
const IS_NINE = /^(?:(?:who|he|she) )?(?:is|turns|(?:has )?just turned) \d{1,2}(?: (?:now|today|soon))?(?:,? and |, |$)/i;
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
  let kids = out(KIDS);
  const gift = out(GIFT);
  if (kids || q === whole) kids = out(IS_NINE) || kids;
  // Nothing else was left out: one thing at a time, so that each is looked for as a name before more of it goes.
  if (q === whole && out(LOVES)) q = tidy(q.replace(ARTICLE, " "));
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
  /** A name here that is spelled a little differently (nameNear in ./correct.ts). */
  near?(q: string): string;
  /** There is a Pokemon of that type. */
  has(type: PokemonType): boolean;
  kinds: readonly string[];
  /** The names of the cards and of their sets, in normal form. */
  names: readonly string[];
  /** Everybody with a table. */
  vendors: readonly V[];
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
  /** "PSA 8" was asked for, and `meant` is the same without it: the card is here in other grades. */
  grade?: string;
  /** "Pikachu or Charizard": the cards of each. `words` says them in one line. */
  any?: readonly string[];
  /** "Vintage Vault gengar": what that table has of it. More than one only over several shows. */
  tables?: readonly V[];
  /** "Water or fire": both kinds. The first is in `wishes`. */
  types?: readonly PokemonType[];
  /** Only the names in what was typed were understood (./named.ts), and what is in `wishes`. */
  named?: boolean;
  /** Names in it that are perhaps meant: for a button. */
  maybe?: readonly string[];
  /** The words are here, and so is this name, spelled a little differently: a way to it. */
  near?: string;
  /** It is a question, and nothing here answers it: no card that nobody has. */
  lost: boolean;
}
const LINE = { booth: "", mark: null, exit: false, kids: false, help: false, vendors: [], whole: false };

/** What to give a search for these. */
export const searchFor = (u: Pick<Understood, "words" | "meant" | "any">): string => u.any?.join(EITHER) ?? (u.meant?.found ? u.meant.q : u.words);

function bothIn<V extends PlaceVendor>(q: string, wish: ReturnType<typeof wishesIn>, asked: Asked | null, at: Asking<V>): (Either<V> & { wishes: Wishes | null }) | null {
  // "The Ortegas and Vintage Vault" has no wish in it.
  const named = wish && /\b(?:vintage|graded|slabs?)\b/i.test(q) ? eitherIn(q, at, true) : null;
  if (named?.vendors.length) return { ...named, wishes: null };
  // With one of them missing, what is said around them goes first.
  const e = eitherIn(wish ? wish.said : q, at, Boolean(asked));
  return e && { ...e, wishes: wish?.wishes ?? null };
}

/** "What get", "good spend". */
const TALKED = new Set("what which who how when where get gets have spend pay budget nice good cool fun somebody someone anything something everything stuff things thing around left only got all there here be would could should will".split(" "));
const onlyTalk = (q: string) => normalizeText(q).split(" ").every((w) => TALKED.has(w) || POLITE.has(w) || SAID.has(w));

/** "Graded" or "vintage" and no more: both are in the names of shops. */
const isNameWish = (w: Wishes) => Object.entries(w).every(([k, v]) => v === undefined || k === "graded" || (k === "to" && v === 1979)) && !w.from;

/** `found`: the words as typed find a card. Then only a "$" is read, and a booth, a vendor or a place named beside it. */
export function understand<V extends PlaceVendor>(q: string, found: boolean, at: Asking<V>): Understood<V> {
  // "Graded charizard" and "eighties" are wishes, and the page says so, unless those words are on a card.
  const only = found ? wishAsPrinted(q) : null;
  // "Psa 9+" finds the 9s and "psa 9 10" a PSA 9 with number 10: several grades are always read.
  if ((only && !at.finds(only)) || (found && gradesIn(q))) found = false;
  const u = asCards(q, found, at);
  // No card, no place and no name: "raw cards", "penny sleeves". The tables that sell no cards have written what they do.
  const near = found && q && !u.spot && !u.wishes ? at.near?.(q) : "";
  if (near) return { ...u, near };
  if (!q || found || u.spot || u.wishes || u.any || u.types || u.tables || u.meant?.found || (u.words && at.finds(u.words))) return u;
  const tables = whoDoes(q, at.vendors);
  return tables.length ? { ...u, spot: { ...LINE, vendors: tables, whole: true }, words: "", meant: null, maybe: undefined, lost: false } : u;
}
const MOST_TABLES = 6;
/** Every word that says something stands in the line of the table. */
function whoDoes<V extends PlaceVendor>(q: string, vendors: readonly V[]): V[] {
  const said = normalizeText(q).split(" ").filter((w) => w.length > 2 && !TALKED.has(w) && !POLITE.has(w) && !SAID.has(w));
  return said.length ? vendors.filter((v) => { const line = serves(v); return line !== "" && saysAll(line, said); }).slice(0, MOST_TABLES) : [];
}
function asCards<V extends PlaceVendor>(q: string, found: boolean, at: Asking<V>): Understood<V> {
  const u = read(q, found, at);
  if (!q || found || u.any || u.types || u.tables || (u.meant?.found && !u.meant.odd) || (u.spot && (u.spot.whole || !u.spot.kids)) || (u.wishes && !u.words) || (u.words && at.finds(u.words))) return u;
  const { sure, maybe } = namesIn(q, u.words || q, at.names), here = sure.filter((n) => at.finds(n)).map(properLabel), perhaps = maybe.filter((n) => at.finds(n));
  if (!here.length && u.meant?.odd) return u;
  if (!here.length) return perhaps.length ? { ...u, maybe: perhaps } : { ...u, lost: u.lost || (!u.spot && !u.wishes && !u.meant && isSentence(q, at.names)) };
  return { ...u, words: here.join(" or "), meant: u.wishes || here.length > 1 ? null : { q: here[0], found: true }, ...(here.length > 1 && { any: here }), named: true, lost: false };
}
function read<V extends PlaceVendor>(q: string, found: boolean, at: Asking<V>, /** Not when a table's name was looked for in these words before. */ tables = true): Understood<V> {
  if (found && gradesIn(q)) found = false;
  const spot = q ? at.place(q) : null, plain: Understood<V> = { spot, wishes: null, words: q, meant: null, lost: false };
  if (!q || (found && !q.includes("$"))) return plain;
  if (!spot && !found) {
    // "Where can I get a card graded" is not a search for graded cards.
    const said = plainly(q), named = said && at.place(said);
    if (named) return { ...plain, spot: named, words: "" };
    // "Vintage" in the name of a table is no year.
    const table = tables ? tableIn(q, at.vendors) : null;
    if (table) {
      // "Where is the help desk" is the hall's own, also when a table is called that.
      const hall = at.place(askedIn(q)?.q ?? "");
      if (hall?.mark || hall?.help) return { ...plain, spot: hall, words: "" };
      const rest = plainName(table.rest), inner = read(rest, at.finds(rest), at, false);
      tables = false;
      if (!inner.lost && (inner.any || inner.wishes || inner.meant?.found || (inner.words && at.finds(inner.words)))) return { ...inner, spot: { ...LINE, kids: inner.spot?.kids ?? false, vendors: table.vendors }, tables: table.vendors };
    }
  }
  // A booth, a vendor or a place is not read as "vintage" and a name.
  let wish = wishesIn(q, at.kinds);
  if (spot && (wish?.q || (spot.whole && spot.vendors.length > 0))) wish = null;
  // "What can I get for 20 dollars": nothing is left but talk.
  const words = !wish || onlyTalk(wish.q) ? (wish ? "" : q) : wish.q, asked = askedIn(q);
  const beside = !spot && asked?.kids ? { ...LINE, kids: true } : spot;
  const types = spot || found ? [] : typesIn(words).filter((t) => at.has(t));
  if (types.length) return { ...plain, spot: beside, wishes: { ...wish?.wishes, type: types[0] }, words: "", ...(types.length > 1 && { types }) };
  const either = spot || found ? null : bothIn(q, wish, asked, at);
  if (either) {
    const { any, vendors } = either, at1 = vendors.length ? { ...LINE, ...beside, vendors } : beside;
    // Of "A or B" only one is here.
    if (any.length === 1 && !vendors.length) return { ...plain, spot: at1, wishes: either.wishes, meant: { q: any[0], found: true } };
    return { ...plain, spot: at1, wishes: either.wishes, words: any.join(" or "), ...(any.length > 1 && { any }) };
  }
  if (wish && (!words || at.finds(words))) return { ...plain, spot: beside, wishes: wish.wishes, words };
  if (spot || found) return plain;
  const type = typeIn(words);
  if (type && (type.sure || at.has(type.type))) return { ...plain, spot: beside, wishes: { ...wish?.wishes, type: type.type }, words: type.q };
  // "4 lightning bolt" is how many. "4x" was left out before (./match.ts), and a number that is on the card has found it by now.
  const counted = /^\s*\d{1,2}\s+(?=\p{L}{2})(.+)$/u.exec(words)?.[1];
  if (counted && at.finds(counted)) return { ...plain, wishes: wish?.wishes ?? null, meant: { q: counted, found: true } };
  // The year and the set are not thrown away with a grade nobody has.
  const graded = gradeIn(words);
  if (graded && at.finds(graded.rest)) return { ...plain, wishes: wish?.wishes ?? null, meant: { q: graded.rest, found: true }, grade: graded.grade };
  if (asked) {
    // "They back" is only shorter as a place: read again it would be itself, and again.
    const named = (asked.q && at.place(asked.q)) || (asked.spot && at.place(asked.spot)) || null;
    const inner = named ? { ...plain, spot: named, words: asked.spot } : asked.q === q ? { ...plain, meant: at.meant(q) } : asked.q ? read(asked.q, at.finds(asked.q), at, tables) : { ...plain, words: "", lost: !asked.kids && !asked.gift };
    const said = asked.kids || (asked.gift && !asked.q) ? { ...LINE, ...inner.spot, ...(asked.kids && { kids: true }), ...(asked.gift && !asked.q && { gift: true }), whole: inner.spot?.whole ?? !asked.q } : inner.spot;
    const hit = !named && Boolean(inner.words) && !inner.wishes && !inner.meant && !inner.any && at.finds(inner.words);
    return {
      ...inner, spot: said, meant: hit ? { q: inner.words, found: true } : inner.meant,
      // Somebody asked, and it is no card: "where is the parking".
      lost: inner.lost || (!hit && !inner.any && !said && !inner.wishes && !inner.meant?.found && isQuestion(q)),
    };
  }
  const meant = words ? at.meant(words) : null;
  // "Slab City Hobby", "Vintage Corner": nothing here is called City Hobby, so it was a name.
  if (wish && !meant?.found && isNameWish(wish.wishes) && !speciesNames().some((s) => normalizeText(words).split(" ").includes(s))) return { ...plain, meant: at.meant(q), lost: isQuestion(q) };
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
export function boxWords(u: Pick<Understood, "words" | "meant" | "wishes" | "any">): string {
  if (u.any) return "";
  const said = u.meant?.q ?? u.words, { from, to } = u.wishes ?? {};
  return from || to ? `${said} ${from ?? 1800}-${to ?? 2099}`.trim() : said;
}
