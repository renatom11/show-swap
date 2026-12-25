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

/** Where these words stand together in a line, also written in one or letter by letter, or with an s behind them. */
function spans(line: readonly string[], name: readonly string[]): [number, number][] {
  const want = once(name.map(look).join("")), out: [number, number][] = [];
  if (!want) return out;
  for (let i = 0; i < line.length; i++) {
    for (let j = i, got = ""; j < line.length && got.length <= want.length; j++) {
      got = once(got + line[j]);
      if (got === want || got === `${want}s`) { out.push([i, j + 1]); break; }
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
/** Does `name` equal or contain the name of the other show? */
export function sameShowName(name: string, other: string): boolean {
  const mine = showWords(name), theirs = showWords(other);
  if (!mine.length || !theirs.length) return false;
  const end = (words: readonly string[]) => words.map((w) => look(w).replace(/(?<=..)s$/, "")).join("");
  if (end(mine) === end(theirs)) return true;
  // "Card Show" is in the name of nearly every show there is.
  if (theirs.every((w) => EVERY.has(w)) || theirs.join("").length < 6) return false;
  const single = (w: string) => look(w).replace(/(?<=..)s$/, "");
  return spans(mine.map(single), theirs.map((w) => w.replace(/(?<=..)s$/, ""))).length > 0;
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
const ENDED = "cancelled canceled cancelling canceling cancels cancel cancellation|called off|postponed|rescheduled|relocated|delayed|moved|moving|moves|closed|shut down|ended|not happening|not taking place|new date|new dates|do not come|dont come|dont go|sold out|scam|scams|scammer|scammers|fake|fakes|fraud|frauds|thieves|crooks".split("|").flatMap((p) => (p.startsWith("cancelled") ? p.split(" ").map((w) => [w]) : [p.split(" ")]));
/** The other show's name with "cancelled", "moved" or the like around it. Whoever reads it thinks that the other show is meant. */
export function saysOver(name: string, other: string): boolean {
  if (!sameShowName(name, other)) return false;
  const bare = (w: string) => look(w).replace(/(?<=..)s$/, ""), words = wordsOf(name), left = words.map(look);
  for (const [from, to] of spans(words.map(bare), showWords(other).map((w) => w.replace(/(?<=..)s$/, "")))) left.fill("\u0000", from, to);
  return ENDED.some((p) => spans(left, p).length > 0);
}
/** The first letters of the other show's name and its town, with "cancelled" or the like: "MCCS Novi is cancelled". The letters alone are half of all shows'. */
export function saysOverShort(name: string, other: { name: string; city: string }): boolean {
  const words = wordsOf(name).map(look), short = look(wordsOf(other.name).filter((w) => !SMALL.has(w)).map((w) => w[0]).join("")), town = wordsOf(other.city).map(look);
  return short.length >= 3 && town.length > 0 && words.includes(short) && spans(words, town).length > 0 && ENDED.some((p) => spans(words, p).length > 0);
}
/** Two shows with one name, whichever has more words around it. */
export const oneShowName = (a: string, b: string): boolean => sameShowName(a, b) || sameShowName(b, a);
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

const IS_OR = list("is are was were r"), FILL = list("a an the all just only total big bunch of pack such known complete real nothing but"), SELLS = list("sell sells selling sold"), FAKES = looks("fake fakes counterfeit counterfeits");
const OTHERS = list("vendor vendors dealer dealers seller sellers table tables booth booths stand stands shop shops trader traders others people"), HERE = list("here there else this show hall room of the");
const CROWD = looks("scammers crooks thieves liars frauds fraudsters cheaters idiots robbers counterfeiters fakers");
/** What is said right behind words that end before `i`: "is a scammer", "sells only fakes". */
function blamedAt(words: readonly string[], line: readonly string[], i: number): boolean {
  const from = i, isSaid = IS_OR.has(words[i]), sold = SELLS.has(words[i]);
  if (!isSaid && !sold) return false;
  for (i = from + 1; FILL.has(words[i]); i++);
  return sold ? FAKES.has(line[i]) && !HARMLESS.has(line[i + 1]) : blames(line, i);
}
/** "Row A are all crooks", "all vendors in Novi are scammers", "everybody else here sells fakes": whom that is about, or "". "All vendors check for fakes" accuses nobody. */
export function blamesAll(text: string): string {
  const words = wordsOf(text), line = words.map(look);
  for (let i = 0; i < words.length; i++) {
    let to = 0;
    if (/^(?:row|aisle)$/.test(words[i]) && /^(?:[a-z]{1,2}|\d{1,2})$/.test(words[i + 1] ?? "") && !IS_OR.has(words[i + 1])) to = i + 2;
    else if (/^every(?:body|one)$/.test(words[i])) to = words[i + 1] === "else" ? i + 2 : i + 1;
    else if (/^(?:all|every|each|most|other)$/.test(words[i])) {
      let j = i + 1;
      while (/^(?:of|the|other)$/.test(words[j] ?? "")) j++;
      if (OTHERS.has(words[j])) to = j + 1;
    }
    if (!to || /^(?:not|if|whether)$/.test(words[i - 1] ?? "")) continue;
    const whom = words.slice(i, to).join(" ");
    while (HERE.has(words[to])) to++;
    // "in Novi", "at this show".
    if (/^(?:in|at)$/.test(words[to] ?? "")) for (let n = 0; n < 5 && to < words.length && !IS_OR.has(words[to]) && !SELLS.has(words[to]) && !CROWD.has(line[to]); n++) to++;
    if (blamedAt(words, line, to) || CROWD.has(line[to])) return whom.replace(/^./, (c) => c.toUpperCase()).replace(/(?<=^(?:Row|Aisle) ).+/, (c) => c.toUpperCase());
  }
  return "";
}
/** Is a word in it that could accuse somebody, or say that something is over? Asked first, because nearly every text has none. */
export function mayBlame(text: string): boolean {
  const line = wordsOf(text).map(look);
  return line.some((w) => BLAMED.has(w)) || ENDED.some((p) => spans(line, p).length > 0);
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
    if (!rest.some(role) && !hasRole(rest.join(" "))) return false;
    // "Motor City Security" is a shop, also when a show is called "Motor City".
    if (!theirs.some((w) => EVENT.has(w)) && !rest.some((w) => /^(?:organi[sz]er|staf|ofici)/.test(look(w)))) return false;
    return !theirs.every((w) => EVERY.has(w)) && theirs.some((w) => EVENT.has(w)) || rest.every((w) => role(w) || CLAIMS.has(w) || SERVICE.has(w));
  });
}
/** Asked before anything is read: could this name be one that is not shown, or that carries a line? */
export const isSuspect = (name: string): boolean => { const line = wordsOf(name).map(look); return line.some((w) => BLAMED.has(w) || ROLES.has(w) || POSTS.has(w)) || line.join("").includes("showswap") || spans(line, DESK).length > 0; };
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
    if (AGAINST.has(before) || /^(?:beware|instead) of$|^(?:buy|bought|away) from$/.test(`${earlier} ${before}`)) return about;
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
