// What a vendor's own sentence leaves out: "Football before 2000", "Women's basketball", "Slabs only", "Bulk by the box". Taps alone say
// "football" and "basketball", and a card must not be sent to somebody whose words say no to it. Only what is certain is read; a sentence
// that is not understood leaves nothing out.
import { isSport } from "@/lib/boxes/sets";
import { norm } from "@/lib/pricing/cardtext";
import { clausesOf } from "./clauses";
import { KINDS, isNamed, thingOfLine, type Thing } from "./kinds";

/** One thing they turn down: "Pokemon", "modern football", "slabs", "anything after 1990". All of it has to be true of a card. */
export interface Not { kinds: string[]; name: string; from: number; to: number; modern: boolean; vintage: boolean; slab: boolean; raw: boolean; sealed: boolean; bulk: boolean }

export interface Limits {
  /** First and last year they want. */
  from: number; to: number;
  /** Said as what they have most of, "Fifties and sixties baseball", and not as a limit. */
  about: boolean;
  /** "only" the women's game, "no" when they say so, "" when they say nothing. */
  women: "" | "only" | "no";
  raw: boolean; slab: boolean; common: boolean; modern: boolean; vintage: boolean;
  /** They are there for piles. Anything else goes to them last. */
  pile: boolean;
  /** Sports the sentence names. Empty: none. */
  sports: string[];
  /** "Detroit baseball": players of that town. */
  town: string;
  not: Not[];
}
const DECADES: Record<string, number> = { twenties: 1920, thirties: 1930, forties: 1940, fifties: 1950, sixties: 1960, seventies: 1970, eighties: 1980, nineties: 1990 };
const YEAR = "((?:18|19|20)\\d\\d)", SPORTS = "football|basketball|baseball|hockey|soccer|racing|wrestling";

