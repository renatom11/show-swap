// Can two descriptions be one card? What both of them say must agree: a 1978 is never a 1977, whatever else is alike. What only one of them
// says is no difference, but nobody can be sure then, so a person is asked (data/import-same.ts). Pure.
import { baseName, cardText, finishOf, languageOf, norm, numberKey, sameName, setKey, specialsDiffer, tokens } from "@/lib/pricing/cardtext";
import type { PriceableCard } from "@/lib/pricing/types";
import { isSport } from "@/lib/boxes/sets";
import { gradeFromTitle, parseYear, splitTitle } from "@/lib/importers/normalize";
import { sameCondition } from "@/lib/shape";
import { readWhole } from "@/lib/tables/card";
import { MAKERS, sportIn } from "@/lib/tables/line";
import { normCert } from "@/lib/scan/cert";
import type { ImportedCard } from "@/lib/importers/types";

export type Text = Pick<ImportedCard, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "cert_number">;
export interface Look { card: PriceableCard; name: string; number: string; set: string; cert: string; condition: string; /** One, or both of a season. */ years: number[]; /** What it says about its printing, without the finish. */ print: string[] }

const YEAR = /\b(1[89]\d\d|20\d\d)\s?[-/–]\s?(\d\d)\b/;
/** Say nothing about which printing it is, or are looked at by themselves (finishOf, specialsDiffer). */
const NO_PRINT = /^(rookie|rc|card|holo|foil|holofoil|holographic|normal|regular|non|base|reverse|rev|1st|first|ed|edition|unlimited|rare|the|version|parallel|jp|japanese|english)$/;
const PRINT: Record<string, string> = { alternate: "alt", autograph: "auto", autographed: "auto", signed: "auto", refractors: "refractor", prizms: "prizm" };

export function look(c: Text): Look {
  // A whole title in the name, as eBay has it: the number is in there.
  const title = c.card_number || c.set_name ? null : splitTitle(c.name);
  // A line from a list that was read before the set and the maker came out of the name.
  const line = c.set_name ? null : readWhole(title?.name ?? c.name, 200);
  const said = c.grader || c.grade ? {} : gradeFromTitle(c.name);
  const card: PriceableCard = { ...c, ...said, id: 0, source: "generic", market_cents: null };
  const season = YEAR.exec(`${c.set_name} ${c.name}`), year = c.year ?? parseYear(c.set_name) ?? parseYear(c.name);
  return {
    card, name: baseName(line?.set_name ? line.name : (c.set_name && sportIn(c.name)?.name) || (title?.name ?? c.name)), number: numberKey(c.card_number || title?.number || ""),
    set: setKey(c.set_name || line?.set_name || ""), cert: c.cert_number && normCert(c.cert_number), condition: c.condition,
    // "1986-87 Fleer" is a 1986 on one list and a 1987 on another.
    years: season && (!year || year === Number(season[1]) || year === Number(season[1]) + 1) ? [Number(season[1]), Number(season[1]) + 1] : year ? [year] : [],
    print: [...new Set(tokens(`${c.variant} ${line?.variant ?? ""} ${[...c.name.matchAll(/[([]([^)\]]*)[)\]]/g)].map((m) => m[1]).join(" ")}`).map((w) => PRINT[w] ?? w))].filter((w) => !NO_PRINT.test(w)),
  };
}

