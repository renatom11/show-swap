// "Boxes nobody lists": what a vendor says is in a box or binder whose cards they will never list one by one, and which sets that is
// something for. The dividers and the order, never the cards, and never what they cost. Pure: the server, the pages and a phone without
// signal use the same words.
import { ERAS, placeOfSet } from "@/lib/boxes/sets";
import { boxNameRefused, pastBoxName } from "./dollar-box";
import type { Box, BoxCard } from "@/lib/boxes/types";
import { norm } from "@/lib/pricing/cardtext";
import { splitKey } from "@/lib/sets/identify";
import { compareSlots } from "@/lib/sets/checklist";
import { saysMoney, thingOfLine } from "@/lib/sell/kinds";

/** "": they did not say. */
export type DigSort = "set" | "name" | "none" | "";
export interface DigBox {
  key: string;
  /** What they call it, for asking: "White box". May be empty. */
  name: string;
  kind: "box" | "binder";
  /** What stands on the dividers, as they lie. */
  says: string[];
  sort: DigSort;
  /** The key of the box in "Find it in the box" this was made from. Never shown. */
  from: string;
  /** Lines of a pasted list of theirs that are this box, so that the same list next week does not bring it again. Never shown. */
  lines?: string[];
}
export const MAX_DIG_BOXES = 8, MAX_SAYS = 20, MAX_SAY = 40, MAX_DIG_NAME = 30, MAX_LINES = 12;
export const SORTS: readonly (readonly [DigSort, string])[] = [["set", "By set and number"], ["name", "By name or player"], ["none", "Not sorted"]];

const flat = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

/** Whatever came in, made whole. Null: nothing stands on it. */
export function cleanDigBox(v: unknown): DigBox | null {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const says = new Map<string, string>();
  for (const s of Array.isArray(b.says) ? (b.says as unknown[]) : []) {
    const t = flat(s, MAX_SAY), n = norm(t);
    if (n && says.size < MAX_SAYS && !says.has(n)) says.set(n, t);
  }
  const key = flat(b.key, 20);
  if (!says.size || !key) return null;
  const lines = [...new Set((Array.isArray(b.lines) ? (b.lines as unknown[]) : []).map((l) => flat(l, 120)).filter(Boolean))].slice(-MAX_LINES);
  return {
    key, name: flat(b.name, MAX_DIG_NAME), kind: b.kind === "binder" ? "binder" : "box", says: [...says.values()],
    sort: b.sort === "set" || b.sort === "name" || b.sort === "" ? b.sort : "none", from: flat(b.from, 40), ...(lines.length && { lines }),
  };
}
export function cleanDigBoxes(v: unknown): DigBox[] {
  const out = new Map<string, DigBox>();
  for (const x of Array.isArray(v) ? (v as unknown[]) : []) { const b = cleanDigBox(x); if (b && out.size < MAX_DIG_BOXES) out.set(b.key, b); }
  return [...out.values()];
}

/** Which of their boxes a line of a pasted list is, without asking: they said so before, or it is called the same. */
export const boxOfLine = <B extends Pick<DigBox, "name" | "says" | "lines">>(had: readonly B[], b: { name: string; says: string; line: string }): B | undefined =>
  had.find((h) => h.lines?.includes(b.line)) ?? had.find((h) => (b.name ? h.name.toLowerCase() === b.name.toLowerCase() : !h.name && norm(h.says.join(" ")) === norm(b.says || MIXED)));
/** What a box says of which they have said nothing. */
export const MIXED = "Mixed cards";

/** "Sword and Shield" is one name. */
const PAIR = /\b(?:sword|sun|scarlet|diamond|black|ruby|heartgold|fire ?red)\s+(?:and|&)\s+(?:shield|moon|violet|pearl|white|sapphire|soulsilver|leaf ?green)\b/gi;
/** "Evolving Skies, Neo Genesis and 90s basketball", typed or said, to what stands on each divider. */
export function readSays(text: string): string[] {
  const whole = text.normalize("NFKC").replace(PAIR, (m) => m.replace(/\s+(?:and|&)\s+/i, "\u0001"));
  return whole.split(/[,;\n]+|\.\s+|\s+(?:and|&|\+)\s+/i).map((s) => s.replace(/\u0001/g, " & ").replace(/^(?:and|&|\+)\s+/i, "").replace(/[.\s]+$/, "").trim()).filter((s) => norm(s));
}

