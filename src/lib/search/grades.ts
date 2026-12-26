// "PSA 9 or 10", "psa 9 10", "psa 9/10", "psa 9+", "9 and up": more than one grade in a search. One grade, "psa 9", is looked for as words like
// any other, and "9/10" alone is the number of a card. Pure text.
import { normalizeText } from "@/lib/db/text";

export interface Grades {
  /** "PSA", or "" for whoever graded it. */
  by: string;
  of: readonly number[];
  /** The one in `of` and every better one. */
  up?: true;
}
export const NINE_UP: Grades = { by: "", of: [9], up: true }, ONLY_TEN: Grades = { by: "", of: [10] };

const N = String.raw`(10|[1-9](?:\.5)?)`, BY = "psa|bgs|beckett|bvg|cgc|sgc|csg|hga|tag";
/** Not a longer number, nor the first half of "9/102". */
const WHOLE = String.raw`(?!\d|\.\d|\s*%)`, NO_CARD = String.raw`(?!\s*\/\s*\d)`;
const HEAD = new RegExp(String.raw`(?<![\p{L}\d$])(${BY}|graded|grades?|slabs?|slabbed)[\s-]*${N}${WHOLE}`, "giu");
const NEXT = new RegExp(String.raw`^(\s*[,/&–-]\s*(?:(?:or|and)\s+)?|\s+(?:or|and|to)\s+|\s+)(?:(${BY})[\s-]*)?${N}${WHOLE}${NO_CARD}(?![\p{L}])`, "iu");
/** Not "psa 9 up to $40" or "psa 9 and over $50". */
const UP = /^(?:\s*\+|\s+(?:(?:and|or|&)\s+)?up|\s+(?:and|or|&)\s+(?:better|higher|above|over))(?![\p{L}\d])(?!\s*(?:\$|\d|to\b))/iu;
/** Without a word for a slab only from 7 on, and not where it is an age, a place or a sum: "for 8 and up", "bin 9+". */
const BARE = new RegExp(String.raw`(?<![\p{L}\d$#./,-]|\$\s)(?<!(?<!\p{L})(?:ages?|aged|for|kids?|children|box|bin|booth|table|row|no|number|under|over|than|least|most)\s+)(10|[7-9](?:\.5)?)(?=\s*\+|\s+(?:and|or|&)\s)`, "giu");
const same = (a: string) => (/^beckett$/i.test(a) ? "BGS" : a.toUpperCase());
const steps = (a: number, b: number) => Array.from({ length: (Math.max(a, b) - Math.min(a, b)) * 2 + 1 }, (_, i) => Math.min(a, b) + i / 2);

/** The grades in a search and what is around them. Null: none, or only one of one company. */
export function gradesIn(q: string): { grades: Grades; before: string; after: string } | null {
  const out = (m: RegExpMatchArray, end: number, grades: Grades) => ({ grades, before: q.slice(0, m.index), after: q.slice(end) });
  const upFrom = (by: string, n: number): Grades => (n === 10 ? { by, of: [10] } : { by, of: [n], up: true });
  for (const m of q.matchAll(HEAD)) {
    const by = new RegExp(`^(?:${BY})$`, "i").test(m[1]) ? same(m[1]) : "", of = [Number(m[2])];
    let end = m.index + m[0].length;
    for (let n = NEXT.exec(q.slice(end)); n; n = NEXT.exec(q.slice(end))) {
      const last = of[of.length - 1], to = Number(n[3]), sep = n[1].trim().toLowerCase(), near = to !== last && Math.abs(to - last) <= 1;
      // "Charizard PSA 9 4" is number 4, and "psa 10 or bgs 9.5" is two companies.
      if ((n[2] && same(n[2]) !== by) || ((sep === "" || sep === "/") && !near && !n[2]) || (/^[–-]$/.test(sep) && to <= last)) break;
      of.push(...(/^(?:to|[–-])$/.test(sep) ? steps(last, to) : [to]));
      end += n[0].length;
    }
    const up = UP.exec(q.slice(end));
    if (up) return out(m, end + up[0].length, upFrom(by, Math.min(...of)));
    if (of.length > 1 || (!by && of[0] === 10 && !/^\s*[\p{L}\d/]*\/\d/u.test(q.slice(end)))) return out(m, end, { by, of: [...new Set(of)].sort((a, b) => a - b) });
  }
  for (const m of q.matchAll(BARE)) {
    const end = m.index + m[0].length, up = UP.exec(q.slice(end));
    if (up && !/^\s*(?:dollars?|bucks|usd|years?|yrs?)(?!\p{L})/iu.test(q.slice(end + up[0].length))) return out(m, end + up[0].length, upFrom("", Number(m[1])));
  }
  return null;
}

/** "PSA 9 or 10", "graded 9 and up" */
export function gradeWords({ by, of, up }: Grades): string {
  const n = of.length > 1 ? `${of.slice(0, -1).join(", ")} or ${of[of.length - 1]}` : `${of[0]}${up ? " and up" : ""}`;
  return `${by || "graded"} ${n}`;
}
/** In the address of a page: "10", "9-up", "psa-9-10". "1" was "graded" before, and is it still. */
export const gradeParam = ({ by, of, up }: Grades): string => [by.toLowerCase(), ...of, up ? "up" : ""].filter(Boolean).join("-");
export function readGrades(param: string): Grades | undefined {
  const m = new RegExp(String.raw`^(?:(${BY})-)?((?:10|[1-9](?:\.5)?)(?:-(?:10|[1-9](?:\.5)?))*)(-up)?$`).exec(param);
  if (!m || param === "1") return undefined;
  const of = [...new Set(m[2].split("-").map(Number))].sort((a, b) => a - b), by = m[1] ? same(m[1]) : "";
  return m[3] ? { by, of: [of[0]], up: true } : { by, of };
}

/** SGC graded up to 100 for years. */
const OLD_SGC: Record<number, number> = { 100: 10, 98: 10, 96: 9, 92: 8.5, 88: 8, 86: 7.5, 84: 7, 80: 6, 70: 5.5, 60: 5, 50: 4, 40: 3, 30: 2, 20: 1.5 };
export function fitsGrades(g: Grades, c: { grader: string; grade: string }): boolean {
  if (!c.grader || (g.by && same(normalizeText(c.grader).split(" ")[0]) !== g.by)) return false;
  const said = Number(/\d+(?:\.\d+)?/.exec(c.grade)?.[0] ?? NaN), n = said > 10 ? (OLD_SGC[said] ?? 0) : said;
  return g.up ? n >= g.of[0] : g.of.includes(n);
}
