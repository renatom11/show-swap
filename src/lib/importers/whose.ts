// Whose figure the market column of a file is. Only when the headings themselves are the app's: somebody who says "this is from Collectr" about
// a sheet of their own does not put Collectr's name on their numbers. Collectr is the only app whose own headings are known from real files
// (FORMATS.md); the layouts of the others are partly guessed.
import { collectr } from "./collectr";
import { normalizeHeader } from "./columns";

/** "collectr 2026-12-20", from "Market Price (As of 2026-12-20)"; "collectr" when the file has no day, or one that has not come yet. */
export function marketFrom(headers: readonly string[]): string {
  const column = headers.find((h) => normalizeHeader(h) === "market price");
  if (column === undefined || collectr.detect([...headers]) < 0.85) return "";
  const day = /\bas of (20\d\d-\d\d-\d\d)\b/i.exec(column)?.[1] ?? "", at = Date.parse(day);
  // A day ahead of ours is still today somewhere.
  return at < Date.now() + 86_400_000 && new Date(at).toISOString().startsWith(day) ? `collectr ${day}` : "collectr";
}
