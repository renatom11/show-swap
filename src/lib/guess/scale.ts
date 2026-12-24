// "Guess the grade": which slabs can be guessed fairly, the grades there are to pick from, and what the page may say about the card before
// somebody has guessed. Pure.
import { gradeQualifier, parseGrade } from "@/lib/importers/normalize";
import type { Card } from "@/lib/types";

/** 10 down to 1 in halves. */
const HALVES = Array.from({ length: 19 }, (_, i) => 10 - i / 2);
/** Graders whose numbers we know. PSA and TAG have no 9.5. Never change the order: a kept guess holds the place in this list. */
export const COMPANIES = ["PSA", "BGS", "BVG", "CGC", "CSG", "SGC", "HGA", "TAG"] as const;
export type Company = (typeof COMPANIES)[number];
const NO_NINE_AND_A_HALF: readonly Company[] = ["PSA", "TAG"];
/** The buttons. They depend on the company alone, which anybody sees by the shape of the slab, and never on the grade. */
export const gradesOf = (company: Company): number[] => (NO_NINE_AND_A_HALF.includes(company) ? HALVES.filter((g) => g !== 9.5) : HALVES);
export const isCompany = (s: string): s is Company => (COMPANIES as readonly string[]).includes(s);

/** Everything beside a plain number: no number at all, a grade for the autograph, a flaw named beside it, a card that was changed. */
const NOT_PLAIN = /auth|auto|alter|trim|restor|evidence|miscut|dna|min(imum)?\.?\s*size|\bN\d\b|\bJSA\b/i;
/** The company and the number, or null: then nobody could guess it fairly. */
export function fairGrade(card: Pick<Card, "grader" | "grade">): { company: Company; grade: number } | null {
  const said = `${card.grader} ${card.grade}`, { grader, grade } = parseGrade(card.grade, card.grader), n = Number(grade);
  if (!isCompany(grader) || !grade || NOT_PLAIN.test(said) || gradeQualifier(card.grade)) return null;
  // "9.5/10", "8 9 9 8": subgrades or two grades, and which one is meant is not for us to say.
  if ((card.grade.match(/\d+(\.\d+)?/g) ?? []).length !== 1) return null;
  return gradesOf(grader).includes(n) ? { company: grader, grade: n } : null;
}

const CO = "(?:PSA(?:/DNA)?|BGS|BVG|BCCG|Beckett|CGC|CSG|SGC|HGA|GMA)", WORDS = "(?:gem|mint|mt|nm|ex|vg|good|fair|poor|perfect|pristine|near|black|gold|label|[-+/\\s])*";
const NUM = "(?:10|[1-9])(?:\\.[05])?(?![\\d/.])";
const GIVES_AWAY = [
  // "Tag Team" is a kind of Pokemon card.
  new RegExp(`\\bTAG\\b${WORDS}${NUM}`, "g"),
  new RegExp(`\\b${CO}(?![a-z])[\\s:#-]*${WORDS}(?:${NUM})?\\+?(?:[-/\\s]*\\b(?:gem|mint|mt|nm|ex|vg)\\b)*`, "gi"),
  new RegExp(`\\b(?:gem\\s*[-/]?\\s*(?:mint|mt)|pristine|perfect|nm\\s*[-/]?\\s*mt\\+?|near\\s+mint|mint|graded?|grade)[\\s:#-]*${NUM}`, "gi"),
  /\b(?:gem\s*[-/]?\s*(?:mint|mt)|black\s+label)\b/gi,
  // "8 PSA", "8/10", "NM-MT", "VG-EX 4", "graded eight", and what looks the slab up: "cert 87654321", "Pop 12".
  new RegExp(`(?<![\\d/.#])${NUM}\\s*\\(?${CO}\\)?(?![a-z])`, "gi"), /(?<![\d/.])(?:10|[1-9])(?:\.5)?\/10(?![\d/%])/g,
  /\b(?:nm|ex|vg)\s*[-/]\s*(?:mt|mint|ex|nm)\+?(?![a-z])|\b(?:nm|vg|near\s+mint)(?:\s*[-/]\s*(?:mt|mint))?\b\+?/gi,
  /\b(?:excellent|very\s+good|good|fair|poor)\s+(?:10|[1-9])(?:\.5)?(?![\d/.])/gi, /\bgraded?\s+(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/gi,
  /\bcert(?:ificate|ification)?\.?(?:\s*(?:no|number|#))?[\s.:#]*\d+|#?\b\d{7,10}\b/gi, /\bpop(?:ulation)?\.?[\s:]*\d+/gi,
];
/** Names come from imports and may say "Charizard PSA 8". What is left says which card it is and nothing about its label. */
export const unlabelled = (text: string): string =>
  GIVES_AWAY.reduce((t, re) => t.replace(re, " "), text).replace(/\(\s*\)|\[\s*\]/g, " ").replace(/\s+([,.;])/g, "$1").replace(/\s+/g, " ").replace(/^[\s,;:#+-]+|[\s,;:+-]+$/g, "");

/** Enough to know that they look at the right one. Not the grade, the number of the label, the picture (it often shows the label) or the value. */
export function cardOnTable(c: Pick<Card, "name" | "set_name" | "card_number" | "variant" | "year"> & { grade?: string }): { name: string; line: string } {
  // "Charizard 8", "Charizard (8)", "P8": nobody can tell from the outside what such a number is, but here the grade is known. It just goes.
  const n = /\d+(\.5)?/.exec(c.grade ?? "")?.[0], bare = n && new RegExp(`(?<![\\w/.#-])[(\\[]?[pbcs]?${n.replace(".", "\\.")}(?:\\.0)?[)\\]]?(?![\\w/.%-])`, "gi");
  const plain = (text: string) => unlabelled(bare ? unlabelled(text).replace(bare, " ") : text);
  const no = plain(c.card_number.trim()) || c.card_number.trim().split(/\s/)[0], set = unlabelled(c.set_name);
  const line = [c.year && !set.startsWith(String(c.year)) ? String(c.year) : "", set, no && (/^[#A-Z]/i.test(no) ? no : `#${no}`), plain(c.variant)].filter(Boolean).join(" ");
  return { name: plain(c.name) || "The card in the slab", line };
}
