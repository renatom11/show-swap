// The name of a set as a collector writes it in a notebook: "65 Topps FB", "Topps 1976 football", "'71 Topps baseball". Pure: the paste page of the
// want list reads with it in the browser, and My sets on the server.
import { placeOfSet } from "@/lib/boxes/sets";
import { edits } from "@/lib/search/edits";
import { BRANDS, SPORTS_SAID } from "@/lib/search/words";

const MAKERS = new Set(BRANDS.split(" ")), LEAGUES: Record<string, string> = { nfl: "football", mlb: "baseball", nba: "basketball", nhl: "hockey" };
const SPORTS = new Set(["football", "baseball", "basketball", "hockey", "soccer"]);
/** What else can stand in the name of a set of sports cards. A player's name does not. */
const SET_WORDS = new Set("chrome heritage update traded tiffany sticker stickers optic mosaic club deck o pee chee opc series one two 1 2 high low number numbers set cards card and glossy draft picks rookies rookie all time greats archives gallery opening day big league super giant wax premier pro".split(" "));
const plain = (w: string) => w.toLowerCase().replace(/[^\p{L}\d]/gu, "");
const full = (yy: string) => `${Number(yy) <= 30 ? 20 : 19}${yy}`;

export interface SaidSet {
  /** With the whole year in front and the sport written out: "1965 Topps football". Anything else as it was. */
  name: string;
  year: number | null;
  /** "football". "" when it does not say. */
  sport: string;
  /** A year and a maker: a set of sports cards. */
  sports: boolean;
  /** Nothing in it that is not part of such a name. */
  only: boolean;
}
export function saidSet(text: string): SaidSet {
  const words = text.normalize("NFKC").replace(/\s+/g, " ").trim().split(" "), maker = words.findIndex((w) => MAKERS.has(plain(w)));
  const none: SaidSet = { name: words.join(" "), year: null, sport: "", sports: false, only: false };
  if (maker < 0) return none;
  const YEAR = /^['’‘]?((?:19|20)?\d\d)((?:[-/](?:19|20)?\d\d)?),?$/, whole = words.findIndex((w) => /^(?:19|20)\d\d(?:[-/]\d\d(?:\d\d)?)?,?$/.test(w));
  const at = whole >= 0 ? whole : [maker - 1, ...words.map((_, i) => i).filter((i) => i > maker)].find((i) => i >= 0 && YEAR.test(words[i])) ?? -1, m = at >= 0 ? YEAR.exec(words[at]) : null;
  if (!m) return none;
  const year = m[1].length === 2 ? full(m[1]) : m[1];
  let sport = "";
  const rest = words.flatMap((w, i) => {
    if (i === at) return [];
    const p = plain(w), long = SPORTS.has(p) ? p : SPORTS_SAID[p] ?? "", one = long.includes("|") ? "" : long;
    sport ||= one || LEAGUES[p] || "";
    return [one && one !== p ? one : w];
  });
  return { name: [`${year}${m[2]}`, ...rest].join(" "), year: Number(year), sport, sports: true, only: rest.every((w) => { const p = plain(w); return MAKERS.has(p) || SET_WORDS.has(p) || SPORTS.has(p) || p in LEAGUES || p in SPORTS_SAID; }) };
}

/** The name of a set of sports cards without its sport: "1965 Topps". */
export const bareSet = (s: SaidSet): string => s.name.split(" ").filter((w) => { const p = plain(w); return !SPORTS.has(p) && !(p in LEAGUES); }).join(" ");

/** More than this in one "1-660" is a whole set, and belongs under My sets. */
const LONGEST_RANGE = 60;
const ITEM = /^#?((?!(?:psa|bgs|bvg|cgc|sgc|csg|hga|tag|x)\d)[a-z]{0,3}\d{1,4}[a-z]?(?:\/[a-z]{0,3}\d{1,4})?)(?:[\s.:-]+(\p{L}[\p{L}.'’ -]{1,40}))?$/iu;
export interface SetNumber { number: string; /** "Namath", behind the number. */ about: string }
/** "5, 100, 250", "23-30", "122 Namath". Null: something in it is no number. */
function numbersIn(line: string, names: boolean): SetNumber[] | null {
  const text = line.replace(/[\u2010-\u2015]/g, "-").replace(/(\d)\s*(?:-|\bto\b|\bthru\b|\bthrough\b)\s*(?=\d)/gi, "$1-").replace(/\b(?:and|&)\s+(?=#?\d)/gi, ", ").replace(/[.,;\s]+$/, "");
  const parts = text.split(/[,;]/).flatMap((p) => (/\p{L}{3}/u.test(p) ? [p] : p.trim().split(/\s+/))).map((p) => p.trim()).filter(Boolean), out: SetNumber[] = [];
  for (const p of parts) {
    const span = /^#?(\d{1,4})-(\d{1,4})$/.exec(p);
    if (span) {
      const from = Number(span[1]), to = Number(span[2]);
      if (to <= from || to - from >= LONGEST_RANGE) return null;
      for (let n = from; n <= to; n++) out.push({ number: String(n), about: "" });
      continue;
    }
    const m = ITEM.exec(p);
    if (!m || /^\d+x$/i.test(m[1]) || (m[2] && !names)) return null;
    out.push({ number: m[1], about: m[2]?.trim() ?? "" });
  }
  return out.length ? out : null;
}
export interface SetRow extends SetNumber { set: string }
/** The set a line is the heading of, or null. `sure`: something says that it is one, a colon or the numbers behind it. */
function headingOf(line: string, sure: boolean): { set: string; sports: boolean } | null {
  const text = line.replace(/\s*[:–-]\s*$/, "").replace(/[\s,(-]+(?:needs?|needed|missing|still need|wants?|wanted)\)?$/i, "").trim(), s = saidSet(text);
  if (s.sports) return s.only || sure ? { set: s.name, sports: true } : null;
  // "151" may be a number as well.
  return /\p{L}/u.test(text) && text.length <= 60 && placeOfSet({ category: "Pokemon", set_name: text, year: null }).at > 0 ? { set: text, sports: false } : null;
}
/** A name with its numbers on one line, taken apart. */
const besideName = (line: string) => /^(.*?\p{L}.*?)\s*(?::|\s[-–—])\s*(#?[a-z]{0,3}\d.*)$/iu.exec(line) ?? /^(.*\p{L}\.?)\s+(#?\d{1,4}[a-z]?\s*,.*)$/iu.exec(line);
/** The lines of a list, with every set and its row of numbers taken apart: one card for each number. A heading with no numbers stays the line it was. */
export function setRows(lines: readonly string[]): (string | SetRow)[] {
  const out: (string | SetRow)[] = [];
  let over: ReturnType<typeof headingOf> = null;
  lines.forEach((line, i) => {
    // "65 Topps FB" is no card 65.
    const under = over && !saidSet(line).sports && numbersIn(line, over.sports);
    if (over && under) { out.push(...under.map((n) => ({ ...n, set: over!.set }))); return; }
    over = null;
    // On one line, with a colon or a dash, or right behind the name.
    const m = besideName(line), at = m && headingOf(m[1], line.slice(m[1].length).trimStart().startsWith(":")), own = at && numbersIn(m[2], at.sports);
    if (at && own) { over = at; out.push(...own.map((n) => ({ ...n, set: at.set }))); return; }
    const head = headingOf(line, /:\s*$/.test(line));
    if (head && lines[i + 1] !== undefined && numbersIn(lines[i + 1], head.sports)) { over = head; return; }
    out.push(line);
  });
  return out;
}

export interface UnsureSet { /** As we read its name. */ set: string; /** What it probably is, or "". */ meant: string; numbers: string[] }
/**
 * "65 Topps footbal 69, 87": a year, a maker and a row of numbers, and a word in it that is in no name of a set we know. That is asked about, and never a no.
 * `ofSet`: the line was one number of such a row.
 */
export function unsureSet(line: string, ofSet = false): UnsureSet | null {
  const m = ofSet ? /^(.*\S) #(\S+)$/.exec(line) : besideName(line), numbers = m && (ofSet ? [m[2]] : numbersIn(m[2], true)?.map((n) => n.number));
  if (!m || !numbers || (!ofSet && numbers.length < 2)) return null;
  const s = saidSet(m[1]);
  if (s.only) return null;
  const right = saidSet(m[1].split(/\s+/).map((w) => nearWord(w) ?? w).join(" ")), meant = right.sports && right.only ? right.name : "";
  return meant || (s.sports && !ofSet) ? { set: s.name, meant, numbers } : null;
}
/** The maker or sport one slip away from a word that is neither. */
function nearWord(word: string): string | undefined {
  const p = plain(word);
  if (p.length < 4 || MAKERS.has(p) || SPORTS.has(p) || SET_WORDS.has(p) || p in SPORTS_SAID) return undefined;
  const sport = [...SPORTS].find((x) => edits(p, x, 1) <= 1), maker = [...MAKERS].find((x) => x.length > 3 && edits(p, x, 1) <= 1);
  return sport ?? (maker && maker[0].toUpperCase() + maker.slice(1));
}
/** A line that somebody put right by hand: one want for each number, or itself. */
export function oneForEach(line: string): string[] {
  return setRows([line]).map((r) => (typeof r === "string" ? line : `${r.set} #${r.number}`));
}
