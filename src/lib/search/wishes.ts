// "Charizard for a child under 40 dollars", "1950s baseball": what somebody wants besides a name. Pure text, no database: the page tries it
// only where the words as typed find nothing on any card (or say "$", which no card does), so a plain search is never read this way.
import { normalizeText } from "@/lib/db/text";
import type { CardLocation } from "@/lib/types";
import { gradeParam, gradesIn, gradeWords, readGrades, type Grades } from "./grades";
import { isType, typeWords, type PokemonType } from "./types";

export interface Wishes {
  /** Market value in whole dollars, both ends included. */
  min?: number; max?: number;
  /** Years on the card, both ends included. */
  from?: number; to?: number;
  graded?: boolean;
  /** Which grades: "PSA 9 or 10", "9 and up". */
  grade?: Grades;
  /** For sale, at the show and not gone. */
  buy?: boolean;
  /** Any of these categories. */
  kinds?: string[];
  /** Pokemon of this type. */
  type?: PokemonType;
  /** Where it is, by the words that stand on a card. */
  at?: CardLocation;
}
const MOST = 10_000_000;
/** What sports collectors call vintage; the page says the year, so nobody has to know. */
const VINTAGE_TO = 1979;

/** From the address of the page. Anything unreadable is no wish. */
export function readWishes(get: (name: string) => string): Wishes {
  const dollars = (s: string) => { const n = Number(s.replace(/[$,\s]/g, "")); return s.trim() && Number.isFinite(n) && n >= 0 && n <= MOST ? n : undefined; };
  const year = (s: string) => (/^\s*(1[89]|20)\d\d\s*$/.test(s) ? Number(s) : undefined);
  const grade = readGrades(get("graded"));
  const w: Wishes = { min: dollars(get("min")) || undefined, max: dollars(get("max")), from: year(get("from")), to: year(get("to")), graded: get("graded") === "1", buy: get("buy") === "1", ...(grade && { grade }), ...(isType(get("type")) && { type: get("type") as PokemonType }) };
  // Filled in the wrong way round.
  if (w.min !== undefined && w.max !== undefined && w.min > w.max) [w.min, w.max] = [w.max, w.min];
  if (w.from !== undefined && w.to !== undefined && w.from > w.to) [w.from, w.to] = [w.to, w.from];
  return w;
}
export const WISH_PARAMS = ["min", "max", "from", "to", "graded", "buy"] as const;
/** A filter's address together with what was typed and ticked beside it and not sent yet. */
export function withTyped(href: string, typed: FormData): string {
  const to = new URL(href), was = to.search;
  for (const name of WISH_PARAMS) {
    const v = String(typed.get(name) ?? "").trim();
    if (v) to.searchParams.set(name, v);
    else to.searchParams.delete(name);
  }
  return to.search === was ? href : to.href;
}
export const wishParams = (w: Wishes): Record<(typeof WISH_PARAMS)[number], string> => ({
  min: w.min?.toString() ?? "", max: w.max?.toString() ?? "", from: w.from?.toString() ?? "", to: w.to?.toString() ?? "", graded: w.grade ? gradeParam(w.grade) : w.graded ? "1" : "", buy: w.buy ? "1" : "",
});
export const hasWish = (w: Wishes): boolean => Boolean(w.min !== undefined || w.max !== undefined || w.from || w.to || w.graded || w.grade || w.buy || w.kinds?.length || w.type || w.at);

const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const moneyWish = ({ min, max }: Wishes): string =>
  min !== undefined && max !== undefined ? `${money(min)} to ${money(max)}` : max !== undefined ? `${money(max)} or less` : min !== undefined ? `${money(min)} or more` : "";
export const yearWish = ({ from, to }: Wishes): string => (from && to ? (from === to ? `from ${from}` : `from ${from} to ${to}`) : to ? `from ${to} or before` : from ? `from ${from} or later` : "");
const PLACE: Record<CardLocation, string> = { on_floor: "at the table", behind_case: "behind the case", off_site: "not at the show" };
/** ["Basketball, Football", "graded", "$500 or more", "for sale here"] */
export const wishWords = (w: Wishes): string[] => [w.type ? typeWords(w.type) : "", (w.kinds ?? []).join(" or "), w.grade ? gradeWords(w.grade) : w.graded ? "graded" : "", yearWish(w), moneyWish(w), w.buy ? "for sale here" : "", w.at ? PLACE[w.at] : ""].filter(Boolean);

