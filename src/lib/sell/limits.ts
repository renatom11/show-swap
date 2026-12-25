// What a vendor's own sentence leaves out: "Football before 2000", "Women's basketball", "Slabs only", "Bulk by the box". Taps alone say
// "football" and "basketball", and a card must not be sent to somebody whose words say no to it. Only what is certain is read; a sentence
// that is not understood leaves nothing out.
import { norm } from "@/lib/pricing/cardtext";

export interface Limits {
  /** First and last year they want. */
  from: number; to: number;
  /** "only" the women's game, "no" when they say so, "" when they say nothing. */
  women: "" | "only" | "no";
  raw: boolean; slab: boolean; common: boolean; modern: boolean; vintage: boolean;
  /** They are there for piles. Anything else goes to them last. */
  pile: boolean;
  /** Sports the sentence names. Empty: none. */
  sports: string[];
  /** "Detroit baseball": players of that town. */
  town: string;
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
function read(line: string): Limits {
  const t = norm(line), has = (re: RegExp) => re.test(t), year = (re: string) => Number(new RegExp(re).exec(t)?.[1] ?? 0);
  // Only when no other years are wanted as well: "any year", "Lions, any year. Others before 2000".
  const any = has(/\b(any|all|every) (year|era)s?\b|\bmostly\b|\bfirst\b/);
  const decades = [...t.matchAll(new RegExp(`\\b(?:(${Object.keys(DECADES).join("|")})|(?:19|20)?([2-9]0) ?s)\\b`, "g"))].map((m) => (m[1] ? DECADES[m[1]] : 1900 + Number(m[2])));
  const span = new RegExp(`\\b${YEAR} (?:to|through|until|till) ${YEAR}\\b`).exec(t) ?? new RegExp(`\\b${YEAR}\\s*[-–]\\s*${YEAR}\\b`).exec(line);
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
    from, to, women,
    raw: has(/\bno raw\b|\b(slabs?|slabbed|graded)( cards?)? (only|please)\b|\bonly (slabs?|slabbed|graded)\b/), slab: has(/\bno (slabs?|graded)\b|\braw( cards?)? only\b|\bonly raw\b/),
    common: has(/\bno (commons|bulk|base)\b/), modern: has(/\b(no|not) modern\b|\bvintage only\b|\bonly vintage\b/), vintage: has(/\bno vintage\b|\bmodern only\b|\bonly modern\b/),
    pile: has(/\b(bulk|commons|fillers?|by the (box|pound|inch|foot))\b/) && !has(/\bno (commons|bulk)\b/),
    sports: [...new Set(t.match(new RegExp(`\\b(${SPORTS})\\b`, "g")) ?? [])],
    town: new RegExp(`\\b(detroit|chicago|cleveland|boston|dallas|philadelphia|pittsburgh|milwaukee|minnesota) (?:${SPORTS})\\b`).exec(t)?.[1] ?? "",
  };
}

const WOMEN = /\b(wnba|womens?|caitlin clark|angel reese|paige bueckers|sabrina ionescu|a ?ja wilson|breanna stewart|cameron brink|juju watkins|diana taurasi|sue bird|candace parker|maya moore|arike ogunbowale|kelsey plum|trinity rodman|alex morgan|sophia smith|lisa leslie|sheryl swoopes)\b/;
interface Wanted { kinds: readonly string[]; era: string; year: number | null; words: string; towns: readonly string[]; slab: boolean; sealed: boolean; bulk: boolean }
const ERA_YEARS: Record<string, [number, number]> = { old: [0, 1979], "80s": [1980, 1999], "00s": [2000, 2009], new: [2010, 9999] };
/** Whether the words say no to this card. A card that does not say its year is not refused for it. */
export function leavesOut(l: Limits, t: Wanted): boolean {
  const pokemon = t.kinds[0]?.startsWith("pokemon");
  // Prizm, Optic and Mosaic have no year on many a label, and none of them is old.
  const [first, last] = t.year ? [t.year, t.year] : (!pokemon && ERA_YEARS[t.era]) || (/\b(prizm|optic|mosaic)\b/.test(t.words) ? [2012, 9999] : [0, 9999]);
  if (last < l.from || first > l.to) return true;
  if ((t.kinds.includes("basketball") || t.kinds.includes("soccer")) && l.women && (l.women === "only") !== WOMEN.test(t.words)) return true;
  if (!t.sealed && (t.slab ? l.slab : l.raw)) return true;
  if (t.bulk && l.common) return true;
  if (l.modern && (pokemon ? t.kinds.includes("pokemon:new") : first >= 2000)) return true;
  if (l.vintage && (pokemon ? t.kinds.includes("pokemon:old") : last < 1980)) return true;
  if (l.town && t.towns.length > 0 && !t.towns.some((x) => norm(x) === l.town)) return true;
  // "Fifties and sixties baseball" with "vintage sports" tapped is baseball.
  return l.sports.length > 0 && t.kinds.includes("sport:old") && !t.kinds.some((k) => l.sports.includes(k));
}
