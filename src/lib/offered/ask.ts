// The question about a card, as it goes from the phone to the server: src/app/my-shows/[slug]/who/route.ts for the vendor, and
// src/app/shows/[slug]/live/route.ts for somebody who helps at the table.
import { plainText } from "@/lib/plain-text";
import { LINE_MAX } from "@/lib/tables/line";
import type { Shape } from "./match";

export interface Asked { text: string; of: number; shape: Shape | null }
export const askQuery = ({ text, of, shape }: Asked) => new URLSearchParams({ offer: text.slice(0, LINE_MAX), of: String(of), ...(shape && { grader: shape.grader, grade: shape.grade, condition: shape.condition }) }).toString();
export function readAsk(ask: URLSearchParams): Asked {
  const word = (key: string, max: number) => plainText(ask.get(key) ?? "").trim().slice(0, max), of = Number(ask.get("of"));
  const shape = { grader: word("grader", 12), grade: word("grade", 8), condition: word("condition", 20) };
  return { text: word("offer", LINE_MAX), of: Number.isSafeInteger(of) ? of : 0, shape: shape.grade || shape.condition ? shape : null };
}
