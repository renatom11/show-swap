// "Bring me the alt arts you are tired of looking at": a vendor who asks for a kind of card, in the words people use for how a card is and not
// which one it is. Only what is certain counts: the game or sport has to be one they buy, and a name beside the word ("Luka rookies",
// "alt arts from Evolving Skies") has to be on the card as well. Words mean here what they mean in the search (SHORTHAND, GROUPS in
// src/lib/search/words.ts). Pure.
import { isSport } from "@/lib/boxes/sets";
import { norm } from "@/lib/pricing/cardtext";
import { GROUPS } from "@/lib/search/words";
import { eraOf } from "@/lib/taste/traits";
import { clausesOf } from "./clauses";
import { isNamed, kindFits, thingOfLine, type Buying, type Thing } from "./kinds";
import { kindsIn } from "./limits";

type Test = (t: Thing) => boolean;
const on = (re: RegExp): Test => (t) => re.test(t.words);
const eraIs = (t: Thing, key: "old" | "new") => (t.kinds[0]?.startsWith("pokemon") && t.kinds[0] !== "pokemon:jp" ? t.kinds.includes(`pokemon:${key}`) : (key === "old" && t.kinds.includes("sport:old")) || eraOf(t.year, isSport(t.kinds[0] ?? ""))?.key === key);
/** What they write, and which cards that is. In this order: "reverse holos" are no holos, and "alt full arts" are alt arts. */
const KINDS_OF_CARD: readonly [said: RegExp, is: Test][] = [
  [/\b(?:alt|alternate|alternative)(?: full)? arts?\b|\balts\b|\baas?\b/, on(/\b(?:alt|alternate|aa)\b/)],
  [/\bfull arts?\b/, on(/\b(?:full art|fa)\b/)],
  [/\bsirs?\b|\bspecial illustrations?(?: rares?)?\b/, on(/\b(?:special illustration|sir)\b/)],
  [/\birs?\b|\billustration rares?\b/, on(/\b(?:illustration rare|ir)\b/)],
  [/\breverses?(?: (?:holos?|holofoils?|foils?))?\b/, on(/\breverse\b/)],
  [/\b(?:holos?|holofoils?|foils?)\b/, (t) => /\b(?:holo|holofoil|foil)\b/.test(t.words) && !/\b(?:reverse|non holo|non foil)\b/.test(t.words)],
  [/\brookies?(?: cards?)?\b|\brcs?\b/, on(/\b(?:rookies?|rc|xrc|young guns)\b/)],
  [/\b(?:autos?|autographs?|autographed|signed)\b/, on(/\b(?:autos?|autographs?|autographed|signed)\b/)],
  [/\b(?:1st|first) (?:editions?|eds?)\b/, on(/\b(?:1st|first) (?:edition|ed)\b/)],
  [/\bshadowless\b/, on(/\bshadowless\b/)],
  [/\bpromos?\b/, on(/\bpromos?\b/)],
  [/\brefractors?\b/, on(/\brefractors?\b/)],
  [/\bpatch(?:es)?\b/, on(/\bpatch\b/)],
  [/\beeveelutions?\b/, on(new RegExp(`\\b(?:${GROUPS.eeveelutions.split(" | ").join("|")})\\b`))],
  [/\bslabs?\b|\bgraded cards?\b/, (t) => t.slab && !t.sealed],
  [/\bvintage\b/, (t) => eraIs(t, "old")],
  [/\bmodern\b/, (t) => eraIs(t, "new")],
];
/** "Slabs only" and "vintage only" say what they do not take (./limits.ts), and "anybody else, I will look" asks for nothing. */
const LIMIT = /^(?:only )?(?:slabs?|graded cards?|vintage|modern)(?: only| please)?$/, ONLY_LOOK = /\b(?:will|ll|can|might|may|could) (?:always )?(?:have a |take a )?look\b|\bmaybe\b/;
/** Words that say nothing about which card. */
const FILL = new Set("the a an any all more most my your our their some these those other nice clean fresh great good cool big best every single raw old new cards card lots tons bunch lot always also really even mostly mainly especially first of low high end anybody anyone everybody else".split(" "));
/** Before these a new thought begins: "Umbreon fans, bring me alt arts". */
const STOP = new Set("i we you me us to with bring show have has got is are am want need love like take taking buy buying buyer buys hunting hunt chasing chase looking seeking search searching into still please and or plus after that for do does here come see give sell when if on in at".split(" "));
const MARK = "§";