const SUM = String.raw`(\$?)\s?(\d[\d,]*(?:\.\d{1,2})?)(k?)(?![\d/])\s*(dollars?|bucks|usd)?`;
const re = (s: string) => new RegExp(s, "i");
const UPTO = re(String.raw`\b(?:under|below|less than|up to|at most|max(?:imum)?|no more than|not over|cheaper than|within)\s+${SUM}`);
const UPTO_AFTER = re(String.raw`${SUM}\s*(?:or less|or under|and under|or below|and below|max(?:imum)?|tops)\b`);
const FROM = re(String.raw`\b(?:over|above|more than|at least|min(?:imum)?|no less than|starting at)\s+${SUM}`);
const FROM_AFTER = re(String.raw`${SUM}\s*(?:or more|or over|or up|and up|and over|and above|plus\b|\+)`);
const BETWEEN = re(String.raw`(?:\bbetween\s+)?${SUM}\s*(?:-|–|to|and)\s*${SUM}`);
const ABOUT = re(String.raw`(?:\b(?:for|about|around|roughly)\s+)*${SUM}`);
// "Forty dollars", "twenty-five to thirty bucks", "a hundred dollars". Only right before the word for money: "Forty Niners" is a team, and "Ten Dollar Bill" a card.
const ONES = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const UPTO99 = String.raw`(?:(?:${TENS.join("|")})(?:[\s-]+(?:${ONES.slice(0, 9).join("|")}))?|${[...ONES].reverse().join("|")})`;
const NUMBER = String.raw`(?:(?:(?:an?|${UPTO99})\s+)?hundred(?:\s+(?:and\s+)?${UPTO99})?|${UPTO99})`;
const IN_WORDS = new RegExp(String.raw`(?<![\p{L}\d])(?:(${NUMBER})(\s*(?:-|–|to|or)\s*|(?<!hundred)\s+and\s+))?(${NUMBER})(?=\s+(?:dollars|bucks)(?![\p{L}\d]))`, "giu");
const small = (s: string): number => s.toLowerCase().split(/[\s-]+/).reduce((n, w) => n + (ONES.indexOf(w) + 1 || (TENS.indexOf(w) + 2) * 10), 0);
function digits(s: string): string {
  const [over, rest] = /hundred/i.test(s) ? s.split(/\s*hundred\s*(?:and\s+)?/i) : ["", s];
  return String((/hundred/i.test(s) ? (/^(?:an?)?$/i.test(over) ? 1 : small(over)) * 100 : 0) + (rest ? small(rest) : 0));
}
/** "Twenty-five" is one number, "twenty-thirty" two. */
const ENDS_TENS = new RegExp(`(?:${TENS.join("|")})$`, "i");
const inDigits = (q: string) => q.replace(/[\u2010\u2011]/g, "-").replace(IN_WORDS, (_, a: string | undefined, between: string, b: string) =>
  a && /^\s*[-–]\s*$/.test(between) && ENDS_TENS.test(a) && small(b) < 10 ? digits(`${a} ${b}`) : `${a ? `${digits(a)}${between}` : ""}${digits(b)}`);
const DECADES: Record<string, number> = { thirties: 1930, forties: 1940, fifties: 1950, sixties: 1960, seventies: 1970, eighties: 1980, nineties: 1990 };
const YEAR = String.raw`((?:19|20)\d\d)`;
const FILLER = /(?<![\p{L}\d])(?:cards?|for|an?|the|my|me|our|child|children|kids?|son|daughter|grandson|granddaughter|nephew|niece|any|some|something|from|of|with|and|or|in|that|are|is|i|can|to|buy|want|looking|please|show|only|early|mid|late|worth|value|valued|about|around)(?![\p{L}\d])/giu;