const YEAR_BUCKS = /\b((?:18|19|20)\d\d)\s+(?=bucks\b)|\b(?:up to|max)\s+(?=(?:18|19|20)\d\d\b)/gi;
const PRICED = /\b(?:dollars?|penny|a buck|bucks? (?:box|bin|binder|cards?|each|a)|quarter|dime|nickel|cents?|99c|cheap(?:ies)?)\b|¢|\b\d+\s+for\s+\$?\d+\b|\b\d+\s*(?:each|ea|apiece)\b/i;
/** A "dollar box" says what every card in it costs. */
export const saysPrice = (words: string): boolean => {
  const text = pastBoxName(words);
  return boxNameRefused(words, "boxes") || saysMoney(text.replace(YEAR_BUCKS, " ")) || PRICED.test(text);
};

const PRICE_WORDS = /(?:\b(?:\d+|two|three|four|five|ten)\s+(?:cards?\s+)?for\s+)?(?:\b(?:an?|one|two|three|five|ten|\d+)[\s-]+)?(?:\$\s?\d+(?:\.\d+)?|\b(?:dollars?|penny|quarter|dime|nickel|\d*\s?cents?|99c|bucks?|cheap(?:ies)?)\b|\d+\s?¢)(?:\s*(?:each|ea|apiece)\b)?(?:\s+(?:(?:an?|per)\s+)?(?:box(?:es)?|bins?|binders?|cards?|piece)\b)?\s*:?/gi;
/** Nothing without the price that stood beside them: "all at", "everything", "a card". */
const EMPTY = /^(?:(?:all|just|only|everything|every|each|ea|apiece|are|is|for|at|from|of|with|in|full|an?|the|per|and|up|or|cards?|box(?:es)?|bins?|binders?|\d+|two|three|five|ten)\b[\s:,/-]*)*$/i;
const LOOSE_END = /[\s:,/-]+(?:all|just|only|each|ea|apiece|are|is|for|at|from|of|with|in|an?|the|per|or)$/i;
/** What is left of a line without the words that are a price, in whole phrases: "Dollar boxes: 1950s Topps" is "1950s Topps", "4 long white boxes, a dollar a card" is "4 long white boxes". "": nothing is. */
export const withoutPrice = (text: string) => readSays(text.replace(/\s+(?:and|&)\s+up\b/gi, "")).map((s) => {
  if (!saysPrice(s)) return s;
  let left = s.replace(PRICE_WORDS, " ").replace(/\s+/g, " ").replace(/^[\s:,/-]+|[\s:,/-]+$/g, "");
  while (LOOSE_END.test(left)) left = left.replace(LOOSE_END, "");
  return EMPTY.test(left) || saysPrice(left) ? "" : left.replace(/^(?:full of|of|with)\s+/i, "");
}).filter((s) => norm(s)).join(", ");
export const NO_PRICE = "Not saved yet: you say what it costs at the table, so no price stands here.";
/** When nothing is left without the price. */
export const SAY_WHAT = " Write what is in it, for example: 1950s Topps, 90s basketball.";
/** What the button says that saves the rest. */
export const saveWithout = (text: string) => (/dollar/i.test(text) ? "Save it without the word “dollar”" : "Save it without the price");

const list = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
/** "Evolving Skies, Neo Genesis and 4 more". */
export const saysWords = (says: readonly string[], most = 4) => (says.length <= most ? list(says) : `${says.slice(0, most - 1).join(", ")} and ${says.length - most + 1} more`);
export const sortWords = (b: Pick<DigBox, "sort">) => (b.sort === "set" ? "in number order" : b.sort === "name" ? "sorted by name" : b.sort ? "not sorted" : "ask how it is sorted");
/** What to ask for at the table: "the white box", "the binder". */
export const askFor = (b: Pick<DigBox, "name" | "kind">) => (b.name ? `“${b.name}”` : b.kind === "binder" ? "the binder" : "the box");

