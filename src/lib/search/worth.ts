// "What is it worth?" answered without a number of our own: what a figure on a card's page is for, and where recent sales of a card stand that nobody here
// has. ShowSwap never says what somebody's card is worth. Pure.
import { isGraded, isSealed } from "@/lib/pricing/cardtext";
import type { PriceableCard } from "@/lib/pricing/types";
import { normalizeText } from "@/lib/db/text";

type Copy = Pick<PriceableCard, "name" | "variant" | "grader" | "grade">;
const GRADE = /(?<![\p{L}\d])(psa|bgs|bvg|beckett|cgc|sgc|csg|hga|tag)[\s-]*(10|[1-9](?:\.5)?)(?![\d.])/iu;
/** "PSA 9" */
export const heldAs = (c: Pick<Copy, "grader" | "grade">): string => (c.grader.trim() ? `${c.grader} ${c.grade}`.trim() : "");
const a = (grade: string) => (/^[hsaeio]/i.test(grade) ? "an" : "a") + ` ${grade}`;

/** Under a figure on the page of one card, and in no list. "" for a sealed box. */
export function figureIsFor(c: Copy): string {
  if (isSealed(c as PriceableCard)) return "";
  if (!isGraded(c)) return "Condition changes this a lot.";
  return `This is for ${heldAs(c) && c.grade.trim() ? a(heldAs(c)) : "this one"} in its case. The same card loose, or with another number, can be worth much less or much more.`;
}

/** "1986 Fleer Michael Jordan psa 8" is a card and a grade. Null: there is no grade in it, or nothing else. */
export function gradeIn(q: string): { grade: string; rest: string } | null {
  const m = GRADE.exec(q);
  if (!m) return null;
  const rest = `${q.slice(0, m.index)} ${q.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim();
  return rest ? { grade: `${m[1].length > 3 ? "Beckett" : m[1].toUpperCase()} ${m[2]}`, rest } : null;
}
/** Above the same card in other grades. `cards`: the ones on the page, `total`: all of them. */
export function otherGrades(grade: string, cards: readonly Pick<Copy, "grader" | "grade">[], total: number): string {
  if (total > 1 || !cards.length) return `No ${grade} here. These have another grade, or none.`;
  return `No ${grade} here. This one ${heldAs(cards[0]) ? `is ${a(heldAs(cards[0]))}` : "is loose, without a grade"}.`;
}

/** Somebody typed one card and not only a name: a year or a number and something with it, or four words. */
export function isOneCard(q: string): boolean {
  const words = normalizeText(q).trim().split(/\s+/).filter(Boolean);
  return words.some((w) => /\p{L}{2}/u.test(w)) && (words.length > 3 || (words.length > 1 && words.some((w) => /\d/.test(w))));
}
