// When the words in a show's search box name a booth, a vendor or a place in the hall. Read once, here, for the box on the show page and for the
// one in the copy on a phone. Only the whole search counts: "lost origin" and "stage 1" are cards, and cards are searched as ever.
import { asksForBoxes } from "@/lib/dig/names";
import { LANDMARKS, boothIndex, boothKey, isNoBooth, matchBooths, type FloorMap, type LandmarkKind } from "@/lib/floormap";
import { aboutGrading, noCards } from "@/lib/tables/none";
import { urgent } from "./missing";
import { kindOf, spotName, spotOf, upperFirst } from "@/lib/route/spot";

export interface PlaceVendor { id: number; name: string; booth: string; /** Its line, read only at a table that sells no cards (@/lib/tables/none): see `serves`. */ blurb?: string; partial?: number }
/** What a table says it does, for a search. "" for everybody who sells cards, whatever their line says, and without a number to walk to. */
export const serves = (v: PlaceVendor): string => (noCards(v) && !isNoBooth(v.booth) ? v.blurb ?? "" : "");
export interface Place<V extends PlaceVendor = PlaceVendor> {
  /** The booth that was typed, as the map or the vendor writes it. "" when it was no booth. */
  booth: string;
  mark: LandmarkKind | null;
  /** They asked for the way out. No map says which door that is. */
  exit: boolean;
  /** The tables that are glad to see kids. */
  kids: boolean;
  /** Something lost, or trouble with a purchase: the help page. */
  help: boolean;
  /** Somebody cannot find a child, or a child its parents. Then nothing else is said. */
  child?: boolean;
  /** The child is here and alone: said to whoever found it. */
  foundChild?: boolean;
  /** Somebody is sick or hurt. Then nothing else is said either. */
  hurt?: boolean;
  /** Somebody bothers them here. The same. */
  bothered?: boolean;
  /** Everybody has to leave the hall: what to do, in words, and no way to any door. Comes with `help`. */
  leave?: boolean;
  /** They are sorry about a trade. Comes with `help`. */
  sorry?: boolean;
  /** What a card is worth, or what a fair offer is: how to find out. ShowSwap names no number. */
  worth?: boolean;
  /** Somebody has named a sum for theirs: what to do then. Comes with `worth`. */
  sum?: boolean;
  /** Cards of their own, or a box from a grandfather: the page "Found a box of cards?". */
  sell?: boolean;
  /** A present, and no word of what it should be. */
  gift?: boolean;
  /** Boxes to dig through, beside a table with those words in its name. "Dollar box" is a price, and ShowSwap has none. */
  boxes?: boolean;
  /** Friends who came together: the page to split the hall and to say where to meet. */
  meet?: boolean;
  /** When the doors open and close. */
  hours?: boolean;
  /** Who is at that booth, or whose name it is. */
  vendors: V[];
  /** It is the whole name of what it found, and not the beginning of a word that a card may have too. */
  whole: boolean;
}

/** What is said at once, the same on every page. */
export const URGENT = {
  missing: { title: "Missing a child?", first: "Go to the nearest staff at once", then: "Say or show the child’s name, age and clothes.", more: "The rest of you stay together, and one waits where you saw the child last." },
  found: { title: "Found a child alone?", first: "Stay with the child, where you are", then: "Ask somebody near you to fetch the nearest staff.", more: "Do not take the child out of the hall." },
  hurt: { title: "Somebody sick or hurt?", first: "Go to the nearest staff at once", then: "Say which booth you are at. In an emergency, call the emergency number first.", more: "" },
  bothered: { title: "Somebody bothers you?", first: "Go to the nearest staff", then: "Or to the table next to you. Say: “This person is bothering me. Please stay with me.”", more: "You never have to say your age, your phone number, where you live, or whether you are alone." },
} as const;
/** If the hall must be left. Common advice of US fire departments (README, "Lost something, or a problem?"). No door, way or number of meters: which exit is near
 *  and open only the signs in the hall say. And never a word that ShowSwap would warn of anything. */