// ---- Which set is it something for ----

const LOOSE = /\b(?:pokemon|pkmn|tcg|cards?|commons?|uncommons?|holos?|non holo|reverse|rares?|bulk|singles|sets?|raw|japanese|jpn|jp|english|panini|trading|lots? of|mostly|some|mixed|misc)\b/g;
const SPORT = /\b(basketball|nba|football|nfl|baseball|mlb|hockey|nhl|soccer|futbol|golf|racing|nascar|f1|boxing|ufc|mma|wrestling|wwe|tennis)\b/;
const SAME: Record<string, string> = { nba: "basketball", nfl: "football", mlb: "baseball", nhl: "hockey", futbol: "soccer", nascar: "racing", f1: "racing", mma: "ufc", wwe: "wrestling" };
const sportIn = (s: string) => { const m = SPORT.exec(s)?.[1] ?? ""; return SAME[m] ?? m; };
const JAPANESE = /\b(?:japanese|jpn|jp)\b/;
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const without = (s: string) => tidy(s.replace(LOOSE, " "));
const pokemon = (name: string) => placeOfSet({ category: "Pokemon", set_name: name, year: null });

/** The years a divider means: "1989", "2018-19", "90s", "1986 to 1992". */
function yearsOf(say: string): [from: number, to: number] | null {
  const t = say.toLowerCase().replace(/[\u2010-\u2015]/g, "-").replace(/[’'](?=\d)|(?<=\d)[’'](?=s)/g, "");
  const decade = /\b(?:(18|19|20)?(\d)0)s\b/.exec(t);
  if (decade) {
    const century = decade[1] ?? (Number(decade[2]) >= 4 ? "19" : "20"), from = Number(`${century}${decade[2]}0`);
    return [from, from + 9];
  }
  const span = /\b((?:18|19|20)\d\d)\s*(?:-|to|through)\s*((?:18|19|20)\d\d)\b/.exec(t);
  if (span) return [Number(span[1]), Number(span[2])];
  const one = /\b((?:18|19|20)\d\d)(?:\s*[-/]\s*\d\d)?\b/.exec(t);
  return one ? [Number(one[1]), Number(one[1])] : null;
}
const YEARS = /\b(?:(?:18|19|20)\d\d(?: \d\d(?:\d\d)?)?|(?:18|19|20)?\d0s)\b/g;

