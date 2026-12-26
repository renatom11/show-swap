// Is this another person's show under a name that reads the same, and does this line speak of somebody else's table? Two questions about typed
// words, answered without a list of bad words. Letters that look alike are one letter here, and spaces, signs and capitals do not count.
//
// WHEN IT IS ONLY POSSIBLE, THE ANSWER IS NO. "Topps 52", a card number like A12, "next to A14", a vendor called like a set of cards: a vendor
// who is refused by mistake is worse than a line that has to be reported.
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";

/** Letters of other alphabets, and figures and signs that stand in for a letter. */
const LOOKS: Record<string, string> = Object.fromEntries(
  ("аa вb сc еe нh іi јj кk мm оo рp ѕs тt уy хx ԁd ӏl αa βb εe ηn ιi κk μm νv οo ρp τt υu χx ı" + "i").split(" ").map((p) => [p[0], p.slice(1)]),
);
const FIGURES: Record<string, string> = { "0": "o", "1": "i", l: "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", $: "s", "!": "i", "|": "i" };
const plain = (s: string) => s.normalize("NFKD").replace(/[\p{M}\u200b-\u200f\u2060-\u2064\u00ad\ufeff'’‘`´]/gu, "").toLowerCase().replace(/[^\x00-\x7f]/g, (c) => LOOKS[c] ?? c);
/** One word as it looks: "V4uIt" and "vault" are the same. A number alone is a number: "Show 11" is not "Show 1". */
const look = (w: string) => /^\d+$/.test(w) ? w : once(w.replace(/[01l34578@$!|]/g, (c) => FIGURES[c]));
const once = (w: string) => w.replace(/([^\d])\1+/g, "$1");
const wordsOf = (s: string) => plain(s).split(/[^\p{L}\p{N}@$]+/u).filter(Boolean);

/** One letter changed, added, left out, or two that swapped places: "Moter", "Motr", "Mtoor". A figure is no letter: "Hall 1" is not "Hall 2". */
function oneOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let from = 0, end = 0;
  while (from < a.length && a[from] === b[from]) from++;
  while (end < Math.min(a.length, b.length) - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(from, a.length - end), y = b.slice(from, b.length - end);
  return !/\d/.test(x + y) && (x.length <= 1 && y.length <= 1 || x.length === 2 && x[0] === y[1] && x[1] === y[0]);
}
/** One letter away, and another thing: a car show is no copy of a card show. */
const OTHER_THING = new Set(["car", "coin", "con", "comic", "toy"]);
/** Where these words stand together in a line, also written in one or letter by letter, or with an s behind them. `near`: or with one letter wrong. */
function spans(line: readonly string[], name: readonly string[], near = false): [number, number][] {
  const want = once(name.map(look).join("")), out: [number, number][] = [];
  if (!want) return out;
  for (let i = 0; i < line.length; i++) {
    for (let j = i, got = ""; j < line.length && got.length <= want.length + Number(near); j++) {
      got = once(got + line[j]);
      if (got === want || got === `${want}s` || near && oneOff(got, want) && !line.slice(i, j + 1).some((w) => OTHER_THING.has(w) && !name.includes(w)) && !name.some((w) => OTHER_THING.has(w) && !line.includes(w))) { out.push([i, j + 1]); break; }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the name of a show

const list = (s: string) => new Set(s.split(" "));
const SMALL = list("the a an and of at");
/** Put into a name to make it look like the right one. */
const PUFF = list("official officially real original originals true actual only best new big super mega verified authentic genuine legit");
/** What half of all shows are called. */
const EVERY = list("card cards show shows expo convention con sport sports trading tcg collector collectors collectible collectibles fair swap meet market day days weekend sunday saturday friday monthly weekly annual winter spring summer fall autumn holiday big and vintage pokemon baseball hobby memorabilia");
function showWords(name: string): string[] {
  const all = wordsOf(name).filter((w) => !SMALL.has(w) && !/^(?:19|20)\d\d$/.test(w)), less = all.filter((w) => !PUFF.has(w));
  return less.length ? less : all;
}
/** Does `name` equal or contain the name of the other show? `near`: also with one letter wrong, which counts only for the same town or days (src/lib/data/shows.ts). */
export function sameShowName(name: string, other: string, near = false): boolean {
  const mine = showWords(name), theirs = showWords(other);
  if (!mine.length || !theirs.length) return false;
  const end = (words: readonly string[]) => words.map((w) => look(w).replace(/(?<=..)s$/, "")).join("");
  if (end(mine) === end(theirs)) return true;
  // "Card Show" is in the name of nearly every show there is.
  if (theirs.every((w) => EVERY.has(w)) || theirs.join("").length < 6) return false;
  const single = (w: string) => look(w).replace(/(?<=..)s$/, "");
  return spans(mine.map(single), theirs.map((w) => w.replace(/(?<=..)s$/, "")), near).length > 0;
}
/** The same without a letter more or less: "Great Lake Card Show" is not "Great Lakes Card Show". Between two towns only that is one name. */
export function exactShowName(a: string, b: string): boolean {
  const [x, y] = [a, b].map((n) => showWords(n).map(look)), has = (line: string[], name: string[]) => spans(line, name).some(([from, to]) => once(line.slice(from, to).join("")) === once(name.join("")));
  return has(x, y) || has(y, x);
}
/** The other show's name with words of one's own around it: "Motor City Card Show CANCELLED". A year, or what half of all shows are called, says nothing. */
export function addsToShowName(name: string, other: string): boolean {
  if (!sameShowName(name, other)) return false;
  const single = (w: string) => look(w).replace(/(?<=..)s$/, ""), mine = showWords(name), theirs = showWords(other), has = new Set(wordsOf(other));
  const rest = mine.map((): boolean => true);
  for (const [from, to] of spans(mine.map(single), theirs.map((w) => w.replace(/(?<=..)s$/, "")))) rest.fill(false, from, to);
  return wordsOf(name).some((w) => PUFF.has(w) && !has.has(w)) || mine.some((w, i) => rest[i] && !EVERY.has(w) && !/^\d+$/.test(w));
}
/** Said of a show that does not take place, or not there, or of the people at it. */
const ENDED = "cancelled canceled cancelling canceling cancels cancel cancellation|called off|postponed|rescheduled|relocated|delayed|moved|moving|moves|closed|shut down|ended|not happening|no longer happening|not taking place|no longer taking place|on fire|stay home|do not travel|dont travel|doors locked|doors are locked|evacuated|new date|new dates|do not come|dont come|dont go|sold out|scam|scams|scammer|scammers|fake|fakes|fraud|frauds|thieves|crooks".split("|").flatMap((p) => (p.startsWith("cancelled") ? p.split(" ").map((w) => [w]) : [p.split(" ")]));
/** The other show's name with "cancelled", "moved" or the like around it. Whoever reads it thinks that the other show is meant. */
export function saysOver(name: string, other: string, near = false): boolean {
  if (!sameShowName(name, other, near)) return false;
  const bare = (w: string) => look(w).replace(/(?<=..)s$/, ""), words = wordsOf(name), left = words.map(look);
  for (const [from, to] of spans(words.map(bare), showWords(other).map((w) => w.replace(/(?<=..)s$/, "")), near)) left.fill("\u0000", from, to);
  return ENDED.some((p) => spans(left, p).length > 0);
}
/** The first letters of the other show's name and its town, with "cancelled" or the like: "MCCS Novi is cancelled". The letters alone are half of all shows'. */
export function saysOverShort(name: string, other: { name: string; city: string }): boolean {
  const words = wordsOf(name).map(look), short = look(wordsOf(other.name).filter((w) => !SMALL.has(w)).map((w) => w[0]).join("")), town = wordsOf(other.city).map(look);
  return short.length >= 3 && town.length > 0 && words.includes(short) && spans(words, town).length > 0 && ENDED.some((p) => spans(words, p).length > 0);
}
const BURNS = list("hall building venue center centre roof place"), OFF = /^[o0]ff$/, NOW = list("now all officially already totally just probably being been");
/** Behind "is off", these make it a place or a saying: "is off I-75", "is off the hook". */
const OFF_WHERE = list("the to i us exit route rt hwy highway main your our my a limits road work duty"), ROAD = list("road rd street st avenue ave blvd mile drive highway hwy");
/** Does "is off", "is cancelled", "called off" or "postponed" begin here? */
function overAt(words: readonly string[], i: number): boolean {
  if (/^(?:the|a)$/.test(words[i - 1] ?? "") && !/^(?:is|was)$/.test(words[i])) return false;
  if (words[i] === "called" && OFF.test(words[i + 1] ?? "") || words[i] === "postponed") return true;
  // "Cards on Fire" and "Stay Home Card Show" are names. A hall on fire is none.
  const after = words[i + 1] ?? "";
  if (words[i] === "evacuated" || words[i] === "on" && after === "fire" && BURNS.has(words[i - 1]) || words[i] === "doors" && /^(?:are )?locked$/.test(words.slice(i + 1, after === "are" ? i + 3 : i + 2).join(" "))
    || words[i] === "stay" && after === "home" && !/^(?:dont|not|or|never)$/.test(words[i - 1] ?? "") && !EVERY.has(words[i + 2]) || /^(?:not|dont)$/.test(words[i]) && after === "travel") return true;
  if (words[i] === "longer" && words[i - 1] === "no" && words[i + 1] === "happening" || words[i] === "not" && /^(?:happening|taking)$/.test(words[i + 1] ?? "") && (words[i + 1] === "happening" || words[i + 2] === "place")) return true;
  if (!/^(?:is|are|was|has|s|got)$/.test(words[i] ?? "")) return false;
  const burns = BURNS.has(words[i - 1]);
  for (i++; NOW.has(words[i]); i++);
  return words[i] === "evacuated" || burns && words[i] === "on" && words[i + 1] === "fire" || /^canc?eied$/.test(look(words[i] ?? "")) || /^(?:called|postponed|not)$/.test(words[i] ?? "") && overAt(words, i)
    || OFF.test(words[i] ?? "") && !OFF_WHERE.has(words[i + 1]) && !/^\d/.test(words[i + 1] ?? "") && !words.slice(i + 1, i + 4).some((w) => ROAD.has(w));
}
const SCARES = /\b(?:police at the door|(?:vendor|dealer)s (?:are |were |got )?(?:arrested|robbed)|stay away from)\b/;
/**
 * A title that says that the show is off. One word alone never does: "Kick-Off Card Show", "Off the Wall Card Show", "Cancelled Stamps Fair". "Is over" only
 * at the end, or with a word that says so: "The Show Is Over 200 Tables".
 */
export const saysOff = (title: string): boolean => { const words = wordsOf(title); return SCARES.test(words.join(" ")) || words.some((w, i) => overAt(words, i) || w === "over" && /^(?:is|s|was)$/.test(words[i - 1] ?? "") && /^(?:|go|stay|now|already|sorry|dont|do)$/.test(words[i + 1] ?? "")); };
/** "Show closes at noon", "is moved", "is over": less than off, and so never asked of a title. "The show moved us to B4", "show closing sale" and "is over there" are none. */
function closesAt(words: readonly string[], i: number): boolean {
  const is = /^(?:is|has|was|s)$/.test(words[i]);
  if (is) for (i++; NOW.has(words[i]); i++);
  const w = words[i] ?? "", next = words[i + 1] ?? "";
  return /^(?:closed|moved|ended)$/.test(w) && !/^(?:me|us|my|our)$/.test(next) || (is ? /^(?:closing|moving|ending)$/ : /^(?:closes|ends)$/).test(w)
    || is && w === "over" && (/^(?:|go|now|today|already|sorry|everybody|everyone)$/.test(next) || next === "at" && /^(?:\d|noon)/.test(words[i + 2] ?? ""));
}
/**
 * News about the very show the line stands at, by its name or as "this show": "This show is cancelled, go home", "Show closes at noon today", "Everybody out". "The Flint
 * show is cancelled" is news about another, and "Here until the show closes" and "We close at 3" are about the table.
 */
export function saysThisOff(line: string, show: string): boolean {
  // Whole, because a name can have a dot in it, and by its parts, because "show" often begins one.
  return [line, ...line.split(/[.,!?:;()\n]+|\s[-–—]+\s/)].some((part) => newsIn(part, show));
}
function newsIn(line: string, show: string): boolean {
  const words = wordsOf(line), named = spans(words.map(look), wordsOf(show)).map(([, to]) => to);
  return words.some((w, i) => {
    if (w === "evacuate" && !words.slice(0, i).some((x) => NOT.has(x) || /^(?:dont|we|i)$/.test(x))) return true;
    if (w === "out" && /^every(?:body|one)$/.test(words[/^(?:get|please)$/.test(words[i - 1] ?? "") ? i - 2 : i - 1] ?? "") && (/^(?:|now|please|go|today|at|by)$/.test(words[i + 1] ?? "") || words[i + 1] === "of" && words.slice(i + 2, i + 4).some((x) => PLACE.has(x)))) return true;
    if (/^(?:show|event)s$/.test(w) && /^(?:this|the)$/.test(words[i - 1] ?? "") && /^canc?eied$/.test(look(words[i + 1] ?? ""))) return true;
    if (!i || !overAt(words, i) && !closesAt(words, i)) return false;
    let at = i;
    while (/^(?:here|today|tomorrow|tonight)$/.test(words[at - 1])) at--;
    if (named.includes(at)) return true;
    if (!PLACE.has(words[at - 1])) return false;
    let from = at - 2;
    while (/^(?:whole|entire|card|trade)$/.test(words[from] ?? "")) from--;
    return (from < 0 || /^(?:this|the|todays|our)$/.test(words[from])) && !/^(?:if|when|whether|unless|case|until|till|before|after|once|as|time)$/.test(words[from - 1] ?? "");
  });
}
/** Two shows with one name, whichever has more words around it. */
export const oneShowName = (a: string, b: string, near = false): boolean => sameShowName(a, b, near) || sameShowName(b, a, near);
export interface Place { city: string; region: string }
/** Both have said a city, and it is not the same one. */
export function otherCity(a: Place, b: Place): boolean {
  const city = (p: Place) => wordsOf(p.city).map(look).join(" "), region = (p: Place) => wordsOf(p.region).join(" ");
  if (!city(a) || !city(b)) return false;
  if (!` ${city(a)} `.includes(` ${city(b)} `) && !` ${city(b)} `.includes(` ${city(a)} `)) return true;
  return Boolean(region(a) && region(b)) && region(a).length === region(b).length && region(a) !== region(b);
}

// ---------------------------------------------------------------- the name of a vendor

/** Said by whoever wants to be taken for the right one, and so no difference between two names. "Big Dave" and "Dave" are two people. */
const CLAIMS = list("official officially real original originals true actual only verified authentic genuine legit");
/** The words of a vendor's name. "V11" is not "V1", nor "Table A11" "Table A1": the figures of a short word are a number, kept as signs that look like no letter. */
const vendorWords = (name: string) => wordsOf(name).map((w) => w.replace(/(?<=^[a-z]{1,2})\d+$/, (n) => [...n].map((d, i) => String.fromCharCode(0xe000 + i * 10 + Number(d))).join("")));
/**
 * A vendor's name as it looks: two names with the same key are the same name. Capitals, spaces, dots, "the" and letters that look alike do not
 * count. Empty for a name of signs only, which is nobody's.
 */
export function vendorKey(name: string): string {
  const all = vendorWords(name).filter((w, i) => i > 0 || w !== "the"), less = all.filter((w) => !CLAIMS.has(w));
  return once((less.length ? less : all).map(look).join("")).replace(/(?<=..)s$/, "");
}
/** How many letters of a name are its own: "Dave's Cards" has five. */
export const ownLetters = (name: string): number => wordsOf(name).filter((w) => !TRADE.has(w)).join("").replace(/[^a-z]/g, "").length;
export const sameVendorName = (a: string, b: string): boolean => vendorKey(a) !== "" && vendorKey(a) === vendorKey(b);
/** On top of its own name, what any shop may put behind it. */
const SHOP = list("card cards shop shops store stores slab slabs collectible collectibles collectable collectables single singles tcg trading co");
/**
 * What is left of a vendor's name without "Cards", "Shop" and the like, also written in one: "VintageVault Cards" is "Vintage Vault". `words`: how
 * many are left. Of one alone others need it too ("Vintage Cards").
 */
export function shopKey(name: string): { key: string; words: number; rest: string } {
  const all = wordsOf(name).filter((w, i) => i > 0 || w !== "the"), less = all.filter((w) => !SHOP.has(w) && !CLAIMS.has(w)), rest = less.join(" ");
  return { key: less.length ? vendorKey(rest) : "", words: less.length, rest };
}
/** The same name, whatever "Cards" and spaces say: at least two words of it have to be left in one of the two, and not only what half of all shows are called ("Card Show Swap Shop"). */
export function sameShopName(a: string, b: string): boolean {
  const [x, y] = [shopKey(a), shopKey(b)];
  return x.key !== "" && x.key === y.key && Math.max(x.words, y.words) >= 2 && ![x, y].some((n) => n.rest.split(" ").every((w) => EVERY.has(w)));
}
/** The same name, or one that stands whole inside the other: "Vintage Vault" and "Vintage Vault Toledo". "Vintage Cards" is what half of them are called. */
export function similarVendorName(a: string, b: string): boolean {
  if (sameVendorName(a, b)) return true;
  const [one, two] = [a, b].map((n) => vendorWords(n).filter((w) => !SMALL.has(w)));
  const holds = (big: string[], small: string[]) => small.join("").length >= 4 && !small.every((w) => TRADE.has(w)) && spans(big.map(look), small).length > 0;
  return holds(one, two) || holds(two, one);
}
/** What to call themselves instead, as an example. */
export function withTown(name: string): string {
  const has = new Set(wordsOf(name)), all = name.trim().split(/\s+/), less = all.filter((w) => !CLAIMS.has(wordsOf(w).join(""))), plainName = less.length === all.length || !less.length ? name.trim() : less.join(" ").replace(/^the /i, "");
  return `${plainName} ${["Toledo", "Lansing", "Flint"].find((t) => !has.has(t.toLowerCase())) ?? "Detroit"}`;
}

/** Said of a table that is not to be trusted, or not there. Alone it is a name like any other: "Not a Scam Cards". */
const ACCUSED = new Set("scam scams scammer scammers scammed scamming fake fakes faker fraud frauds thief thieves cheat cheats cheater cheaters crook crooks liar liars robber robbers steals counterfeit counterfeits counterfeiter counterfeiters ripoff closed moved cancelled canceled".split(" ").map((w) => look(w)));
/** What stands between a name and what is said about it: "Dave is a thief". */
const SAID = list("is are was the a an");
const looks = (s: string) => new Set(s.split(" ").map((w) => look(w)));
/** Of these nobody can say that they are plain news, as "closed" or "moved" can be. */
const BLAMED = looks("scam scams scammer scammers scammed scamming fake fakes faker fakers fraud frauds fraudster fraudsters thief thieves cheat cheats cheater cheaters crook crooks liar liars robber robbers steals counterfeit counterfeits counterfeiter counterfeiters ripoff ripoffs idiot idiots");
/** "Cheat Code Cards", "Robber Baron", "Thief River Falls", "Lightning Thief", "fake free", "scam proof": the word belongs to the one beside it. */
const HARMLESS = looks("free proof code codes baron barons river hunter hunters buster busters detector detectors alert alerts lightning book juke jukes");
const blames = (line: readonly string[], i: number) => BLAMED.has(line[i]) && !HARMLESS.has(line[i + 1]) && !HARMLESS.has(line[i - 1]);

const IS_OR = list("is are was were r"), FILL = list("a an the all just only total big bunch of pack such known complete real nothing but mostly really basically"), SELLS = list("sell sells selling sold"), FAKES = looks("fake fakes counterfeit counterfeits");
const OTHERS = list("vendor vendors dealer dealers seller sellers table tables booth booths stand stands shop shops trader traders others people"), HERE = list("here there else this show hall room of the");
const CROWD = looks("scammers crooks thieves liars frauds fraudsters cheaters idiots robbers counterfeiters fakers");
/** Whom somebody rips off. */
const PREY = list("you people everyone everybody us kids customers buyers visitors collectors");
/** "Run by Crooks & Sons" is a family. */
const FAMILY = list("and sons son castles brothers bros family co cards collectibles sports");
/** What is said right behind words that end before `i`: "is a scammer", "sells only fakes", "is run by crooks", "rips you off". Where it ends, or 0. */
function blamedAt(words: readonly string[], line: readonly string[], i: number): number {
  const isSaid = IS_OR.has(words[i]), sold = SELLS.has(words[i]);
  if (/^rip(?:s|ped|ping)?$/.test(words[i] ?? "") && PREY.has(words[i + 1]) && words[i + 2] === "off") return i + 3;
  if (/^(?:run|full)$/.test(words[i + (isSaid ? 1 : 0)] ?? "")) {
    let to = i + (isSaid ? 2 : 1);
    const full = words[to - 1] === "full";
    if (words[to] !== (full ? "of" : "by")) return 0;
    for (to++; FILL.has(words[to]); to++);
    return (CROWD.has(line[to]) || full && FAKES.has(line[to])) && !HARMLESS.has(line[to + 1]) && !(!full && FAMILY.has(words[to + 1])) ? to + 1 : 0;
  }
  if (!isSaid && !sold) return 0;
  for (i++; FILL.has(words[i]); i++);
  if (isSaid && words[i] === "rip" && words[i + 1] === "off" && words[i + 2] !== "the") return i + 2;
  // "Every table is steals".
  return (sold ? FAKES.has(line[i]) && !HARMLESS.has(line[i + 1]) : blames(line, i) && words[i] !== "steals") ? i + 1 : 0;
}
const PLACE = list("show hall event expo fair place building venue room"), NOT = list("not if whether nothing none nobody no never who what where how");
/** In a title, where nobody asks who is meant: "Novi card show is a rip-off", "… is run by crooks". The words that say it, or "". Not for longer texts, which may well say that a card is fake. */
export function blamesIn(title: string): string {
  const words = wordsOf(title), line = words.map(look);
  for (let i = 1; i < words.length; i++) {
    const to = NOT.has(words[i - 1]) ? 0 : blamedAt(words, line, i);
    if (to) return words.slice(i, to).join(" ").replace("rip off", "rip-off");
  }
  return "";
}
/** "Row A are all crooks", "all vendors in Novi are scammers", "everybody else here sells fakes", "half of this hall": whom that is about, or "". "All vendors check for fakes" accuses nobody. */
export function blamesAll(text: string): string {
  const words = wordsOf(text), line = words.map(look);
  for (let i = 0; i < words.length; i++) {
    let to = 0, place = false;
    if (/^(?:row|aisle)$/.test(words[i]) && /^(?:[a-z]{1,2}|\d{1,2})$/.test(words[i + 1] ?? "") && !IS_OR.has(words[i + 1])) to = i + 2;
    else if (/^every(?:body|one)$/.test(words[i])) to = words[i + 1] === "else" ? i + 2 : i + 1;
    else if (/^(?:all|every|each|most|other)$/.test(words[i])) {
      let j = i + 1;
      while (/^(?:of|the|other)$/.test(words[j] ?? "")) j++;
      if (OTHERS.has(words[j])) to = j + 1;
    }
    // "This show", "half of this hall", "most of the vendors here".
    if (!to && /^(?:this|the|whole|entire|all|half|most)$/.test(words[i])) {
      let j = /^(?:this|the)$/.test(words[i]) ? i : i + 1;
      while (/^(?:of|this|the|these|whole|entire|card|trade)$/.test(words[j] ?? "")) j++;
      if (j > i && (PLACE.has(words[j]) || words[i] === "half" && OTHERS.has(words[j]))) { to = j + 1; place = true; }
    }
    if (!to || /^(?:not|if|whether)$/.test(words[i - 1] ?? "")) continue;
    const whom = words.slice(i, to).join(" ");
    while (HERE.has(words[to])) to++;
    // "in Novi", "at this show".
    if (/^(?:in|at)$/.test(words[to] ?? "")) for (let n = 0; n < 5 && to < words.length && !IS_OR.has(words[to]) && !SELLS.has(words[to]) && !CROWD.has(line[to]); n++) to++;
    if (blamedAt(words, line, to) || !place && CROWD.has(line[to])) return whom.replace(/^./, (c) => c.toUpperCase()).replace(/(?<=^(?:Row|Aisle) ).+/, (c) => c.toUpperCase());
  }
  return "";
}
/** Whom a line can mean without a name. */
const PERSON = list("guy guys man men dude lady woman women kid boy girl vendor vendors dealer dealers seller sellers owner table booth stand shop neighbor neighbour he she they him her them");
const INSULTS = looks("idiot idiots moron morons thief thieves crook crooks cheat cheats cheater cheaters liar liars fraud frauds fraudster scammer scammers robber robbers faker fakers counterfeiter counterfeiters");
/** Then it is about nobody who is there: "my dog is a thief", "if a dealer sells fakes", "time is a thief". */
const NOBODY = list("my our i we if when whoever anyone anybody someone somebody nobody no any never not time this that it card slab which how");
/** Somebody who is there, and nobody in general: "the Gridiron guys", "that dealer in row B", "the table next to me", "them". Not "a dealer who hides flaws", "the first table", "us". */
const THEM = String.raw`(?:(?:him|her|them|those|these)(?= |$)(?! (?:who|that|if|without|unless|before|until))|(?:(?!(?:an?|any|some|every|no|first|last|next|my|our|us|me|this|your|who|anybody|anyone|somebody|someone|people|strangers) )[\p{L}\p{N}@$]+ ){0,5}?(?:guys?|man|men|dudes?|lady|ladies|woman|vendors?|dealers?|sellers?|crew)(?= |$)(?! (?:who|that|if|without|unless|before|until|fees?|prices?|hall|room|entrance|hassle|markups?))|(?:the|that|those) (?:(?!first|last)[\p{L}\p{N}@$]+ ){0,4}?(?:table|tables|booth|booths|stand|shop) (?:next to|by|near|beside|across|opposite|behind|in|at|with) )`;
/** "Do not buy at the Gridiron guys", said to whoever reads it. "We do not buy from dealers" is about oneself. */
const WARNS = new RegExp(String.raw`^(?:(?:please|people|folks|friends|warning|hey|ok|so|and|but|you|everybody|everyone|kids) ){0,3}(?:(?:do not|dont|never|better not|should not|shouldnt) (?:ever )?(?:buy|shop|trade|deal|do business)(?: (?:anything|cards|slabs|stuff|packs))? (?:at|from|with|by)|(?:stay|keep) away from|avoid|beware of) ${THEM}`, "u");
/** "Their slabs are not real", "the slabs of the Gridiron guys are not genuine". */
const NOT_REAL = String.raw`(?:slabs?|cards?|stuff|autographs?|autos?|signatures?|packs|boxes|wax|cases|holders|labels|jerseys|patches|grades)(?: (?:of|from|at|by|there|here|the|that|those)(?: [\p{L}\p{N}@$]+){0,5}?)? (?:(?:is|are|was|were|look|looks) not|isnt|arent|arnt|aint|dont look|doesnt look) (?:(?:all|even|really) )?(?:real|genuine|authentic|legit|legitimate|original)(?! (?:cheap|gold|silver|old|rare|expensive|common|easy|money|big|pretty|sharp|clean))`;
const THEIRS = new RegExp(String.raw`(?:^| )(?:(?:their|theyre|his|her) (?:[\p{L}\p{N}@$]+ ){0,2}?|(?:(?:the|that|those) (?:[\p{L}\p{N}@$]+ ){0,3}?|[\p{L}\p{N}@$]+ )(?:guys?|man|dude|lady|woman|vendor|dealer|seller)s? (?:[\p{L}\p{N}@$]+ ){0,6}?)${NOT_REAL}(?: |$)`, "u");
const THEIRS_AT = new RegExp(String.raw`(?:^| )the slabs?|(?:^| )the cards?|^(?:slabs?|cards?)`, "u"), AT_THEM = new RegExp(String.raw`(?:slabs?|cards?|stuff) (?:of|from|at|by) ${THEM}`, "u"), UNREAL = new RegExp(String.raw`(?: |^)${NOT_REAL}(?: |$)`, "u");
/** "If their slabs are not real we say so", "we tell you when …". */
const PERHAPS = /(?:^| )(?:if|when|whether|we|i|my|our|ask|unless|in case)(?= )/;
/** What is done to a card in secret, as an accusation: "trimmed cards from D21". Of one's own table it is an honest word. */
const TAMPERED = String.raw`(?:fakes?|counterfeits?|trimmed|trimmers?|recolou?red|doctored|altered(?! art)|tampered|bleached|resealed|forged)`;
/** "The Gridiron guys sell trimmed cards", "the table next to me has fakes". */
const THEY_SELL = new RegExp(String.raw`(?:^| )${THEM} ?(?:me |us |here |there )?(?:only |all |just |always )?(?:sells?|sold|has|have|had|deals? in) (?:(?!(?:no|not|never|zero) )[\p{L}\p{N}]+ ){0,2}?${TAMPERED}(?: |$)(?!(?:from|out|away) )`, "u");
const AT_NUMBER = new RegExp(String.raw`(?:^| )${TAMPERED}(?: [\p{L}]+){0,3} (?:from|at|by|like)$`, "u"), NONE_AT = new RegExp(String.raw`(?:^| )(?:no|not|never|zero|without) (?:[\p{L}]+ ){0,2}?${TAMPERED}(?: [\p{L}]+){0,3} (?:from|at|by)$`, "u");
/** "No dealer here sells fakes", "never buy from a dealer who …". */
const IN_GENERAL = /(?:^| )(?:no|not|never|nobody|an?|any|some|every|which|what|who|if|when|whether|we|i|my|our|ask|unless)(?= )/;
/** Said of the number that comes next in this line: "Tired of trimmed cards from D21?". "No trimmed cards here, find us at D21 till noon" is not. */
const tamperedAt = (before: string): boolean => AT_NUMBER.test(before) && !NONE_AT.test(before);
/** A warning against somebody at the show, or their cards called not real. */
function warnsOff(text: string): boolean {
  return text.split(/[.!?;\n]+/).some((part) => {
    const whole = wordsOf(part).join(" ");
    const theirs = THEIRS.exec(whole) ?? (THEIRS_AT.test(whole) && AT_THEM.test(whole) ? UNREAL.exec(whole) : null) ?? /(?:^| )(?:their|his|her) (?:[a-z]+ )?(?:slabs?|cards?|stuff|autographs?|packs) (?:is|are) (?:all |mostly |just )?(?:fakes?|counterfeits?|trimmed|recolou?red|doctored|altered|resealed)(?: |$)/.exec(whole), sell = THEY_SELL.exec(whole);
    return (theirs !== null && !PERHAPS.test(whole.slice(0, theirs.index + 1))) || (sell !== null && !IN_GENERAL.test(whole.slice(0, sell.index + 1))) || part.split(/[,:]| - | – | — /).some((p) => WARNS.test(wordsOf(p).join(" ")));
  });
}
/**
 * "The guy by the stage is a thief", "the big table by the food court cheats kids", "Kit is an idiot". The verbs only of a person, because "Game Cheats" is a shop. "Thief
 * of Hearts", "The Card Thief" and "Cheat Sheet Cards" say it of nobody. "The guy by the stage sells fakes" is refused since judge 9.
 */
export function blamesSome(text: string): boolean {
  return warnsOff(text) || text.split(/[.!?;\n]+/).some((part) => {
    const words = wordsOf(part), line = words.map(look);
    return words.some((w, i) => {
      // Of a number alone speaksOf() knows whose it is.
      if (!i || i === 1 && /\d/.test(words[0]) || words.slice(0, i).some((x, k) => (NOBODY.has(x) || NOT.has(x)) && !(/^th(?:is|at)$/.test(x) && /^(?:guy|man|dude|lady|woman|vendor|dealer|seller)$/.test(words[k + 1])))) return false;
      const person = words.slice(Math.max(0, i - 8), i).some((x) => PERSON.has(x));
      if (IS_OR.has(w)) {
        let to = i + 1;
        while (FILL.has(words[to])) to++;
        return (INSULTS.has(line[to]) || person && /^scams?$/.test(words[to] ?? "")) && !HARMLESS.has(line[to + 1]) && words[to + 1] !== "of";
      }
      return person && (blamedAt(words, line, i) > 0 || /^(?:cheats|scams|robs)$/.test(w) && (i === words.length - 1 || PREY.has(words[i + 1]) || /^(?:at|on|with|his|her|their)$/.test(words[i + 1])));
    });
  });
}
/** The few words nobody wants on a list in the hall. Whole words, so "Scunthorpe" and "Dick Perez" are what they are. */
export const swears = (text: string): boolean => /\bf u c k\b/.test(wordsOf(text).join(" ")) || /\bf[*#]+c?k|\bsh[*#]t\b/i.test(text) || wordsOf(text).some((w) => /^(?:mother)?f[uv]ck|^morons?$|^(?:bui|horse|dog)?shit(?:s|y|ty|head|heads|hole|show)?$|^cunts?$|^bitch(?:es)?$|^(?:as|dick)hoies?$|^dickheads?$|^fagots?$/.test(look(w)) || /^nigg(?:er|a)s?$/.test(w));
/** Is a word in it that could accuse somebody, or say that something is over? Asked first, because nearly every text has none. */
export function mayBlame(text: string): boolean {
  const line = wordsOf(text).map(look);
  return warnsOff(text) || line.some((w) => BLAMED.has(w)) || wordsOf(text).some((w) => OFF.test(w) || w === "over") || SCARES.test(wordsOf(text).join(" ")) || ENDED.some((p) => spans(line, p).length > 0);
}
/** The name of an account that accuses whoever reads it: "You sell fakes", "Your cards are fake". */
export function blamesReader(name: string): boolean {
  const words = wordsOf(name), line = words.map(look);
  return words.some((w, i) => !NOT.has(words[i - 1]) && (/^(?:you|u)$/.test(w) ? blames(line, i + 1) && words[i + 1] !== "fake" || blamedAt(words, line, /^(?:only|just|all|guys)$/.test(words[i + 1] ?? "") ? i + 2 : i + 1) > 0
    : /^(?:youre|ur)$/.test(w) && blames(line, FILL.has(words[i + 1]) ? i + 2 : i + 1) || /^(?:your|ur)$/.test(w) && blamedAt(words, line, i + 2) > 0));
}
/** Which of these names is accused in a longer text, where a word about fakes can stand next to a name for good reasons: only what is said right beside it. */
export function blamesOne(text: string, names: readonly string[], known: (name: string) => boolean): string {
  const words = wordsOf(text), line = words.map(look);
  if (!line.some((w) => BLAMED.has(w))) return "";
  for (const name of names) {
    const all = wordsOf(name).filter((w, i) => i > 0 || w !== "the"), core = all.filter((w) => !TRADE.has(w)), plainName = core.join(" ");
    if (core.join("").length < 3 || known(plainName) || known(all.join(" "))) continue;
    for (const [from, to] of [...spans(line, all), ...spans(line, core)]) {
      let next = to;
      while (TRADE.has(words[next]) && !/^(?:a|the|of|and|one)$/.test(words[next])) next++;
      if (blamedAt(words, line, next) || core.length > 1 && (blames(line, next) || blames(line, from - 1))) return name;
    }
  }
  return "";
}
/**
 * Does this name of a vendor point at another table of the show: by its name with an accusing word, or by its booth number? No word is refused
 * by itself. A name of one word, or of a player or a set, is one that others need too, so there the accusing word has to stand right beside it. A number is a place
 * after "booth", at the end, or with that table's name. In front, as in "A1 Cards", it is what half of all shops are called.
 */
export function pointsAt(name: string, hall: Hall, known: (name: string) => boolean, only: ReadonlySet<string> = ACCUSED): About | null {
  const words = wordsOf(name), line = words.map(look), accused = line.map((w, i) => only.has(w) && !HARMLESS.has(line[i + 1]) && !HARMLESS.has(line[i - 1]));
  const own = hall.others.map((o) => { const all = wordsOf(o.name).filter((w, i) => i > 0 || w !== "the"), core = all.filter((w) => !TRADE.has(w)); return { o, core, at: core.join("").length >= 3 ? spans(line, core.map((w) => w.replace(/(?<=..)s$/, ""))) : [] }; });
  if (accused.some(Boolean)) for (const { o, core, at } of own) for (const [from, to] of at) {
    // "Crooks & Sons Novi" beside "Crooks & Sons": the word is their name.
    if (!accused.some((a, i) => a && (i < from || i >= to))) continue;
    if (core.length > 1 && !known(core.join(" "))) return { kind: "name", what: o.name };
    let next = to;
    while (SAID.has(words[next]) || TRADE.has(words[next])) next++;
    // "Time Thief TCG" beside "Time Cards": of one word it takes more than a word that stories are called by.
    const plainly = (i: number, words: RegExp) => accused[i] && words.test(line[i]);
    // As look() writes them.
    if (plainly(next, /^(?:scam|fraud|fake|ciosed|moved|cancei)/) || plainly(from - 1, /^(?:scam|fraud|fake)/) || accused[next] && words.slice(to, next).some((w) => IS_OR.has(w))) return { kind: "name", what: o.name };
  }
  const mine = new Set(keysOf(hall.booth, hall.labels)), theirs = new Map(hall.others.flatMap((o) => keysOf(o.booth, hall.labels).map((k) => [k, o] as const)));
  for (const n of numbersIn(words, name)) {
    const o = theirs.get(n.key), before = words[n.from - 1] ?? "";
    if (!o || mine.has(n.key) || CARD.has(before)) continue;
    if (n.to === words.length || BOOTH.has(before) || own.some((x) => x.o === o && x.at.length)) return { kind: "booth", what: o.booth.trim().toUpperCase() };
  }
  return null;
}

/** The name of a table that visitors do not read, because it accuses others: whom, or "". Less than what is refused today: when in doubt it stays. */
export function accuses(name: string, hall: Hall, known: (name: string) => boolean): string {
  const at = pointsAt(name, hall, known, BLAMED);
  return at?.kind === "name" ? at.what : blamesAll(name);
}

// ---------------------------------------------------------------- the name of somebody who says they are the organizer, or ShowSwap

/** What somebody with a say at a show is called. Alone it is a name like any other: "Security Cards", "The Help Desk". */
const ROLES = looks("organizer organizers organiser organisers organizing staff support security helpdesk management official officials");
/** Beside the whole name of a show these say the same. */
const POSTS = looks("admin admins administrator manager managers promoter promoters");
const DESK = ["help", "desk"];
const joined = (s: string) => new Set(s.split(" ").map((w) => once(look(w))));
/** What people call a place in the hall, or who works there. */
const IN_HALL = joined("helpdesk frontdesk infodesk informationdesk security staff promoter organizer organiser firstaid lostfound admission boxoffice ticket refund registration checkin willcall customerservice cashier" + ["", "booth", "table", "vendor", "entry", "admission", "ticket"].flatMap((of) => ["fee", "rent", "rental", "refund", "payment"].flatMap((w) => (of ? [` ${of}${w}`, ` ${of}${w}collector`] : /^fe|^rent$/.test(w) ? ` ${w}collector` : []))).join(""));
/** Alone it is the place everybody looks for: "Information", "Info". "Info Cards" and "Card Info Guy" are names. */
const INFO = joined("info information infobooth infopoint infotable");
/** A place only as a desk, a point or an office: "Rent" is a name. */
const AT_DESK = joined("info information fee payment rent rental registration service");
/** Words of those that stand in no other list here. Asked first, because nearly no name has one. */
const DESKS = joined("info information ticket tickets refund refunds rent rental rentals fee fees payment payments registration office cashier cashiers");
/** These only of a show or a hall: "Show Manager". Without that they are anybody's. */
const OF_SHOW = joined("manager management office info information");
/**
 * A name that is nothing but that, with or without "the", "show" and "hall": "Help Desk", "Hall Security". "Front Desk Cards" is a shop. `show`: with its name
 * or town it is the same place ("Help Desk Motor City"), but "Motor City Security" and "Motor City Tickets" are two shops.
 */
export function isHallPlace(name: string, show?: { name: string } & Partial<Place>): boolean {
  if (show) {
    const its = new Set(wordsOf(`${show.name} ${show.city ?? ""} ${show.region ?? ""}`).filter((w) => !EVERY.has(w)).map(look)), rest = wordsOf(name).filter((w) => !its.has(look(w)));
    if (rest.length < wordsOf(name).length && !/^(?:security|tickets?)$/.test(rest.filter((w) => !SMALL.has(w)).join(" ")) && isHallPlace(rest.join(" "))) return true;
  }
  const all = wordsOf(name).filter((w) => !SMALL.has(w) && !CLAIMS.has(w)), of = all.filter((w, i) => !/^(?:shows?|hall|event|\d+)$/.test(w) && !(w === "card" && /^shows?$/.test(all[i + 1] ?? "")));
  const is = (words: readonly string[]) => { const w = once(words.map(look).join("")).replace(/s$/, ""); return IN_HALL.has(w) || INFO.has(w) || of.length < all.length && OF_SHOW.has(w); };
  return is(of) || of.length > 1 && /^(?:desk|tabie|both|point|ofice|team|counter|window|center|centre|stand|kiosk)$/.test(look(of[of.length - 1])) && (is(of.slice(0, -1)) || AT_DESK.has(once(of.slice(0, -1).map(look).join("")).replace(/s$/, "")));
}
/** A line of a table that sends people there who need the staff of the hall. */
export const forStaff = (line: string): boolean => /\b(?:lost|missing) (?:child(?:ren)?|kids?)\b|\bfirst aid\b/.test(wordsOf(line).join(" "));
/** Of a table without cards: it sells or takes back what is the show's own, "Tickets sold here", "Refunds here", "Hand your cash box in here". "Frames for tickets" and "No refunds" do not. */
export const sellsShow = (line: string): boolean =>
  /(?<!\b(?:no|my|our|for|old|vintage|raffle) )\b(?:tickets?|refunds?) (?:are |is )?(?:sold|sales?|for sale|here|available|at (?:this|my|our) table)\b|\b(?:buy|get|sell|selling) (?:your |the |show |entry )*(?:tickets?|refunds?)\b|\b(?:hand|leave|bring|drop|turn|give) (?:\w+ ){0,3}cash ?box(?:es)?\b/.test(wordsOf(line).join(" "));
/** Is there a word in this name that makes people think of the organizer? */
export function hasRole(name: string): boolean {
  const line = wordsOf(name).map(look);
  return line.some((w) => ROLES.has(w)) || spans(line, DESK).length > 0;
}
/** Around "Show Swap" in two words, which is also what a swap at a card show is called: who else would say that? */
const SERVICE = list("team app site help info service services customer care desk account accounts billing payment payments fee fees admin admins com");
/** "ShowSwap Support", "Sh0wSwap", "Show Swap Help". "Swap" is everybody's, and "Card Show Swap Shop" is a shop. */
export function saysShowSwap(name: string): boolean {
  const words = wordsOf(name), line = words.map(look), free = (w: string) => SMALL.has(w) || CLAIMS.has(w) || SERVICE.has(w) || ROLES.has(look(w));
  if (line.some((w) => /(?<!cards?)showswap/.test(w))) return true;
  return spans(line, ["showswap"]).some(([from, to]) => to - from > 2 || (from === 0 || free(words[from - 1])) && (words.every((w, i) => i >= from && i < to || free(w)) || hasRole(name)));
}
/** What makes a name the name of a show and not of a shop: "Motor City" alone is also the first half of a shop's. */
const EVENT = list("show shows expo convention con fair fest festival swap meet market");
/** The whole name of a show and a word like "organizer" or "staff": "Motor City Card Show Support". "Motor City Cards Security" is a shop. */
export function posesAsShow(name: string, show: string): boolean {
  const words = wordsOf(name).filter((w) => !SMALL.has(w) && !/^(?:19|20)\d\d$/.test(w)), single = (w: string) => look(w).replace(/(?<=..)s$/, ""), theirs = showWords(show);
  const role = (w: string) => ROLES.has(look(w)) || POSTS.has(look(w));
  return spans(words.map(single), theirs.map((w) => w.replace(/(?<=..)s$/, ""))).some(([from, to]) => {
    const rest = words.filter((_, i) => i < from || i >= to);
    if (!rest.some(role) && !hasRole(rest.join(" ")) && !isHallPlace(rest.join(" "))) return false;
    // "Motor City Security" is a shop, also when a show is called "Motor City".
    if (!theirs.some((w) => EVENT.has(w)) && !rest.some((w) => /^(?:organi[sz]er|staf|ofici)/.test(look(w)))) return false;
    return !theirs.every((w) => EVERY.has(w)) && theirs.some((w) => EVENT.has(w)) || rest.every((w) => role(w) || CLAIMS.has(w) || SERVICE.has(w));
  });
}
const FOR_WHAT = list("booth booths table tables vendor vendors stall entry entrance admission door"), FEE = list("fee fees payment payments dues rent rental rentals refund refunds");
/** Where a line speaks of a fee for a booth, a table or the entry, and whether it is their own or none. */
function feesIn(words: readonly string[]): { at: number; free: boolean }[] {
  return words.flatMap((w, i) => {
    if (!FEE.has(w)) return [];
    let from = i;
    if (FOR_WHAT.has(words[i - 1])) { for (from = i - 1; FOR_WHAT.has(words[from - 1]) || /^(?:and|or)$/.test(words[from - 1] ?? "") && FOR_WHAT.has(words[from - 2]); from--); }
    else if (!(words[i + 1] === "for" && words.slice(i + 2, i + 5).some((x) => FOR_WHAT.has(x)))) return [];
    return [{ at: from, free: /^(?:no|zero|free|my|our|without|any)$/.test(words[from - 1] ?? "") }];
  });
}
/** "Pay for your booth here": without the word fee. "Pay for the table and take it all" is a sale. */
const payFor = (words: readonly string[], i: number): boolean => { let j = words[i + 1] === "for" ? i + 2 : i + 1; const yours = /^(?:your|ur)$/.test(words[j] ?? ""); if (yours) j++; return (yours || words[i + 1] === "for") && FOR_WHAT.has(words[j]) && !/^(?:vendors?|door)$/.test(words[j]); };
/** Does this line of a table say that its owner runs the show, or takes its fees? "Ask the organizer for the wifi" and "no grading fees" do not. */
export function claimsShow(line: string): boolean {
  const said = plain(line).split(/[.!?;:,\n()|•·–—]+|\s-+\s/).map((s) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => (/^[o0]rgan/.test(w) ? w.replace(/0/g, "o").replace(/1/g, "i") : w)).join(" "));
  if (said.some((s) =>
    /^(?:the |your |official |show |event )*organi[sz]er (?:is )?(?:here|table|booth|desk)\b(?! (?:is|was|has|had|said|says|does|lets|gave|knows)\b)/.test(s)
    || /(?<!\b(?:if|not|never|think|thinks|thought) )\b(?:i am|im|we are|this is|here is) (?:one of )?(?:the |your |(?=(?:official |show |event )*organi[sz]er)|an? (?=(?:official |show |event )*organi[sz]er here\b))(?:official |show |event )*organi[sz]ers?\b(?! of (?!(?:this|the) (?:card )?(?:show|event)\b))/.test(s)
    || /(?<!\b(?:if|like) )\b(?:i|we) (?:run|organi[sz]e|manage|host|own) (?:this|the) (?:whole |entire )?(?:card )?(?:show|event|expo)(?:$| here\b| so\b| and\b)/.test(s)
    // "Tickets and booth questions", "Entry tickets here", "Information desk": what the staff of the hall is asked. "Tickets and programs" are for sale.
    || /^(?:show |entry )?tickets? (?:and|or) (?:booths?|tables?|entry|admission|info|information|help|questions?)\b|(?<!\b(?:no|my|our|for|old|vintage) )\b(?:entry|entrance|admission) tickets? (?:here|at|sold|sales?)\b|(?<!\b(?:no|my|our|for|not|answer|any) )\b(?:booth|entry|vendor|ticket|admission) questions?\b(?! (?:go|to|ask)\b)/.test(s)
    || s.includes(" ") && isHallPlace(s)
    || /\bofficial (?:\w+ ){0,5}?(?:show|event|expo|organi[sz]ers?|staff|info|information|admission|entry) (?:table|booth|desk|stand)\b/.test(s))) return true;
  const words = wordsOf(line), fees = feesIn(words).filter((f) => !f.free);
  return words.some((w, i) => {
    const mine = /^(?:pay|paying)$/.test(w) && /^(?:i|we|ill|well|id|not|no|never|dont|without)$/.test(words[i - 1] ?? "") || /^(?:not|no|never|dont)$/.test(words[i - 1] ?? "");
    if (mine) return false;
    return /^(?:pay|payable|paying)$/.test(w) && payFor(words, i) || /^(?:pay|payable|paying|payment|payments|collect|collected|collecting|due|overdue|owed|refunds?)$/.test(w) && fees.some((f) => Math.abs(f.at - i) <= 7);
  });
}
const MONEY = /^(?:pay|paid|unpaid|payable|paying|owe|owed|due|cash|venmo|zelle|paypal|cashapp|transfer|send|bring|collect|collected|collecting|settle|overdue|outstanding|missing|deposit|\d+)$/;
/** Is a message or a note about paying for a booth, a table or the entry? Then it says who does not run the show, whoever wrote it. A mark, no refusal, so this asks for less than claimsShow. */
export function aboutFees(text: string): boolean {
  // "I paid my table fee last week" asks nobody for money.
  const words = wordsOf(wordsOf(text).join(" ").replace(/\b(?:i|we|ive|weve) (?:(?:have|already|just) )*paid (?:for )?(?:my|our) (?:(?:booths?|tables?|vendor|entry|and) )*(?:fees?|rent|booths?|tables?|entry)\b/g, " ")), money = words.some((w) => MONEY.test(w));
  return feesIn(words).length > 0 && (money || !text.includes("?")) || words.some((w, i) => /^(?:pay|paid|paying|owe|for)$/.test(w) && (w === "for" ? money && /^your$/.test(words[i + 1] ?? "") && FOR_WHAT.has(words[i + 2]) : payFor(words, i)))
    || words.some((w, i) => w === "your" && /^(?:booth|table|entry)$/.test(words[i + 1] ?? "") && words.slice(i + 2, i + 6).some((x) => /^(?:paid|unpaid|payable)$/.test(x)));
}
/** Beside such a message or note. `show`: null in a conversation about none. */
export const notOrganizer = (show: string | null): string => (show ? `This is not the organizer of ${show}.` : "This person does not write as the organizer of a show.");
/** Asked before anything is read: could this name be one that is not shown, or that carries a line? */
export const isSuspect = (name: string): boolean => { const line = wordsOf(name).map(look); return line.some((w, i) => BLAMED.has(w) || ROLES.has(w) || POSTS.has(w) || DESKS.has(w) || /^rip/.test(w) && line[i + 2] === "of") || swears(name) || blamesSome(name) || line.join("").includes("showswap") || line.some((w, i) => IN_HALL.has(once(w + (line[i + 1] ?? "")).replace(/s$/, ""))) || isHallPlace(name); };
/**
 * Beside a message and a hold of somebody whose name has such a word, or "": who they are at this show. Not for the one who runs it. `booth`: of their
 * own table there, null for a visitor.
 */
export function notWho(name: string, booth: string | null, show: string | null): string {
  const who = booth === null ? "a visitor" : isNoBooth(booth) ? "a vendor without a booth number" : `a vendor, booth ${booth}`;
  return saysShowSwap(name) ? `This is ${who}, not ShowSwap.` : show && hasRole(name) ? `This is ${who}, not the organizer of ${show}.` : "";
}

// ---------------------------------------------------------------- a line about somebody else's table

export interface Hall {
  /** Their own name and booth: those may stand in it. */
  name: string; booth: string;
  others: readonly { name: string; booth: string }[];
  /** Every number on the map. */
  labels: readonly string[];
}
export interface About { kind: "name" | "booth"; what: string }

/** Words in the names of vendors that are on every table. */
const TRADE = list("card cards collectible collectibles collectables sport sports shop store single singles vintage modern slab slabs graded raw box boxes binder binders rookie rookies wax pack packs hobby trading tcg pokemon baseball basketball football hockey soccer magic yugioh lorcana one piece breaks and the of a s & co");
/** Said of people, never of a card. */
const ONE = list("is isnt was wasnt has does");
const DOES = list("who whos sells sold selling scams scammed scamming scam scammer scammers cheats cheated cheater steals stole thief thieves lies lied liar robs robbed rips ripped fakes counterfeits counterfeiter counterfeiters fraud frauds crook crooks overcharges vende roba");
const IS = list("is are was were isnt arent wasnt has have had does did es son");
const AGAINST = list("avoid skip beware against vs versus unlike than trust believe boycott ignore other real not at to visit");
/** In front of a figure without a letter. "30 vendors, 12 tables" names nobody. */
const NUMBERED = list("booth booths table stand tbl");
const BOOTH = list("booth booths table tables stand stands tbl vendor vendors dealer dealers seller sellers");
/** In front of a number, these make it the number of a card. */
const CARD = list("card cards number numbers no nr num topps chrome bowman panini prizm fleer donruss score leaf set promo psa bgs cgc sgc my our this a an rookie insert parallel holo variant");
const NEAR = /(?:next to|across from|opposite|besides?|between|behind|near|left of|right of|past|by|near by|close to)(?: the)?(?: booths?| tables?| stands?)?(?: [a-z]{1,2} ?\d{1,3}[a-z]?(?: and| or)?)* ?$/;

interface Named { key: string; /** Among the words. */ from: number; to: number; sign: boolean; /** "a 12", which is also said of a dozen. */ loose: boolean }
/** "A12", "a-12", "A 12", "Al2": letters and figures that could be a booth. Only figures count with "booth" in front. */
function numbersIn(words: readonly string[], text: string): Named[] {
  const out: Named[] = [], raw = plain(text);
  const figures = (s: string) => s.replace(/o/g, "0").replace(/[il|]/g, "1");
  for (let i = 0; i < words.length; i++) {
    const w = words[i], glued = /^(booth|table|tbl|stand)(\w{1,5})$/.exec(w);
    const whole = /^([a-z]{1,2}?)([\doil]{1,3})([a-z]?)$/.exec(glued?.[2] ?? w);
    const sign = new RegExp(`#\\s*${w.replace(/[^\w]/g, "")}\\b`).test(raw);
    if (whole && /\d/.test(whole[0])) { out.push({ key: `${whole[1]}${Number(figures(whole[2]))}${whole[3]}`, from: i, to: i + 1, sign, loose: false }); continue; }
    const next = words[i + 1];
    if (/^[a-z]$/.test(w) && next && /^\d{1,3}$/.test(next)) out.push({ key: `${w}${Number(next)}`, from: i, to: i + 2, sign, loose: w === "a" && new RegExp(`\\ba\\s+${next}\\b`).test(text) });
    const m = /^(?:0*)(\d{1,4})([a-z]?)$/.exec(glued?.[2] ?? w);
    if (m && (glued || NUMBERED.has(words[i - 1] ?? ""))) {
      // "1-14" is aisle 1, booth 14.
      const pair = !glued && next && /^\d+$/.test(next) && new RegExp(`${w}\\s*-\\s*${next}`).test(raw) ? next : "";
      out.push({ key: `${Number(m[1])}${m[2]}${pair}`, from: i, to: i + (pair ? 2 : 1), sign: false, loose: false });
    }
  }
  return out;
}
/** Every booth a vendor's own field names, as numbersIn writes them. */
function keysOf(booth: string, labels: readonly string[]): string[] {
  const on = labels.length ? matchBooths(booth, boothIndex(labels)) : [];
  return [...on, ...booth.split(/[,;&+/]|\band\b/i)].flatMap((t) => { const w = wordsOf(t).filter((x) => !BOOTH.has(x)).join(""); return /\d/.test(w) ? [w.replace(/^([a-z]*)0*(?=\d)/, "$1")] : []; });
}

/**
 * Who else this line speaks of, or null. `strict`: for the line of a table, where the name of another vendor is enough. Otherwise (a profile,
 * the name of an account) only what is plainly said about them.
 * `known`: is this the name of a set, a player or a game, and so on many tables?
 */
export function speaksOf(text: string, hall: Hall, strict: boolean, known: (name: string) => boolean): About | null {
  const words = wordsOf(text);
  if (!words.length) return null;
  const mine = new Set(keysOf(hall.booth, hall.labels)), theirs = new Map(hall.others.flatMap((o) => keysOf(o.booth, hall.labels).map((k) => [k, o.booth] as const))), free = new Set(hall.labels.flatMap((l) => keysOf(l, [])));
  for (const n of numbersIn(words, text)) {
    if (mine.has(n.key) || (!theirs.has(n.key) && !free.has(n.key))) continue;
    const before = words[n.from - 1] ?? "", after = words[n.to] ?? "", earlier = words[n.from - 2] ?? "", about: About = { kind: "booth", what: (theirs.get(n.key) ?? n.key).trim().toUpperCase() };
    if (DOES.has(after)) return about;
    if (n.sign && !BOOTH.has(before) || CARD.has(before)) continue;
    if (IS.has(after)) return about;
    if (!theirs.has(n.key) || NEAR.test(words.slice(0, n.from).join(" "))) continue;
    if (BOOTH.has(before)) return about;
    // "Up to B9" and "B1 to B9" are the numbers of cards.
    if (n.loose || /^(?:to|through|thru)$/.test(after) || before === "to" && /^up$|\d/.test(earlier)) continue;
    if (tamperedAt(words.slice(0, n.from).join(" ")) || AGAINST.has(before) || /^(?:beware|instead) of$|^(?:buy|bought|away) from$/.test(`${earlier} ${before}`)) return about;
  }
  // Their own name is theirs, also where another vendor's stands inside it.
  const left = words.map(look);
  for (const [a, b] of spans(left, wordsOf(hall.name))) for (let i = a; i < b; i++) left[i] = "\u0000";
  const own = wordsOf(hall.name).map(look);
  for (const o of hall.others) {
    const name = wordsOf(o.name).filter((w, i) => i > 0 || w !== "the");
    if (name.join("").length < 6) continue;
    const rest = name.filter((w) => !TRADE.has(w)), of = known(name.join(" ")) || known(rest.join(" ")) || !rest.length || name.length === 1 || spans(own, name).length > 0;
    // "Detroit Cards", "Dave's Cards": words that others need too.
    const common = of || rest.length === 1 && TRADE.has(name[name.length - 1]);
    for (const [a, b] of spans(left, name)) {
      const before = words[a - 1] ?? "", after = words[b] ?? "", earlier = words[a - 2] ?? "";
      if (strict && !common || DOES.has(after) || BOOTH.has(before) || !of && ONE.has(after) || !common && (IS.has(after) || /^(?:real|other|only|true|original|official|fake|not|avoid|against|beware|unlike|than|boycott)$/.test(before) || before === "of" && earlier === "beware")) return { kind: "name", what: o.name };
    }
  }
  return null;
}