export const LEAVE = {
  title: "If everybody has to leave the hall",
  lines: [
    "Flashing lights, or people leaving all at once? Go with them, now. Do not wait until you know why.",
    "Follow the EXIT signs in the hall to the nearest exit. It is often not the door you came in by.",
    "Leave the cards. Do not go back in until staff or the fire department say so.",
    "Cannot hear an alarm? When you arrive, find the two nearest EXIT signs, and ask a table near you to tap your shoulder.",
  ],
  last: "ShowSwap does not warn you. It does not know of an alarm.",
} as const;
/** Friends at one show: the line in the list of a show and the answer to "meet". */
export const TOGETHER = "Here together? Split the hall, and agree where to meet";
/** Above every way to the entrance that somebody gets who asked for the way out. */
export const NOT_THIS_WAY = "Hall being emptied? Not this way: follow the nearest EXIT sign.";
/** Where the help page says it: /shows/…/help#bothered. */
export const BOTHERED = "bothered", SORRY = "trade", LEAVING = "leave-hall";
export const urgentOf = (p: Pick<Place, "foundChild" | "hurt" | "bothered">): keyof typeof URGENT => (p.bothered ? "bothered" : p.hurt ? "hurt" : p.foundChild ? "found" : "missing");

/** Asked for at the help desk, or on the help page at a show whose map has no such desk. */
const DESK = /^(?:help(?: desk)?|(?:front|info|information) desk|security|lost and found)$/;
const MARK_WORDS: Partial<Record<string, RegExp>> = { help: DESK, restrooms: /^(?:restroom|bathroom|toilet|washroom)s?$/, entrance: /^(?:entrance|exits?|way out)$/,
  grading: /^(?:(?:card|cards|psa|bgs|beckett|cgc|sgc|slab) )?(?:grading|graders?)(?: (?:table|booth|service|company|companies)s?)?$|^(?:card|psa|bgs|beckett|cgc|sgc|grading) submissions?$|^grade (?:a |my |our )?cards?$|^slabbing$/ };
