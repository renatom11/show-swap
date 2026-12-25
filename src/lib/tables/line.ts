// "charizard base psa 6", as somebody behind a table types it or says it into the keyboard, taken apart into the parts of a card.
// Pure text: the phone uses it to know whether a grade is still missing, the server to write the card.
import { properLabel } from "@/lib/search/label";

export interface CardLine { name: string; set_name: string; card_number: string; year: number | null; grader: string; grade: string; condition: string }
export const LINE_MAX = 120;
/** What a tap offers. The four companies nearly every slab is from. */
export const LINE_GRADERS = ["PSA", "BGS", "CGC", "SGC"] as const;
export const LINE_CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"] as const;
export const LINE_GRADES = ["10", "9.5", "9", "8.5", "8", "7", "6", "5", "4", "3", "2", "1"] as const;

const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const CONDITION: [RegExp, string][] = [
  [/\b(?:nm(?:\/m| ?mt)?|near mint)\b/i, "NM"], [/\b(?:lp|light(?:ly)? played?)\b/i, "LP"], [/\b(?:mp|moderate(?:ly)? played?)\b/i, "MP"], [/\b(?:hp|heav(?:y|ily) played?)\b/i, "HP"], [/\b(?:dmg|damaged)\b/i, "DMG"],
];
const COMPANY = "(psa|bgs|beckett|bvg|cgc|sgc|tag|csg)";
const GRADE = new RegExp(`\\b${COMPANY}\\s*(?:(?:gem )?(?:mint|mt)\\s*)?(10|[1-9](?:\\.5)?)(?!\\d|[./]\\d)`, "i");
const flat = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim();

/** ShowSwap carries no prices. Narrower than for a sentence: "Topps 100" is a card, and so is "2K Sports". */
export const lineHasPrice = (text: string) => /[$€£¥]|\b\d+\s*(?:dollars?|bucks|usd|obo)\b|\busd\s*\d|@\s*\d|\b(?:paid|asking|sold|bought)\s+(?:for\s+|at\s+)?\d|\bfor\s+\d+(?:[.,]\d+)?\s*$|\b\d+[.,]\d+k\b/i.test(text);

export function readLine(text: string): CardLine {
  let t = flat(text).slice(0, LINE_MAX);
  // As a phone writes what it hears: "p s a six", "number four", "nine point five".
  t = t.replace(/\b([pbcs])[. ]+([sg])[. ]+([asc])\b\.?/gi, (all, a: string, b: string, c: string) => (/^(psa|bgs|cgc|sgc)$/i.test(a + b + c) ? a + b + c : all));
  t = t.replace(new RegExp(`\\b${COMPANY}\\s+(${NUMBERS.join("|")})(\\s+point five|\\s+and a half)?\\b`, "gi"), (_, g: string, n: string, half?: string) => `${g} ${NUMBERS.indexOf(n.toLowerCase()) + 1}${half ? ".5" : ""}`);
  const out: CardLine = { name: "", set_name: "", card_number: "", year: null, grader: "", grade: "", condition: "" };
  const g = GRADE.exec(t);
  if (g) {
    out.grader = g[1].toLowerCase() === "beckett" ? "BGS" : g[1].toUpperCase();
    out.grade = g[2];
    t = cut(t, g);
  } else {
    for (const [re, value] of CONDITION) {
      const c = re.exec(t);
      if (c) { out.condition = value; t = cut(t, c); break; }
    }
  }
  const no = /(?:^|\s)(?:#\s?|(?:number|no\.?)\s+)([a-z]{0,4}-?\d{1,4}[a-z]?(?:\/[a-z]{0,3}\d{1,4})?)(?=\s|$)/i.exec(t) ?? /(?:^|\s)([a-z]{0,3}\d{1,3}\/[a-z]{0,3}\d{2,3})(?=\s|$)/i.exec(t);
  if (no) { out.card_number = no[1].toUpperCase(); t = cut(t, no); }
  const year = /(?:^|\s)((?:19[0-9]|20[0-4])\d)(?:-\d\d)?(?=\s|$)/.exec(t);
  // "1999 psa 9" is no card without its year.
  if (year && cut(t, year)) { out.year = Number(year[1]); t = cut(t, year); }
  t = flat(t.replace(/^[\s,.;:-]+|\s+[.,;:-]+$|[\s,;:-]+$/g, ""));
  // Typed in small letters, or in capitals all through.
  out.name = t === t.toLowerCase() || (t === t.toUpperCase() && t.length > 5) ? properLabel(t.toLowerCase()) : t;
  return out;
}
const cut = (t: string, m: RegExpExecArray) => flat(`${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`);
/** Somebody has said what shape it is in. */
export const isGradedLine = (l: Pick<CardLine, "grade" | "condition">) => Boolean(l.grade || l.condition);
/** A line of "I bought it" (src/components/offered). It goes the way of the quick table's, and its key says that it is none of its first cards. */
export const BOUGHT = "b-";
export const isBought = (l: { key: string }) => l.key.startsWith(BOUGHT);