/** What was typed, as a search for the rest of the words and wishes. `kinds`: the categories at this show. Null: there is no wish in it. */
export function wishesIn(typed: string, kinds: readonly string[] = []): { q: string; /** The same with "or" and "and" still in it. */ said: string; wishes: Wishes } | null {
  const w: Wishes = {};
  let q = inDigits(` ${typed.replace(/[’‘]/g, "'")} `);
  /** Takes the first match that `does` can do something with out of the words. */
  const take = (r: RegExp, does: (m: RegExpExecArray) => boolean | void) => {
    for (const m of q.matchAll(new RegExp(r, "gi"))) {
      if (does(m) === false) continue;
      q = `${q.slice(0, m.index)} ${q.slice(m.index + m[0].length)}`;
      return true;
    }
    return false;
  };
  const sum = (m: RegExpExecArray, at: number) => Math.min(MOST, Number(m[at + 1].replace(/,/g, "")) * (m[at + 2] ? 1000 : 1));
  /** It says that it is money. */
  const said = (m: RegExpExecArray, at: number) => Boolean(m[at] || m[at + 3]);

  // Before the sums: "psa 9 and up" is no $9.
  const slab = gradesIn(q);
  if (slab) { w.grade = slab.grades; q = `${slab.before} ${slab.after}`; }
  while (take(re(String.raw`(?<!\d)'?(?:${YEAR.replace(String.raw`\d\d`, String.raw`\d0`)}|([3-9]0))'?s\b|\b(${Object.keys(DECADES).join("|")})\b`), (m) => {
    const d = m[3] ? DECADES[m[3].toLowerCase()] : m[2] ? 1900 + Number(m[2]) : Number(m[1]);
    w.from = Math.min(w.from ?? d, d);
    w.to = Math.max(w.to ?? 0, d + 9);
  })) { /* every decade that is named */ }
  take(re(String.raw`\b(?:between\s+)?${YEAR}\s*(?:-|–|to|and)\s*${YEAR}\b`), (m) => { [w.from, w.to] = [Number(m[1]), Number(m[2])].sort(); });
  take(re(String.raw`\b(?:before|pre)[\s-]+${YEAR}\b`), (m) => { w.to = Number(m[1]) - 1; });
  take(re(String.raw`\b(?:after|since)\s+${YEAR}\b`), (m) => { w.from = Number(m[1]); });
  if (w.from === undefined && w.to === undefined) take(/\bvintage\b/i, () => { w.to = VINTAGE_TO; });

  if (!take(BETWEEN, (m) => { if (!said(m, 1) && !said(m, 5) && !/^between/i.test(m[0])) return false; [w.min, w.max] = [sum(m, 1), sum(m, 5)].sort((a, b) => a - b); })) {
    if (!take(UPTO, (m) => { w.max = sum(m, 1); })) take(UPTO_AFTER, (m) => { w.max = sum(m, 1); });
    if (!take(FROM, (m) => { w.min = sum(m, 1); })) take(FROM_AFTER, (m) => { w.min = sum(m, 1); });
    // "Charizard $40": what somebody has in their pocket.
    if (w.min === undefined && w.max === undefined) take(ABOUT, (m) => { if (!said(m, 1)) return false; w.max = sum(m, 1); });
  }
  take(/(?<!un)\b(?:graded|slabs?|slabbed)\b/i, () => { if (!w.grade) w.graded = true; });
  take(/\b(?:for sale|to buy)\b/i, () => { w.buy = true; });
  // "On the floor" is what a card at the table was called before, and what some vendors say.
  take(/\b(?:on the (?:show )?floor|(?:at|on) the tables?)\b/i, () => { w.at = "on_floor"; });
  take(/\bbehind the (?:case|counter)\b/i, () => { w.at = "behind_case"; });
  // One category is a word like any other: it is on every card of that kind. Two are never on one card.
  const text = ` ${normalizeText(q)} `, words = kinds.map((k) => ` ${normalizeText(k)} `).filter((k) => text.includes(k));
  // Not "Star Wars" in "Star Wars Unlimited".
  const named = kinds.filter((k) => { const own = ` ${normalizeText(k)} `; return words.includes(own) && !words.some((o) => o !== own && o.includes(own)); });
  if (named.length > 1) {
    w.kinds = named;
    q = named.reduce((t, k) => t.replace(` ${normalizeText(k)} `, "  "), text);
  }
  if (!hasWish(w)) return null;
  // Whoever says what they want to spend wants to buy.
  if (w.max !== undefined) w.buy = true;
  const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, "");
  return { q: tidy(q.replace(FILLER, " ")), said: tidy(q), wishes: w };
}
