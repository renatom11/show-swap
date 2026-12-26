// A search in small letters, as a name to read.
const words = (s: string) => new Set(s.split(" "));

const UPPER = words("psa bgs cgc sgc nm lp mp vmax vstar gx rc sp xrc");
/** "charizard base 4 102 psa 9" -> "Charizard Base 4/102 PSA 9". */
export function properLabel(typed: string): string {
  return typed
    .replaceAll("\n", " or ")
    .split(" ")
    .map((w) => (UPPER.has(w) ? w.toUpperCase() : w === "ex" || w === "or" ? w : w.charAt(0).toUpperCase() + w.slice(1).replace(/^c[a-z]/, (c) => (/^mc[a-z]{3}/.test(w) ? c.charAt(0) + c.charAt(1).toUpperCase() : c))))
    .join(" ")
    .replace(/\b(\d{1,3}) (\d{2,3})\b/g, "$1/$2");
}