const EXIT = /^(?:exits?|way out)$/;
/** "Fire" alone is a type of Pokemon. */
const ALARM = /^(?:(?:fire |emergency )?alarms?|(?:fire|emergency) exits?|evacuat(?:ion|e|ed|ing)(?: (?:plan|route))?)$/;
const KIDS = /^(?:beginners?|kids?)$/;
const HELP = /^(?:stolen|stole|theft|robbed|fakes?|counterfeits?|damaged(?: card)?|(?:i )?lost(?:(?: (?:my|a))? (?:slab|card|binder|wallet|phone)s?)?|refunds?|complaints?|complain|(?:(?:i )?a?m |im )?(?:not (?:so |very |at all )?happy|unhappy)(?: with .+)?|(?:i )?(?:was |got |been )?(?:ripped off|cheated|scammed)|(?:i |we |somebody |someone )?found (?:(?:a|an|some|somebodys|someones) )?(?:slab|card|wallet|phone|binder|bag|keys?))$/;
/** "My son traded his card and wants it back". A trade that somebody still wants to make is none of these. */
const REGRET = /\b(?:bad|unfair|terrible|awful|stupid|horrible|lousy) trade\b|\btrade (?:was|is|wasnt|isnt|was not|is not) (?:(?:so|very|not) )*(?:bad|unfair|fair|terrible)\b|\b(?:undo|reverse|regrets?|regretting|sorry (?:about|for)|take back|cancel)\b(?: \S+){0,3} trad(?:e|es|ed|ing)\b|\btraded\b.*\b(?:back|regrets?|sorry|crying|unhappy|mistake)\b|\b(?:took|got) (?:my|our|his|her) (?:\S+ )?(?:\S+ )?cards? (?:in|by|with) (?:a |the )?trade\b/;
/** The words of the menu, and what somebody says who has a box and no idea. */
const SELL = /^(?:(?:my |a |our )?(?:grand(?:father|mother|pa|ma|dad|parents)|granddad|gran)s?(?: (?:old )?(?:box|boxes|cards?|collection|binder)(?: of (?:old )?cards)?)?|(?:i )?(?:(?:want|would like) to )?sell(?:ing)?(?: (?:my|our|some|a|old|all))* (?:cards?|collection|box|boxes|binder)|(?:i |we )?(?:found|inherited|got|have) (?:a|an|my|this|some)?(?: old)? ?(?:box|boxes|collection)(?: (?:of|with|full of) (?:old )?cards)?|box(?:es)?(?: of (?:old )?cards)?|inherited(?: (?:cards|collection))?)$/;
/** "Family" stays a word for cards. */
const MEET = /^(?:(?:where )?(?:(?:to|do we|can we|shall we|should we) )?meet(?: ?up)?(?: (?:here|(?:with )?my (?:friends?|group)))?|meet(?:ing|up) (?:points?|places?|spots?)|find (?:my|our) (?:group|friends)|(?:here|hunt) together|split the hall)$/;
const HOURS = /^(?:(?:opening|closing|door|show) (?:hours|times?)|hours|closing)$/;
const GIFT = /^(?:an? )?(?:(?:birthday|christmas) )?(?:gift|present|cadeau)s?(?: ideas?)?$/;
/** With a word before it: src/lib/dig/names.ts. */
const BOXES = /^(?:box|boxes|bins?|boxs)$/;
/** "What is my card worth", "fair offer". With a name in it ("what is my charizard worth") the card is looked for. */
const WORTH = /^(?:(?:what|how much)(?: is|s| are| would)? (?:(?:my|our|this|these|a|the|some|old) )*(?:cards?|slabs?|collection)(?: (?:be|really))? worth|(?:what|whats|what is|how much is|is (?:this|that|it)) (?:a |it )?(?:fair|good) (?:offer|price|value|number|deal)|(?:a )?(?:fair|good|low) (?:offer|price|value|deal)s?|(?:card|market) (?:values?|worth)|value of (?:my|a) cards?|worth|low ?ball(?:ed|s)?|(?:the |his |her |their |this )?offer (?:is |was )?too low|is (?:this|that|the|his|her|their) offer fair)(?: (?:for (?:my|a|this) cards?|here|please))*$/;
/** "What is it worth", said about nothing that a search could know. */
const ITS_WORTH = /^(?:what|how much)(?: is|s| are)? (?:it|this|these|they|that|mine|everything|all (?:of )?(?:it|this))(?: all)?(?: really)? worth(?: here| please)?$/;
/** "Somebody offered me money", "is this a fair offer", "what to say". A card has none of these words before a sum. */
const SUM = /^(?:(?:somebody|someone|they|he|she|(?:a|the|this|one|another) (?:dealer|vendor|table|seller|buyer|man|guy|woman|person)|a dealer here) (?:has |have |just |is |are )*(?:offer(?:ed|s|ing)?|named|names) (?:me|us|a sum|a price|a number|money)\b.*|(?:i |we )?(?:was |were |got |have |had )?(?:an? )?offer(?:ed)?(?: (?:me|money|a sum|for (?:my|our|the) (?:cards?|box|collection)))+|(?:i |we )?(?:got|have|had) an offer|what (?:to|do i|do we|should i|can i) (?:say|answer)(?: (?:to (?:them|him|her|a (?:vendor|dealer|table)|the (?:vendor|dealer|table))|at (?:a|the) table|now|then|when .+|if .+))?|(?:i |we )?(?:have |got |had )?(?:two|three|2|3|both|several|different)(?: different)? (?:offers|sums)(?: (?:for (?:my|our|the|one|a) (?:cards?|box|collection)|from .+))?|(?:(?:how|where) (?:to|do i|can i|should i) )?(?:compare|write down|note(?: down)?|keep) (?:(?:an|the|my|two|2|both|different|these) )*(?:offers?|sums?)|(?:should i|do i) (?:take|accept) (?:it|the (?:offer|money)|this offer)|how to (?:sell|negotiate|haggle))$/;
const OFFER = /\b(?:offer|deal|price|number|low ?ball)/;
/** These begin a word in the name of half the vendors. */
const COMMON = new Set(["the", "and", "for", "card", "cards"]);
const MAX_VENDORS = 3, MAX_SERVING = 6;