/** set: the divider names this very set. kind: it names the sport and years, or the era, that the set is from. */
export type Fit = "set" | "kind" | "";
const known = new Map<string, Fit>();
export function fitOf(say: string, set: { key: string; name: string }): Fit {
  const id = `${say}\n${set.key}`;
  let fit = known.get(id);
  if (fit === undefined) {
    if (known.size > 20_000) known.clear();
    known.set(id, (fit = fitting(say, set)));
  }
  return fit;
}
function fitting(say: string, set: { key: string; name: string }): Fit {
  const n = norm(say), [base] = splitKey(set.key), [game, ...rest] = base.split(":");
  if (/^pokemon(-|$)/.test(game)) {
    const foreign = game !== "pokemon", name = rest.join(":");
    if (game === "pokemon-other" || foreign !== JAPANESE.test(n) || SPORT.test(n)) return "";
    const mine = pokemon(name), bare = without(n), coded = without(norm(say.replace(/^\s*[A-Za-z0-9.-]{1,7}:\s*/, "")));
    for (const said of [n, bare, coded]) if (said && pokemon(tidy(said.replace(JAPANESE, " "))).key === mine.key) return "set";
    // "Neo": every set whose name starts with it. "Sword & Shield era": every set of that time.
    if (bare && name.startsWith(`${bare} `) && !pokemon(bare).at) return "kind";
    const era = ERAS.find((e) => norm(e.name) === tidy(bare.replace(/\b(?:era|series)\b/g, " ")))?.key ?? (/^(?:vintage|wotc|wizards|vintage wotc|swsh|sv|sm|xy|bw|hgss|dp)(?: era)?$/.test(bare) ? thingOfLine("", bare === "vintage" ? "vintage pokemon" : bare).era || (bare.startsWith("dp") ? "dp" : "") : "");
    return era && mine.era === era ? "kind" : "";
  }
  const year = Number(rest.length > 1 ? rest[0] : 0) || null, name = rest.length > 1 ? rest.slice(1).join(":") : rest[0] ?? "";
  if (rest.length > 1) {
    const sport = sportIn(n), years = yearsOf(say);
    if (sport && sport !== (SAME[game] ?? game) || !name) return "";
    if (years && (year === null || year < years[0] || year > years[1])) return "";
    const left = without(tidy(n.replace(new RegExp(SPORT.source, "g"), " ").replace(YEARS, " ").replace(/\b(?:to|through)\b/g, " ")));
    if (left === without(name) || left === name) return years && years[0] === years[1] ? "set" : sport || years ? "kind" : "";
    return !left && sport && years ? "kind" : "";
  }
  const words = without(n), own = without(name);
  // A list of numbers for a set nobody could place: then only the same words are the same set.
  if (game === "other") return words !== "" && (words === without(norm(set.name)) || words === own) ? "set" : "";
  if (!own) return "";
  return words === own || tidy(words.replace(new RegExp(`\\b${norm(game)}\\b`), " ")) === own ? "set" : "";
}
/** The best a box does for a set, and the divider it stands behind. */
export function boxFits(b: Pick<DigBox, "says">, set: { key: string; name: string }): { fit: Fit; say: string; at: number } {
  let kind = -1;
  for (const [i, say] of b.says.entries()) {
    const f = fitOf(say, set);
    if (f === "set") return { fit: f, say, at: i };
    if (f === "kind" && kind < 0) kind = i;
  }
  return kind < 0 ? { fit: "", say: "", at: -1 } : { fit: "kind", say: b.says[kind], at: kind };
}

/** "About 4000: 1950s Topps": what stands behind the colon. */
export const bareSay = (say: string) => say.replace(/^.*:\s*(?=\S)/, "");
/** Dividers a search names: "rattata evolving skies" names Evolving Skies, "1996 topps basketball" the 90s basketball. "1958 Topps" the box of 1950s Topps. A sport or a game alone is no answer. */
export function saysFor(says: readonly string[], q: string): string[] {
  const raw = ` ${norm(q)} `, asked = yearsOf(q), sport = sportIn(raw);
  if (!raw.trim()) return [];
  const numbers = /\d+\s*\/\s*\d+/.test(q);
  return says.filter((whole) => {
    const say = bareSay(whole), n = norm(say), words = without(n), years = yearsOf(say);
    // One lies inside the other: 1958 in the fifties, and a box of the fifties in "vintage".
    const inside = asked !== null && years !== null && (asked[0] >= years[0] && asked[1] <= years[1] || years[0] >= asked[0] && years[1] <= asked[1]);
    if (sportIn(n)) {
      const left = without(tidy(n.replace(new RegExp(SPORT.source, "g"), " ").replace(YEARS, " ")));
      if (sport && sport !== sportIn(n) || years && !inside) return false;
      return left ? raw.includes(` ${left} `) : Boolean(sport && asked && years);
    }
    if (JAPANESE.test(n) !== JAPANESE.test(raw)) return false;
    // In "165/151" it is the size of the set or the card's own number.
    if (/^\d+$/.test(words) && numbers) return false;
    if (words.length < 2 || /^(?:vintage|modern|stars?|promos?|inserts?|rookies?)$/.test(words)) return false;
    if (raw.includes(` ${words} `) || raw.includes(` ${n} `)) return true;
    const made = inside ? without(tidy(n.replace(YEARS, " "))) : "";
    return made.length > 2 && raw.includes(` ${made} `);
  });
}

