import { plural } from "@/components/format";
import type { CaseCount } from "@/lib/data";

/** "4 cards in your case, 2 sold or traded": the same two numbers wherever a case is counted. */
export function caseCount({ there, gone }: CaseCount): string {
  if (!there && !gone) return "Your case is empty";
  return `${there ? `${plural(there, "card")} in` : "No cards left in"} your case${gone ? `, ${gone.toLocaleString("en-US")} sold or traded` : ""}`;
}
