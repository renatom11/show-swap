// A card that was typed as one line before lines were read as they are now: its maker, year and "rookie" are still part of its name. What it
// would be if the same words were typed today. Pure, and only ever offered: they are the vendor's words (src/lib/data/read-again.ts).
import type { Card } from "@/lib/types";
import { readWhole } from "./card";
import { LINE_MAX, MAKERS, lineAbout } from "./line";
import { isNonSport } from "./nonsport";
import { readSaid } from "./year";

export type Read = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade">;
export type Better = Pick<Read, "name" | "set_name" | "card_number" | "year" | "variant"> & { /** Only when the card had none. */ category?: string; condition?: string };
const same = (a: unknown, b: unknown) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
const again = (c: Read, name = c.name) => readWhole(name, LINE_MAX, c.category);

/** Null when nothing gets better, or a word would be lost: what is taken out of the name goes into a field that was empty, or stands there already. */
export function betterOf(c: Read): Better | null {
  // "PR-FR" and "NM-MT" were cut in two once.
  let name = c.name.replace(c.condition === "PR" ? /\s-FR$/ : c.condition === "NM" ? /\s-MT$/ : /$^/, "");
  // "71 Munson", when Topps was taken out from between them.
  const short = !c.year && MAKERS.test(c.set_name) && /^['’]?(\d\d)\s+(?=\p{L})(.+)$/u.exec(name);
  if (short) name = `${short[1]} ${c.set_name} ${short[2]}`;
  const r = again(c, name);
  // A sport that is taken out of the name has to stand in the card already.
  if (r.sport && c.category && !same(r.sport, c.category)) return null;
  const out: Record<string, unknown> = r.sport && !c.category ? { category: r.sport } : {};
  if (r.copies || r.flaw || (r.grade && !(same(r.grade, c.grade) && same(r.grader, c.grader)))) return null;
  for (const f of ["set_name", "card_number", "year", "variant"] as const) {
    if (r[f] && c[f] && !same(r[f], c[f])) return null;
    out[f] = c[f] || r[f];
  }
  return r.name.length < c.name.length ? ({ name: r.name, ...out } as Better) : null;
}
/** The same, and the year of "Yaz 67" and the G of "Robinson G" too. Only for the vendor's own cards, and only when nobody could read a number there. */
export function betterOwn(c: Read): Better | null {
  const b = betterOf(c), now = { ...c, ...b }, said = readSaid(now, true);
  if (!said || said.name === now.name || said.name.length >= c.name.length) return b;
  const { set_name, card_number, variant } = now;
  return { ...b, name: said.name, set_name, card_number, variant, year: said.year, ...(said.condition !== c.condition ? { condition: said.condition } : {}) };
}
/** What the name says about its shape, when nothing else does: the page with the lines on it has always shown that. */
export function shapeOf(c: Read): Pick<Read, "condition" | "grader" | "grade"> | null {
  if (c.condition || c.grade || c.grader) return null;
  const { condition, grader, grade } = again(c);
  return condition || grade ? { condition, grader, grade } : null;
}
export const isMisfiled = (c: Read): boolean => c.category !== "Non-sport" && isNonSport(`${c.name} ${c.set_name}`);
/** What stands under the name, with its shape. */
export const aboutOf = (c: Read, b: Better = c): string => [lineAbout({ ...b, copies: 1 }), c.grade ? `${c.grader} ${c.grade}`.trim() : b.condition ?? c.condition, b !== c && b.category].filter(Boolean).join(", ");
/** What is printed on a card, for another copy of it: from a name that still has its maker and "rookie" in it, what is read out of it today. */
export function printOnly<C extends Pick<Read, "name" | "category" | "set_name" | "card_number" | "year" | "variant">>(c: C): C {
  const b = betterOf({ condition: "", grader: "", grade: "", ...c });
  return b ? { ...c, ...b } : c;
}