/** What two words for one thing tell: nothing in the way, nobody can tell, or two things. */
type Told = "same" | "open" | "differ";
const either = (a: string, b: string): Told => (a === b ? "same" : !a || !b ? "open" : "differ");
const within = (a: readonly string[], b: readonly string[]) => a.every((w) => b.includes(w));
const FILLER = /^(baseball|basketball|football|hockey|soccer|nfl|nba|mlb|nhl|cards?|the|set|base)$/;
const COMPANY = /^(topps|panini|fleer|upper|deck|donruss|leaf)$/, OWNER = /^(topps|panini)$/;
/** The words of a set beyond its maker make it another set of cards: Topps, Topps Chrome, Topps Traded. An app names a game's sets more loosely. */
function sets(a: Look, b: Look): Told {
  if (!a.set || !b.set || a.set === b.set) return either(a.set, b.set);
  const code = (s: string) => /^[a-z0-9]{1,4}$/.test(s); // "cmr" is short for a set and cannot be compared
  const x = tokens(a.set), y = tokens(b.set), [few, many] = x.length < y.length ? [x, y] : [y, x];
  const sport = [a, b].some((l) => (l.card.category ? isSport(l.card.category) : MAKERS.test(l.set)));
  if (!within(few, many)) return !sport && (code(a.set) || code(b.set)) ? "open" : "differ";
  const more = many.filter((w) => !few.includes(w) && !FILLER.test(w));
  // "Prizm" is Panini Prizm, and "Chrome" is Topps Chrome.
  if (more.every((w) => OWNER.test(w) || (COMPANY.test(w) && !few.some((f) => COMPANY.test(f))))) return "same";
  return sport || more.some((w) => /^(\d{1,2}|ii+|iv)$/.test(w)) ? "differ" : "open";
}
const SPORT = /^(baseball|basketball|football|hockey|soccer)$/;
const sportOf = (l: Look) => { const s = norm(l.card.category ?? ""); return SPORT.test(s) ? s : ""; };

const years = (a: number[], b: number[]): Told => (!a.length || !b.length ? (a.length === b.length ? "same" : "open") : a.some((y) => b.includes(y)) ? "same" : "differ");
const prints = (a: string[], b: string[]): Told => { const x = within(a, b), y = within(b, a); return x && y ? "same" : x || y ? "open" : "differ"; };
const shapes = (a: string, b: string): Told => (a && b ? (sameCondition(a, b) ? "same" : "differ") : either(a, b));
/** A first edition, a reverse holo, a stamp or another language: whoever has one says so. */
function finishes(a: Look, b: Look): Told {
  const f = finishOf(a.card), g = finishOf(b.card);
  return f.first !== g.first || f.reverse !== g.reverse || (f.plain && g.foil) || (f.foil && g.plain) || languageOf(a.card) !== languageOf(b.card) || specialsDiffer(cardText(a.card), cardText(b.card)) ? "differ" : "same";
}

/**
 * Null: they contradict each other in something that both say, or nothing says that they are one. Otherwise how many things only one of them
 * says: 0 is the same card. `byCert`: the same cert is the same slab, whatever was put right on it since.
 */
export function fits(a: Look, b: Look, byCert = false): number | null {
  const slab = a.cert !== "" && a.cert === b.cert;
  if (a.cert && b.cert && !slab) return null;
  let open = either(a.cert, b.cert) === "open" ? 1 : 0;
  const graders = either(a.card.grader.toUpperCase(), b.card.grader.toUpperCase()), exact = sameName(a.name, b.name, true);
  if (graders === "differ") return null;
  if (graders === "open") open++;
  // The cheap ones first: this runs for every card of a file.
  for (const tell of [
    () => (a.card.grade === b.card.grade ? "same" : "differ"), () => either(a.number, b.number), () => years(a.years, b.years), () => shapes(a.condition, b.condition),
    () => (exact ? "same" : sameName(a.name, b.name) ? "open" : "differ"), () => (either(sportOf(a), sportOf(b)) === "differ" ? "differ" : "same"),
    () => sets(a, b), () => prints(a.print, b.print), () => finishes(a, b),
  ] as (() => Told)[]) {
    const told = tell();
    if (told === "differ" && !(slab && byCert)) return null;
    if (told !== "same") open++;
  }
  // The same name alone says little: a number, a cert, or the very set with the very name.
  // A line of a sheet has often no more than a name and a year. The same line again is the same card, and one that only lacks the brand is asked about.
  const line = !byCert && exact && (open === 0 || (a.years.length > 0 && b.years.length > 0));
  return slab || line || (a.number && b.number) || (exact && a.set && b.set && sets(a, b) === "same") ? open : null;
}
