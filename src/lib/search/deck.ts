// A line of a deck as Moxfield, MTG Arena, Pokemon TCG Live and the One Piece sites write it: "1 Orcish Bowmasters (LTR) 103 *F*", "4x Iono PAL 185",
// "1xOP01-016", "[LTR] 103". What a want list needs to know of it: that the 1 in front is a count, and which words are only the code of a set. Few
// vendors write that code, so a card without it is the card with "the set is not confirmed" (src/lib/data/want-match.ts). Pure text.
import { partsOfLine } from "./line";
import { tokenize } from "./match";
import { codeAt, isSetCode } from "./meaning";
import { speciesNames } from "./names";
import { BRANDS } from "./words";

/** "1 of 1" and "1 Million" are said like that, "1st Edition" and "1986 Fleer" have no space there, and "10 Cloverfield Lane" has another number. */
const ONE = /^\s*1\s?(?:[x×]\s*|\s)(?=\p{L}|(?:19|20)\d\d\s)(?!(?:of|on|and|or|to|in|st|piece|million|hundred|thousand)\b)/iu;
export const withoutOne = (line: string): string => line.replace(ONE, "");
/** Foil or etched, in Moxfield's export. */
export const FLAG = /\s\*[A-Z]\*(?=\s|$)/g;

/** Words that stand where a code can stand, and are none: finishes, colours, companies, leagues. */
const NO_CODE = new Set((`${BRANDS} holo foil full alt art auto autos promo rated base first 1st 2nd 3rd ex gx vmax vstar vunion lv mega nm lp mp hp dmg vg mint gem raw slab psa bgs bvg cgc sgc tag csg hga ` +
  "rookie rpa rc rcs ssp case error misc print stamp cosmo cosmos crack ice red blue green gold pink gray grey black white teal aqua lime neon wave prism optic mosaic chrome " +
  "spx spfx chi det lal gsw bos nyk nyy lac lad atl mia dal phi cle cavs buc nba nfl mlb nhl wnba ufc wwe wwf usa fifa uefa mvp hof team set lot card box pack eng en jpn jap japan kor chn ger fre fra ita esp each only any obo firm trade sale swsh").split(" "));
const BRACKET = /\s*[([]([a-z\d]{3,5})[)\]](?:\s*#?((?:[A-Z]{2})?\d{1,4}[a-z★]?)(?=\s|$))?/i;
const TRAIL = /\s([a-z\d]{3,5})[\s#:-]+((?:[A-Z]{2})?\d{1,4}[a-z★]?)$/i;

export interface DeckCode { /** The line without it. */ name: string; code: string; /** The number in that set. "" when none was written. */ number: string }
/** The code of a set in a line, with the number behind it. Null: there is none, or nothing that is certain. */
export function codeIn(line: string): DeckCode | null {
  const bracket = BRACKET.exec(line), small = line === line.toLowerCase(), { card, copy } = partsOfLine(line), m = bracket ?? TRAIL.exec(card);
  if (!m) return null;
  const [all, code, number = ""] = m, key = code.toLowerCase(), known = isSetCode(key), of = bracket ? line : card;
  if (!/[a-z]/.test(key) || NO_CODE.has(key)) return null;
  // Without brackets only capitals tell it from a name, and not where everything is in capitals. "OP01-016" is one number.
  if (!known && code !== code.toUpperCase() && !(bracket && small)) return null;
  if (!bracket && (codeAt(tokenize(`${code} ${number}`)) || (!known && of === of.toUpperCase()))) return null;
  const name = [`${of.slice(0, m.index)} ${of.slice(m.index + all.length)}`, bracket ? "" : copy].join(" ").replace(/\s+/g, " ").trim();
  return tokenize(name).some((t) => /^\p{L}{3}|[^\u0000-\u024f]{2}/u.test(t)) ? { name, code, number } : null;
}

/**
 * The searches for a want, one after the other: at each show the first that finds something counts. As it stands, then without a count in front that was
 * saved with it, then with only the code or only the number, then the name alone. A Pokemon or a One Piece card with another number is another card.
 */
export function deckSearches(want: string): string[][] {
  const line = withoutOne(want).replace(FLAG, ""), bare = line.replace(/^\s*[2-9]\s+(?=\p{L})/u, ""), c = codeIn(bare), own = line === bare ? [[line]] : [[line], [bare]];
  if (!c) return own;
  const { name, code, number } = c, sure = number !== "" && tokenize(name).some((t) => speciesNames().includes(t));
  return [...own, ...(number ? [[`${name} ${code}`, `${name} ${number}`].slice(sure ? 1 : 0)] : []), ...(sure ? [] : [[name]])];
}