interface Ask { is: Test[]; /** Names that have to be on the card as well. */ names: string[]; /** "rookies of Luka", and not "Luka rookies". */ behind: boolean }
function asksIn(part: string): Ask | null {
  let p = norm(part);
  if (LIMIT.test(p) && /\b(?:only|please)\b/.test(p)) return null;
  const is: Test[] = [];
  for (const [said, test] of KINDS_OF_CARD) if (said.test(p)) { is.push(test); p = p.replace(new RegExp(said.source, "g"), MARK); }
  if (!is.length) return null;
  const w = p.split(" ").filter(Boolean), first = w.indexOf(MARK), last = w.lastIndexOf(MARK), before: string[] = [], behind: string[] = [];
  const says = (x: string) => x !== MARK && !FILL.has(x) && !/^(?:(?:18|19|20)\d\ds?|[2-9]0s?|pre|before|since)$/.test(x);
  for (let i = last; i >= 0 && !STOP.has(w[i]); i--) if (says(w[i])) before.unshift(w[i]);
  if (/^(?:of|from|by)$/.test(w[last + 1] ?? "")) for (let i = last + 2; i < w.length && !STOP.has(w[i]); i++) if (says(w[i])) behind.push(w[i]);
  return first < 0 ? null : { is, names: [before.join(" "), behind.join(" ")].filter(Boolean), behind: behind.length > 0 };
}
const known = new Map<string, Ask[]>();
function asksOf(line: string): Ask[] {
  let out = known.get(line);
  if (out) return out;
  if (known.size > 500) known.clear();
  out = [];
  for (const sentence of line.split(/[.;!?](?=\s|$)/)) {
    if (ONLY_LOOK.test(norm(sentence))) continue;
    // "Full and alt arts" are two kinds, and "Sword and Shield" is one name.
    const said = sentence.replace(/\b(alt|alternate|full)\s*(?:and|or|&|\/|,)\s*(alt|alternate|full)\s+arts?\b/gi, "$1 arts, $2 arts").replace(/\bsword (?:and|&) shield\b/gi, "swsh").replace(/\bscarlet (?:and|&) violet\b/gi, "sv").replace(/\bsun (?:and|&) moon\b/gi, "sm").replace(/\bblack (?:and|&) white\b/gi, "bw");
    const asks = clausesOf(said).wants.flatMap((p) => asksIn(p) ?? []);
    // "Lions rookies and autos", "rookies and autos of Luka": the name goes for both.
    asks.forEach((a, i) => { if (!a.names.length) a.names = (i && asks[i - 1].names.length ? asks[i - 1] : asks[i + 1]?.behind ? asks[i + 1] : a).names; });
    out.push(...asks);
  }
  known.set(line, out);
  return out;
}
/** A set by its name is only that set. */
const sameSet = (said: string, t: Thing) => { const of = thingOfLine("", said); return !(of.set && of.set !== t.set || of.era && of.era !== t.era); };
const ofGame = (said: string, t: Thing) => sameSet(said, t) && kindsIn(said).some((k) => t.kinds.includes(k) || (k === "pokemon" && t.kinds[0]?.startsWith("pokemon")));
const has = (t: Thing, name: string): boolean => isNamed(t, name) || ofGame(name, t) || t.towns.some((x) => norm(x) === name);

/** Whether their sentence asks for this kind of card, of a game or a sport that they buy. */
export function asksForKind(b: Pick<Buying, "kinds" | "line">, t: Thing): boolean {
  const asks = asksOf(b.line);
  if (!asks.length || !t.kinds.length || !(b.kinds.length ? kindFits(b.kinds, t) : clausesOf(b.line).wants.some((p) => ofGame(p, t)))) return false;
  return asks.some((a) => a.is.every((is) => is(t)) && a.names.every((n) => has(t, n) || n.split(" ").every((w) => has(t, w))));
}
