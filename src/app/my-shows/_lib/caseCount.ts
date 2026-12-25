import { plural } from "@/components/format";
import type { CaseCount } from "@/lib/data";
import { piecesToo } from "@/lib/several";
import { NO_CARDS_LINE } from "@/lib/tables/none";

/** "4 cards in your case, 2 sold or traded": the same two numbers wherever a case is counted. "156 cards, 157 pieces" where one is there twice. */
export function caseCount({ there, gone, pieces = there }: CaseCount, /** The table has said that it sells no cards. */ none = false): string {
  if (none && !there && !gone) return NO_CARDS_LINE;
  if (!there && !gone) return "Your case is empty";
  return `${there ? `${plural(there, "card")}${piecesToo(there, pieces)} in` : "No cards left in"} your case${gone ? `, ${gone.toLocaleString("en-US")} sold or traded` : ""}`;
}