/** "a box with Evolving Skies, in number order", for a stop on the walk. */
export const digWords = (b: { kind: DigBox["kind"]; sort: DigSort; sets: readonly { name: string }[] }) => `a ${b.kind} with ${saysWords(b.sets.map((s) => s.name), 3)}, ${sortWords(b)}`;
const numbers = (n: number) => `${n.toLocaleString("en-US")} number${n === 1 ? "" : "s"}`;
/** "You miss 23 numbers", or "You miss 23 numbers of Evolving Skies and 4 of Jungle." */
export function missWords(sets: readonly { name: string; missing: number }[]): string {
  if (sets.length < 2) return `You miss ${numbers(sets[0]?.missing ?? 0)}.`;
  return `You miss ${sets.slice(0, 3).map((s, i) => `${i ? s.missing : numbers(s.missing)} of ${s.name}`).join(", ").replace(/, ([^,]*)$/, " and $1")}${sets.length > 3 ? ", and more" : ""}.`;
}
/** Said wherever a box is suggested: a divider is no promise. */
export const NOT_KNOWN = "Nobody has listed what is in it, so you may find all of them or none.";

// ---- A private box, said in public ----

const SORT_OF: Partial<Record<Box["sort"], DigSort>> = { set: "set", name: "name", last: "name" };
/** What a box of "Find it in the box" would say, from the cards that are listed in it. Null: a case, or nothing in it names a set. */
export function publicBox(b: Pick<Box, "key" | "name" | "kind" | "sort" | "rule">, cards: readonly Pick<BoxCard, "set_name" | "category" | "year">[]): Omit<DigBox, "key"> | null {
  if (b.kind === "case" || b.rule.form === "slab") return null;
  const sets = new Map<string, { say: string; n: number; year: number; at: number }>();
  for (const c of cards) {
    if (!c.set_name.trim()) continue;
    const p = placeOfSet(c), sport = SPORT.test(norm(c.category)), had = sets.get(p.key);
    if (had) { had.n++; continue; }
    const name = c.set_name.trim().slice(0, MAX_SAY), say = !sport || p.year === null || name.includes(String(p.year)) ? name : `${p.year} ${name}`;
    // Football and baseball of the same name and year read the same on a divider.
    const same = [...sets.values()].find((x) => norm(x.say) === norm(say));
    if (same) { same.n++; sets.set(p.key, same); continue; }
    if (say.length <= MAX_SAY && !saysPrice(say)) sets.set(p.key, { say, n: 1, year: p.year ?? 9999, at: p.at });
  }
  if (!sets.size) return null;
  const says = [...new Set(sets.values())].sort((x, y) => y.n - x.n).slice(0, MAX_SAYS).sort((x, y) => x.year - y.year || x.at - y.at).map((s) => s.say);
  // Its name may say what the cards cost, which was nobody's business until now.
  return { name: saysPrice(b.name) ? "" : b.name.slice(0, MAX_DIG_NAME).trim(), kind: b.kind === "binder" ? "binder" : "box", says, sort: b.sort === "number" ? (sets.size === 1 ? "set" : "none") : SORT_OF[b.sort] ?? "none", from: b.key };
}

// ---- The digging list ----

export interface DigSet {
  /** The set on their list (set_chases). */
  id: number;
  /** Its set_key, to look up the names of its cards. */
  key: string;
  name: string;
  /** false: the divider names the time it is from, not the set itself. */
  sure: boolean;
  /** Numbers still missing, and those found here at the show that are not in the collection yet. */
  slots: string[];
  found: string[];
  names: Record<string, string>;
}
/** What the walk says about one box. */
export interface WalkDig { name: string; kind: DigBox["kind"]; sort: DigSort; sets: { name: string; missing: number }[] }
export interface DigTable { show_vendor_id: number; vendor: string; booth: string; boxes: (Pick<DigBox, "name" | "kind" | "says" | "sort"> & { sets: DigSet[] })[] }
/** In the order the cards lie in the box. */
export function inBoxOrder(set: Pick<DigSet, "slots" | "names">, sort: DigSort): string[] {
  const by = [...set.slots].sort(compareSlots);
  return sort !== "name" ? by : by.sort((a, b) => Number(!set.names[a]) - Number(!set.names[b]) || (set.names[a] ?? "").localeCompare(set.names[b] ?? "", "en"));
}
