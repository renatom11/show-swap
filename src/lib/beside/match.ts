// "Next to one in a slab": how good a graded card in this hall is to hold somebody's raw card next to. Pure.
//
// THE RULE: when in doubt it is the lesser match, and when two cards may come from different printings of a set it is none. Comparing with
// the wrong printing is worse than not comparing: a real 1st Edition and a real Unlimited look different, and so do a card and its reprint.
import { printingOf, relation, type PrintedCard } from "@/lib/best/printing";
import { norm } from "@/lib/pricing/cardtext";
import { identify } from "@/lib/sets/identify";
import { gameKey, isSport, placeOfSet } from "@/lib/boxes/sets";

/** 1: the same card in the same printing. 2: another card of its set with the same finish. 3: another card of its set. */
export type Tier = 1 | 2 | 3;
/** What somebody has to look at first, because it is not written down for both: the print run, or whether one is a later reprint. */
export type Unsure = "" | "run" | "year";
export interface Match { tier: Tier; unsure: Unsure; /** Not another card of the set: this one, in another version. */ version?: true }

/** A card made again in another year or for another product, often with the old set's name and number on it. */
const AGAIN = /\b(the list|plst|mystery booster|tiffany|chrome|stickers?|mini|rp|reproduction|remake|commemorative|porcelain|metal|gold plated|2[234]k|aceo|art card|novelty|fan (made|art)|orica|celebrations|classic collection|reprints?|reissue|re release|anniversary|25th|30th|archives?|heritage|retro|throwback|vintage collection|collectors? edition|international edition|world champ(ionship)?s?|championship deck|trading card game classic|tcg classic|facsimile|replica|proxy|custom|jumbo|oversized?)\b/g;
const again = (c: PrintedCard) => [...new Set(norm(`${c.name} ${c.set_name} ${c.variant}`).match(AGAIN) ?? [])].sort().join();
/** "Holo JAP", "FR": too short to read out of a name, and plain enough beside it. */
const SHORT_TONGUE = /\b(jap|fr|fre|de|ger|it|ita|es|esp|pt|por|kr|kor|cn|chn|tw)\b/;
/** What the key of a printing says (src/lib/best/printing.ts): the last four parts of it. */
function facts(c: PrintedCard): { tongue: string; run: string; foil: string } | null {
  const p = printingOf(c);
  if (!p) return null;
  const [tongue, run, foil, words] = p.key.split("|").slice(-4);
  // Some write the print run behind the name or the number. "1st Bowman" is no print run.
  const all = norm(`${c.name} ${c.set_name} ${c.card_number} ${c.variant}`), game = !isSport(c.category);
  const said = game && /\b(1st|first ed(ition)?|1 ?ed(ition)?)\b/.test(all) ? "1st" : /\bshadowless\b/.test(`${words} ${all}`) ? "shadowless" : /\bunlimited\b/.test(norm(c.name)) ? "unl" : "";
  return { tongue: tongue === "english" ? SHORT_TONGUE.exec(norm(c.variant))?.[0] ?? tongue : tongue, run: run || said, foil };
}
/** The first years' Pokemon sets that came in one print run only. */
export const ONE_RUN = /^pokemon:(base set 2|legendary collection|southern islands|expedition|aquapolis|skyridge|.*promos)$/;
/** Its set came as 1st Edition and without: a card that says nothing about that may be either. */
function hadRuns(c: PrintedCard): boolean {
  if (/^(yu ?gi ?oh|ygo)\b/.test(gameKey(c.category))) return true;
  const place = placeOfSet(c);
  return place.era === "wotc" && !ONE_RUN.test(place.key);
}
/** "LOB-EN001": what stands before the number names the set and where it was sold. Two that differ are two printings, whatever the set is called. */
const codeOf = (c: PrintedCard) => (isSport(c.category) ? "" : /^#?\s*([a-z]{1,5}\d{0,3}-[a-z]{0,2})\d/i.exec(c.card_number)?.[1].toLowerCase() ?? "");
/** What the vendor or the owner wrote about its finish, without the print run: "holo", "alternate art". */
const finish = (c: PrintedCard) => [...new Set(norm(c.variant).split(" "))].filter((w) => w && !/^(1st|first|ed|edition|unlimited|shadowless|rookie|rc|base)$/.test(w)).sort().join(" ");

export const setKeyOf = (c: PrintedCard): string => identify({ cert_number: "", ...c })?.set_key ?? "";
/** `whole`: all that is known about the raw card is its set. */
export function matchOf(raw: PrintedCard, slab: PrintedCard, whole = false): Match | null {
  const a = facts(raw), b = facts(slab);
  if (!a || !b || a.tongue !== b.tongue || again(raw) !== again(slab)) return null;
  const x = printingOf(raw)!, y = printingOf(slab)!;
  // 4/102 and 4/130 are two sets, and so are two years with the same name.
  if (x.total !== null && y.total !== null && x.total !== y.total) return null;
  if (x.year !== null && y.year !== null && Math.abs(x.year - y.year) > (/\bpromos?\b/.test(norm(slab.set_name)) ? 0 : 1)) return null;
  // One year off is a slip of the pen. A year that is not there may hide a reprint, which often has the old number on it too.
  const year: Unsure = x.year === null || y.year === null ? "year" : "", p = codeOf(raw), q = codeOf(slab);
  if (!whole && p && q && p !== q) return null;
  if (!whole && a.run && b.run && a.run !== b.run) return null;
  const rel = relation(raw, slab);
  if (!whole && rel === "same" && a.run === b.run) return { tier: 1, unsure: year || (!a.run && hadRuns(slab) ? "run" : "") };
  const set = setKeyOf(raw);
  if (!set || set !== setKeyOf(slab)) return null;
  if (whole) return { tier: 3, unsure: b.run ? "run" : year };
  const unsure: Unsure = a.run !== b.run || (!a.run && hadRuns(slab)) ? "run" : year;
  if (rel) return { tier: 3, unsure, version: true };
  const f = finish(raw);
  return { tier: !unsure && f && f === finish(slab) && a.foil === b.foil ? 2 : 3, unsure };
}

const GOOD: Record<Tier, string> = {
  1: "The same card in the same printing, so everything on the two can be compared.",
  2: "Another card of the same set with the same finish. Good for the back, the lettering, the colors and the shine. Not for the picture.",
  3: "Another card of the same set. Good for the back, the lettering and the corners. Not for the picture or the shine.",
};
const FIRST: Record<Unsure, string> = {
  "": "",
  run: " It may be from another print run: look for a 1st Edition stamp first. Without the same run, colors and borders can differ.",
  year: " The year is not written for both: read it in the small print first. A later reprint looks different.",
};
const VERSION = "The same card in another version. Good for the back, the lettering and the corners. Not for the shine, the colors or a stamp.";
export const goodFor = (m: Match): string => (m.version ? VERSION : GOOD[m.tier]) + FIRST[m.unsure];