const known = new Map<string, Limits>();
export function limitsOf(line: string): Limits {
  let l = known.get(line);
  if (l) return l;
  if (known.size > 500) known.clear();
  known.set(line, (l = read(line)));
  return l;
}
/** "Sports" and "TCG" are many kinds at once. "pokemon" is all of Pokemon. */
export const kindsIn = (part: string): string[] => {
  const t = norm(part), kinds = KINDS.map(([k]) => k), game = (k: string) => !isSport(k) && !/^(sport:old|non sport)$/.test(k);
  if (/\b(tcg|card games?|gaming|gaming cards)\b/.test(t)) return ["pokemon", ...kinds.filter(game)];
  if (/^(all |any |the |other )*sports?( cards?)?$/.test(t)) return kinds.filter((k) => !game(k) && k !== "non sport");
  const thing = thingOfLine("", part);
  // "Charizard" and "Lions" are names, although they say what game it is.
  return thing.towns.length > 0 || (thing.kinds.includes("pokemon") && !/pok[eé]mon|pkmn|japanese/i.test(part)) ? [] : thing.kinds;
};
/** Words that say how, and not what: "raw or graded, whole collections". */
export const nameIn = (part: string) => norm(part).replace(/\bno matter.*/, "").replace(/\b(raw|graded|ungraded|slabs?|slabbed|whole|entire|full|complete|collections?|collectors?|estates?|lots?|cards?|singles|any|all|every|condition|only|large|small|big|vintage|modern|sealed|bulk|commons?|please|welcome|older|newer|old|new|stuff|things?|else|sports?|pre|before|after|post|since|than|earlier|later|and|from|the|in|of|years?|(?:18|19|20)\d\ds?|[2-9]0 ?s|ones?)\b/g, " ").replace(/\s+/g, " ").trim();
function notOf(part: string): Not | null {
  // "Charizard, no other Pokemon": what they named stays.
  if (/^other\b/i.test(part)) return null;
  const t = norm(part), has = (re: RegExp) => re.test(t), all = kindsIn(part), kinds = all.length > 1 && all.length < 4 ? all.filter((k) => k !== "sport:old") : all;
  const after = Number(new RegExp(`\\b(?:after|post|newer than|past|since|from) ${YEAR}\\b`).exec(t)?.[1] ?? 0) || Number(new RegExp(`\\b${YEAR} (?:and|or) (?:up|newer|later)\\b`).exec(t)?.[1] ?? 0);
  const before = Number(new RegExp(`\\b(?:before|pre|older than) ${YEAR}\\b`).exec(t)?.[1] ?? 0), decade = /\b(?:19|20)?([2-9]0) ?s\b/.exec(t), year = Number(new RegExp(`\\b${YEAR}\\b`).exec(t)?.[1] ?? 0);
  const [from, to] = after ? [after + 1, 9999] : before ? [0, before - 1] : decade ? [1900 + Number(decade[1]), 1909 + Number(decade[1])] : year ? [year, year] : [0, 9999];
  const n: Not = { kinds, name: kinds.length ? "" : nameIn(part), from, to, modern: has(/\b(modern|new(er)?)\b/) && !after, vintage: has(/\b(vintage|old(er)?)\b/) && !before, slab: has(/\b(slabs?|slabbed|graded)\b/), raw: has(/\b(raw|ungraded)\b/), sealed: has(/\bsealed\b/), bulk: has(/\b(bulk|commons?|base)\b/) && !has(/\bbase set\b/) };
  if (n.bulk) n.name = "";
  return n.kinds.length || n.name || from || to < 9999 || n.modern || n.vintage || n.slab || n.raw || n.sealed || n.bulk ? n : null;
}
function read(line: string): Limits {
  const { wants, nots } = clausesOf(line);
  // Years and sports they turn down are not the ones they want.
  const wanted = nots.length ? wants.join(", ") : line, w = norm(wanted);
  const t = norm(line), has = (re: RegExp) => re.test(t), year = (re: string) => Number(new RegExp(re).exec(w)?.[1] ?? 0);
  // Only when no other years are wanted as well: "any year", "Lions, any year. Others before 2000".
  const any = has(/\b(any|all|every) (year|era)s?\b|\bmostly\b|\bfirst\b/);
  const decades = [...w.matchAll(new RegExp(`\\b(?:(${Object.keys(DECADES).join("|")})|(?:19|20)?([2-9]0) ?s)\\b`, "g"))].map((m) => (m[1] ? DECADES[m[1]] : 1900 + Number(m[2])));
  const span = new RegExp(`\\b${YEAR} (?:to|through|until|till) ${YEAR}\\b`).exec(w) ?? new RegExp(`\\b${YEAR}\\s*[-–]\\s*${YEAR}\\b`).exec(wanted);
  const before = year(`\\b(?:before|pre|older than) ${YEAR}\\b`), upTo = year(`\\b(?:up to|until|through) ${YEAR}\\b`) || year(`\\b${YEAR} (?:and|or) (?:older|earlier|before|down)\\b`);
  const after = year(`\\b(?:after|post|newer than) ${YEAR}\\b`), since = year(`\\b(?:since|from) ${YEAR}\\b`) || year(`\\b${YEAR}(?: class)? (?:and|or) (?:up|newer|later|on|after)\\b`);
  let from = 0, to = 9999;
  if (!any) {
    if (span) [from, to] = [Number(span[1]), Number(span[2])];
    else if (before || upTo || after || since) { to = before ? before - 1 : upTo || 9999; from = after ? after + 1 : since; }
    else if (decades.length) [from, to] = [Math.min(...decades), Math.max(...decades) + 9];
  }
  const women = has(/\b(no|not) (wnba|womens?)\b|\bnba only\b/) ? "no" : has(/\b(wnba|womens?( s)?)\b/) && !has(/\b(nba|mens?( s)? and|also|too|as well|including)\b/) ? "only" : "";
  return {
    from, to, about: !any && !span && !(before || upTo || after || since) && decades.length > 0 && !has(/\bonly\b/), women,
    raw: has(/\bno raw\b|\b(slabs?|slabbed|graded)( cards?)? (only|please)\b|\bonly (slabs?|slabbed|graded)\b/), slab: has(/\bno (slabs?|graded)\b|\braw( cards?)? only\b|\bonly raw\b/),
    common: has(/\bno (commons|bulk|base)\b/), modern: has(/\b(no|not) modern\b|\bvintage only\b|\bonly vintage\b/), vintage: has(/\bno vintage\b|\bmodern only\b|\bonly modern\b/),
    pile: has(/\b(bulk|commons|fillers?|by the (box|pound|inch|foot))\b/) && !has(/\bno (commons|bulk)\b/),
    sports: [...new Set(w.match(new RegExp(`\\b(${SPORTS})\\b`, "g")) ?? [])],
    town: new RegExp(`\\b(detroit|chicago|cleveland|boston|dallas|philadelphia|pittsburgh|milwaukee|minnesota) (?:${SPORTS})\\b`).exec(w)?.[1] ?? "",
    not: nots.flatMap((p) => notOf(p) ?? []),
  };
}

