// "Basketball" is tapped and the sentence is "Women's basketball": for a box of all sorts that is not a table for basketball. Which kinds a
// vendor's own sentence makes smaller, read on the server, so that the phone gets a few keys and not the reading of sentences.
import { isSport } from "@/lib/boxes/sets";
import { norm } from "@/lib/pricing/cardtext";
import { clausesOf } from "@/lib/sell/clauses";
import { KINDS, thingOfLine, type Buying, type Thing } from "@/lib/sell/kinds";
import { kindsIn, leavesOut, limitsOf, type Limits } from "@/lib/sell/limits";

const SPORTS = KINDS.map(([k]) => k).filter((k) => isSport(k) && k !== "sport:old" && k !== "non sport");
/** The answers about the year (src/lib/found/box.ts) as the years of a card. */
const YEARS = { old: ["old"], mid: ["80s"], new: ["00s", "new"] } as const;
/** They named somebody first, and look at others too. */
const OPEN = /\b(first|mostly|mainly|especially|any(body|one|thing)|every(body|one|thing)|else|also|too|all|as well|plus)\b/;

/** Kinds of which they want one team or one player: "Lions only", "Barry Sanders". Not "Lions first, anybody else I will look". */
function oneName({ kinds, names, line }: Buying): string[] {
  const t = norm(line), only = /\b(only|just|nothing else|nobody else)\b/.test(t);
  if (!line || (!only && OPEN.test(t))) return [];
  const { wants } = clausesOf(line);
  if (wants.some((w) => kindsIn(w).length)) return [];
  const hits = wants.map((w) => ({ of: thingOfLine("", w), known: names.some((n) => norm(n) && norm(w).includes(norm(n))) })).map(({ of, known }) => (of.towns.length || (known && of.kinds.length) ? of.kinds : known ? kinds : null));
  return hits[0] || only ? hits.flatMap((h) => h ?? []) : [];
}
/** "basketball": for a box of all sorts of years. "football/new": for one with only such years. "!hockey": not at all, "Vintage sports" is tapped and the sentence is "Fifties baseball". */
export function narrowIn(says: Buying): string[] {
  if (!says.line) return [];
  const l = limitsOf(says.line), names = oneName(says), vintage = says.kinds.includes("sport:old");
  // Loose or in a case, and by the box, is known from what they tapped.
  const words: Limits = { ...l, women: /\bmens?\b/.test(norm(says.line)) ? "" : l.women, raw: false, slab: false, common: false, not: l.not.filter((n) => !n.raw && !n.slab && !n.sealed && !n.bulk && !(l.women === "no" && n.kinds.includes("basketball"))) };
  return [...SPORTS, ...says.kinds.filter((k) => !SPORTS.includes(k) && k !== "sport:old").map((k) => (k.startsWith("pokemon") ? "pokemon" : k))].flatMap((k, i, all) => {
    const sport = SPORTS.includes(k), tapped = says.kinds.includes(k);
    if (all.indexOf(k) !== i || (sport && !tapped && !vintage)) return [];
    if (sport && !tapped && l.sports.length && !l.sports.includes(k)) return [`!${k}`];
    if (names.some((n) => n === k || (k === "pokemon" && n.startsWith("pokemon"))) || (sport && l.town && l.sports.includes(k))) return [k, `${k}/old`, `${k}/mid`, `${k}/new`];
    if (!sport) return [];
    const blank: Thing = { ...thingOfLine("", "", k), kinds: [k] };
    // Only "Vintage sports" is tapped: the page says that anyway.
    const no = (["old", "mid", "new"] as const).filter((y) => (tapped || y === "old") && YEARS[y].every((era) => leavesOut(words, { ...blank, kinds: era === "old" ? [k, "sport:old"] : [k], era }, false, vintage)));
    return no.length ? [k, ...no.map((y) => `${k}/${y}`)] : [];
  });
}
