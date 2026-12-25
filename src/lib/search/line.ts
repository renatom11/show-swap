// A line of somebody's list, "PSA 10 Luka Doncic Prizm rookie" or "Charizard 4/102 LP": what in it is not the card itself. The words of a search
// all have to be on the card; of a line, "rookie" need not be, because few vendors write it (src/lib/data/want-match.ts decides with this). Pure text.
import { tokenize } from "./match";
import { BRANDS } from "./words";

const ROOKIE = /^(?:rookies?|rcs?)$/;
export const saysRookie = (text: string): boolean => /\b(?:rookies?|rcs?)\b/i.test(text);
const COMPANY = "psa|bgs|bvg|beckett|cgc|sgc|tag|hga|csg", GRADE = /^(?:10|[1-9](?:\.5)?)$/;
const COMPANIES = new RegExp(`^(?:${COMPANY})$`), GLUED = new RegExp(`^(?:${COMPANY})(?:10|[1-9](?:\\.5)?)$`);
const GRADED = new RegExp(`\\b(?:${COMPANY})[\\s-]*(?:(?:gem|mint|mt|nm)[\\s-]*)*(10|[1-9](?:\\.5)?)(?![\\d./])`, "i");
const STATE = new Set("nm lp mp hp dmg mint gem near raw ungraded graded slab slabbed played lightly moderately heavily damaged".split(" "));

/** The card in the line, and what is only said about the copy, in the words of the line: its grade, its condition, "rookie", how many. */
export function partsOfLine(line: string): { card: string; copy: string } {
  const card: string[] = [], copy: string[] = [], all = line.trim().split(/\s+/);
  let after = false;
  all.forEach((word, i) => {
    const is = tokenize(word).map((t) => {
      // "Tag Team" is on cards of two Pokemon.
      if ((COMPANIES.test(t) && (t !== "tag" || GRADE.test(tokenize(all[i + 1])[0] ?? ""))) || t === "gem" || t === "mint") return (after = true);
      // The number after "PSA" is a grade, the 4 of "LP 4/102" is not.
      return GLUED.test(t) || STATE.has(t) || ROOKIE.test(t) || (after && GRADE.test(t));
    });
    const about = is.length > 0 && is.every(Boolean);
    if (!about) after = false;
    (about ? copy : card).push(word);
  });
  return { card: card.join(" "), copy: copy.join(" ") };
}
/** "PSA 10", "BGS 9.5": the grade. The company is a word like the others. */
export const gradeIn = (line: string): number | null => { const m = GRADED.exec(line); return m && Number(m[1]); };
/** Without "rookie". "" when the line has no such word. */
export const withoutRookie = (line: string): string => { return tokenize(line).some((t) => ROOKIE.test(t)) ? line.split(/\s+/).filter((w) => !tokenize(w).some((t) => ROOKIE.test(t))).join(" ") : ""; };
const MAKERS = new Set(`${BRANDS} prism optic mosaic chrome heritage update`.split(" "));
/** "Luka Prizm" or "Luka 280" says which card. "Michael Jordan" does not: without "rookie" that is every card of his. */
export const saysWhich = (line: string): boolean => tokenize(partsOfLine(line).card).some((t) => MAKERS.has(t) || /^[a-z]{0,3}\d/.test(t));