const WOMEN = /\b(wnba|womens?|caitlin clark|angel reese|paige bueckers|sabrina ionescu|a ?ja wilson|breanna stewart|cameron brink|juju watkins|diana taurasi|sue bird|candace parker|maya moore|arike ogunbowale|kelsey plum|trinity rodman|alex morgan|sophia smith|lisa leslie|sheryl swoopes)\b/;
type Wanted = Pick<Thing, "kinds" | "era" | "year" | "words" | "towns" | "slab" | "sealed" | "bulk">;
/** Old, a sport, and nothing says which. */
export const whichSport = (t: Pick<Thing, "kinds">): boolean => t.kinds.includes("sport:old") && t.kinds.length === 1;
const ERA_YEARS: Record<string, [number, number]> = { old: [0, 1979], "80s": [1980, 1999], "00s": [2000, 2009], new: [2010, 9999] };
/** Whether the words say no to this card. A card that does not say its year is not refused for it. `named`: they ask for it by name. `old`: they tapped
 *  "Vintage sports, before 1980" as well, so a card of 1972 is one to look at for "Fifties and sixties baseball". */
export function leavesOut(l: Limits, t: Wanted, named = false, old = false): boolean {
  const pokemon = t.kinds[0]?.startsWith("pokemon");
  // Prizm, Optic and Mosaic have no year on many a label, and none of them is old.
  const [first, last] = t.year ? [t.year, t.year] : (!pokemon && ERA_YEARS[t.era]) || (/\b(prizm|optic|mosaic)\b/.test(t.words) ? [2012, 9999] : [0, 9999]);
  if ((last < l.from || first > l.to) && !(old && l.about && last < 1980)) return true;
  if ((t.kinds.includes("basketball") || t.kinds.includes("soccer")) && l.women && (l.women === "only") !== WOMEN.test(t.words)) return true;
  if (!t.sealed && (t.slab ? l.slab : l.raw)) return true;
  if (t.bulk && l.common) return true;
  if (l.modern && (pokemon ? t.kinds.includes("pokemon:new") : first >= 2000)) return true;
  if (l.vintage && (pokemon ? t.kinds.includes("pokemon:old") : last < 1980)) return true;
  if (l.town && t.towns.length > 0 && !t.towns.some((x) => norm(x) === l.town)) return true;
  const modern = pokemon ? t.kinds.includes("pokemon:new") : first >= 2000, vintage = pokemon ? t.kinds.includes("pokemon:old") : last < 1980;
  if (l.not.some((n) => (!n.kinds.length || n.kinds.some((k) => (k === "pokemon" ? pokemon : t.kinds.includes(k)))) && (!n.name || isNamed(t as Thing, n.name)) && first >= n.from && last <= n.to &&
    (!n.modern || modern) && (!n.vintage || vintage) && (!n.slab || (t.slab && !t.sealed)) && (!n.raw || (!t.slab && !t.sealed)) && (!n.sealed || t.sealed) && (!n.bulk || t.bulk))) return true;
  // "Vintage sports" and no word of which: whoever asks for Kaline knows what he played.
  if (named && whichSport(t)) return false;
  // "Fifties and sixties baseball" with "vintage sports" tapped is baseball.
  return l.sports.length > 0 && t.kinds.includes("sport:old") && !t.kinds.some((k) => l.sports.includes(k));
}