const words = (s: string) => s.normalize("NFKD").replace(/[\p{M}'’]/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const markOf = (said: string): LandmarkKind | null => LANDMARKS.find((l) => said === l.label.toLowerCase() || MARK_WORDS[l.kind]?.test(said))?.kind ?? null;

/** Where the typed words stand in a name: 0 it is the name, 1 they begin it, 2 they begin a later word of it, 3 nowhere. */
function rank(typed: readonly string[], name: string): number {
  const all = words(name);
  if (typed.join() === all.join()) return 0;
  if (typed.length === 1 && COMMON.has(typed[0]) || typed.join("").replace(/\P{L}/gu, "").length < 3) return 3;
  const at = all.findIndex((_, i) => typed.every((w, k) => (k === typed.length - 1 ? all[i + k]?.startsWith(w) : all[i + k] === w)));
  return at < 0 ? 3 : at ? 2 : 1;
}

export function readPlace<V extends PlaceVendor>(q: string, map: FloorMap | null, vendors: readonly V[]): Place<V> | null {
  const typed = words(q), said = typed.join(" ").replace(/^the (?=.)/, "");
  if (!said) return null;
  const now = urgent(q);
  if (now) return { booth: "", mark: null, exit: false, kids: false, help: true, ...(now === "bothered" ? { bothered: true } : now === "hurt" ? { hurt: true } : { child: true }), ...(now === "found" && { foundChild: true }), vendors: [], whole: true };
  const leave = ALARM.test(said);
  const desk = DESK.test(said), at = markOf(said), grades = at === "grading" ? vendors.filter((v) => aboutGrading(serves(v))).slice(0, MAX_SERVING) : [];
  // The hall's own corner beside the tables that grade. One that is on no map has nothing to add to them.
  const mark = (desk || grades.length) && !map?.landmarks.some((m) => m.kind === at) ? null : at;
  const kids = KIDS.test(said), sorry = REGRET.test(said), help = sorry || leave || HELP.test(said) || (desk && !mark), sell = SELL.test(said), gift = GIFT.test(said), boxes = BOXES.test(said) || asksForBoxes(q), hours = HOURS.test(said), meet = MEET.test(said), sum = SUM.test(said) || (WORTH.test(said) && OFFER.test(said)), worth = sum || WORTH.test(said) || ITS_WORTH.test(said);
  let booth = "", found: V[] = [];
  const key = /^[\p{L}\p{N}\s#.-]+$/u.test(q) && !isNoBooth(q) ? boothKey(q) : "";
  if (key) {
    const label = map && boothIndex(map.booths.map((b) => b.label)).get(key), own = new Map([[key, label ?? key]]);
    // "Booth 12 / 13" is at both. Without a number it has to be on the map.
    if (label || /\d/.test(key)) found = vendors.filter((v) => matchBooths(v.booth, own).length > 0);
    if (label || found.length) booth = label ?? key;
  }
  let whole = Boolean(booth || mark || grades.length || kids || help || sell || gift || boxes || hours || meet || worth);
  if (!booth) {
    const fit = vendors.map((v) => ({ v, r: rank(typed, v.name) })).filter((x) => x.r < 3).sort((a, b) => a.r - b.r || Number(isNoBooth(a.v.booth)) - Number(isNoBooth(b.v.booth)) || a.v.booth.localeCompare(b.v.booth, "en", { numeric: true }));
    whole ||= fit[0]?.r === 0;
    found = [...grades, ...fit.slice(0, MAX_VENDORS).map((x) => x.v).filter((v) => !grades.includes(v))];
  }
  return whole || found.length ? { booth, mark, exit: EXIT.test(said), kids, help, ...(leave && { leave }), ...(sorry && { sorry }), ...(sell && { sell }), ...(gift && { gift }), ...(boxes && { boxes }), ...(hours && { hours }), ...(meet && { meet }), ...(worth && { worth }), ...(sum && { sum }), vendors: found, whole } : null;
}

/** Said between a table's name and a card: "what does Vintage Vault have by way of Gengar", "Gengar at Vintage Vault". */
const GLUE = new Set("the at from by of in for any does do did is are what has have had got sell sells selling and or with s table booth".split(" "));
/** "Vintage Vault gengar": a whole name of a vendor, and what is left. The longest name counts. Null: there is none, or nothing is left. */
export function tableIn<V extends PlaceVendor>(q: string, vendors: readonly V[]): { vendors: V[]; rest: string } | null {
  const typed = [...q.matchAll(/[\p{L}\p{N}\p{M}'’]+/gu)].map((m) => ({ w: words(m[0]).join(""), /** "Vintage Vault’s". */ bare: words(m[0].replace(/['’]s$/i, "")).join(""), from: m.index, to: m.index + m[0].length })).filter((t) => t.w);
  const sayable = (all: string[]) => all.length < typed.length && (all.length > 1 || all[0]?.length > 3) && !all.every((w) => COMMON.has(w));
  let best: { at: number; n: number; vendors: V[] } | null = null;
  for (const v of vendors) {
    const full = words(v.name), all = full[0] === "the" && full.length > 1 ? full.slice(1) : full;
    if (!sayable(all) || (best && all.length < best.n)) continue;
    const at = typed.findIndex((_, i) => all.every((w, k) => typed[i + k]?.w === w || (k === all.length - 1 && typed[i + k]?.bare === w)));
    if (at < 0) continue;
    if (best && best.n === all.length && best.at === at) best.vendors.push(v);
    else if (!best || all.length > best.n) best = { at, n: all.length, vendors: [v] };
  }
  if (!best) return null;
  const trim = (some: typeof typed) => {
    while (some.length && GLUE.has(some[0].w)) some = some.slice(1);
    while (some.length && GLUE.has(some[some.length - 1].w)) some = some.slice(0, -1);
    // "$40" keeps its sign.
    return some.length ? q.slice(some[0].from - Number(q[some[0].from - 1] === "$"), some[some.length - 1].to) : "";
  };
  const rest = [trim(typed.slice(0, best.at)), trim(typed.slice(best.at + best.n))].filter(Boolean).join(" ");
  return rest ? { vendors: best.vendors, rest } : null;
}

/** One line for somebody who is still typing. `about`: what to say of a table that is empty right now. */
export function placeLine<V extends PlaceVendor>(p: Place<V>, map: FloorMap | null, about: (v: V) => string = () => ""): string {
  if (p.child || p.hurt || p.bothered) return `${URGENT[urgentOf(p)].title} ${URGENT[urgentOf(p)].first}`;
  if (p.leave) return `${LEAVE.title}: follow the EXIT signs to the nearest exit, now`;
  if (p.exit) return `Hall being emptied? Follow the nearest EXIT sign. Going home? ${placeLine({ ...p, exit: false }, map)}`;
  if (p.mark && p.vendors.some(serves)) return `${tablesIn(p, about)} · ${placeLine({ ...p, vendors: [] }, map)}`;
  if (p.mark) return map?.landmarks.some((m) => m.kind === p.mark) ? `${upperFirst(spotName(spotOf(p.mark)))}: on the map` : `This show’s map does not show ${spotName(spotOf(p.mark))}`;
  if (p.kids) return "The tables that are glad to see kids";
  if (p.sorry) return "Sorry about a trade? Here is what to do";
  if (p.help) return "Lost something, or a problem? Here is what to do";
  if (p.sell) return "Found a box of cards, or selling yours? See who to show them to";
  if (p.boxes) return `${p.vendors.length ? `${tablesIn(p, about)} · ` : ""}Boxes to dig through: search for them`;
  if (p.meet) return TOGETHER;
  if (p.hours) return "The door times: search for them";
  if (p.worth) return "What is a card worth? Search for it to see how to find out";
  if (p.gift) return "A present? Add a name, or what you want to spend";
  if (!p.vendors.length) return `Booth ${p.booth} is on the map, and not on ShowSwap yet`;
  return tablesIn(p, about);
}
const tablesIn = <V extends PlaceVendor>(p: Place<V>, about: (v: V) => string) => p.vendors.map((v) => `${v.booth ? `Booth ${v.booth}: ` : ""}${v.name}${about(v) && `. ${about(v)}`}`).join(" · ");

/** A booth or a place that somebody typed as where they are or want to go, as routes write it (src/lib/route/spot.ts). "" when the map has no such thing. */
export function readSpot(text: string, map: FloorMap): string {
  const [booth] = matchBooths(text, boothIndex(map.booths.map((b) => b.label)));
  const mark = booth ? null : markOf(words(text).filter((w) => w !== "the").join(" "));
  return booth ?? (mark && map.landmarks.some((m) => m.kind === mark) ? spotOf(mark) : "");
}
/** The way there, for the address of a page. */
export const spotParam = (spot: string) => kindOf(spot) ?? spot;
