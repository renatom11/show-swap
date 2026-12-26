// A want list as it stands in somebody's notes, for one person or for twenty customers. Which line is a card, how many and in what shape is
// read by the reader of the import (src/lib/importers/plain-list.ts). What is added here is for whom: at the end of a line ("- Dana", after a
// comma or a tab) or over several lines ("Dana:"). A guess that is not sure is none: the words stay with the card and the name stays empty.
// Runs in the browser and is loaded when somebody has a list, so the server has no use for it (./none.ts).
import Papa from "papaparse";
import { isNumbered, ownWords, plainList } from "@/lib/importers/plain-list";
import { thingOfLine } from "@/lib/sell/kinds";
import { conditionCode } from "@/lib/shape";
import { MAKERS } from "@/lib/tables/line";
import { codeIn, withoutOne } from "@/lib/search/deck";
import { saidSet, setRows, type SetRow } from "@/lib/sets/said";
import { gradeIn } from "@/lib/search/line";
import type { WantForm } from "@/lib/types";
import { basicOf, counted, landOf, deckOf, speaks, type Basic, type DeckGame } from "./deck";
import { MOST_COPIES, besideOf, fuller } from "./same";
import type { PastedWant } from "./words";

const NAME = /^(?=.{2,40}$)\p{L}[\p{L}.'’&-]*(?: (?:&|and|\p{L}[\p{L}.'’&-]*)){0,3}$/u;
/** Words at the end of a line that say something about the card, or nothing at all. The sets, players and Pokemon are asked elsewhere. */
const CARD_WORDS = new Set((
  "a an any all some the or of for with want wants wanted need needs needed looking list wishlist wish card cards single singles slab slabs graded raw ungraded grade mint near played light lightly heavy heavily moderate moderately damaged " +
  "holo holos nonholo reverse foil full art alt alternate secret rare ultra illustration special gold silver rainbow promo promos stamped staff first edition ed unlimited shadowless base set japanese english korean chinese jp eng japan " +
  "rookie rookies rc auto autograph autographed signed patch numbered refractor parallel insert variant error misprint vintage modern trainer energy sealed box pack booster etb " +
  "pokemon magic mtg yugioh lorcana onepiece sports sport baseball basketball football hockey soccer nba nfl mlb nhl psa bgs cgc sgc tag " +
  "ex gx v vmax vstar tera prismatic evolutions expedition skyridge aquapolis crystal star delta species legends paldea scarlet violet sword shield sun moon customer name customers quantity qty price notes misc other others done maybe asap please yes no ok"
).split(" "));
const words = (s: string) => s.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
/** Can only be a name as far as we know: of nothing that is printed on a card. */
function canBeName(tail: string): boolean {
  if (!NAME.test(tail) || conditionCode(tail) || MAKERS.test(tail) || words(tail).some((w) => CARD_WORDS.has(w))) return false;
  const { setName, kinds } = thingOfLine("", tail);
  return !setName && !kinds.length;
}

/** "Card - Dana", "Card, Dana", "Card<tab>Dana", "Card (Dana)", "Card for Dana": what comes before the last of these, and after it. */
const TAIL = /^(.*\S)(?:\s*([\t|;,])\s*|\s+([-–—]+)\s*|\s+(for)\s+|\s*(\())([^\t|;,()]*?)\)?\s*$/i;
interface Tail { rest: string; name: string; /** A comma stands between many things, and so does "for". */ weak: boolean }
function tailOf(line: string): Tail | null {
  // Longer than any card is.
  const m = line.length > 300 ? null : TAIL.exec(line);
  if (!m || !/\p{L}/u.test(m[1])) return null;
  const name = m[6].trim();
  // "(LTR)" is a set.
  if (m[5] && name === name.toUpperCase() && codeIn(line)) return null;
  return canBeName(name) ? { rest: m[1].trim(), name, weak: m[2] === "," || Boolean(m[4]) || Boolean(m[5]) } : null;
}
const HEADING = /^(?:for\s+)?(.{2,40}?)\s*:$/i;
const TITLES = /^\s*(?:card|cards|item|want)s?\b[\s,;|\t].*\b(?:customer|name|who|whom|for)\s*$/i;

/** What stands between the cards of a deck. */
const DECK = /^(?:(?:deck|main ?deck|main ?board|sideboard|commander|companion|maybeboard|about)(?:\s*[:(]?\s*\d+\)?)?:?|(?:pok[eé]mon|trainers?|energy|total cards)\s*[:(]\s*\d+\)?)$/i;
/** The kinds of cards a deck is sorted by: a line of its own with these words is a heading, "Creatures (12)" and "Lands", and "Creature Feature" is none. */
const PARTS = "creatures?|instants?|sorcer(?:y|ies)|planeswalkers?|enchantments?|artifacts?|lands?|spells?|monsters?|traps?|battles?|characters?|events?|stages?|leaders?|units?|runes?|battlefields?|tokens?|(?:main|side|extra)(?: ?(?:deck|board))?|don(?:!!)?(?: ?deck)?";
const PART = new RegExp(`^(?:(?:${PARTS})\\s*(?:[:(-]\\s*\\d+\\s*(?:cards?)?\\)?|:|[1-9]\\d*(?: cards)?)|leader|creatures|instants|sorceries|planeswalkers|enchantments|artifacts|lands|spells|monsters|traps|characters|events|stages|(?:side|extra|don!!) ?deck|don!!|other spells|(?:main|side|extra) ?deck\\s*:?\\s*\\d+)$`, "i");
/** "== Sideboard ==" */
const bare = (l: string) => l.replace(/^[\s=\-*_~]+|[\s=\-*_~]+$/g, "");
/** "// red zoro", "#deck red", "!side". "#122 Namath" and "#RC12" are numbers of cards, and "#Lugia 9/111" is a card. */
const NOTE = /^(?:\/\/|#+\s*(?!(?:[a-z]{0,4}-?\d))(?!.*\d\s*\/\s*[a-z]{0,4}\d)\p{L}|!(?:side|extra|main)$)/iu;
/** "Leader: 1 OP01-001 Roronoa Zoro", "Commander: Atraxa": what stands in front is no part of the name. */
const IN_FRONT = /^(?:leader|commander|companion|main ?deck|side ?board|side ?deck|sb)\s*:\s*(?=\S)/i;
/** `deck`: something says that this is one. "71 Topps" is a year all the same. */
const plainLine = (l: string, deck: boolean) => {
  const s = l.replace(IN_FRONT, "").replace(/^(\d{1,2})[x×](?=[a-z]{2,4}\d)/i, "$1x "), m = /^([1-9]\d)\s+(?=\p{L})(.+)$/u.exec(s);
  return m && (basicOf(m[2]) !== null || (deck && !saidSet(s).sports)) ? `${m[1]}x ${m[2]}` : s;
};
const RAW = /[\s,(]+(?:raw(?: only)?|only raw|no slabs?|ungraded)\)?$/i, SLABS = /[\s,(]+(?:slabs only|only slabs|slabbed|graded(?: only)?|only graded)\)?$/i;
/** On a wrestling card it is the show: "Monday Night Raw", "Smackdown vs. Raw". */
const RAW_SHOW = /\b(?:wwe|wwf|wrestling|wrestlemania|smackdown|monday|night|is|vs\.?|the|&|and)\b[^,]*\sraw$/i;
/** What the end of a line says about slabs, and the line without it. */
function formAt(line: string): { query: string; form?: WantForm } {
  const re = RAW.test(line) && !RAW_SHOW.test(line) ? RAW : SLABS.test(line) ? SLABS : null, rest = re ? line.replace(re, "").trim() : "";
  if (rest) return { query: rest, form: re === RAW ? "raw" : "graded" };
  return { query: line, ...(gradeIn(line) !== null && { form: "any" as const }) };
}

/** Lines that are the same card for the same person are one want for all of them. A number that stands twice under a set is one card. */
function joined(wants: readonly PastedWant[]): PastedWant[] {
  const out: PastedWant[] = [], as = (w: PastedWant) => ({ query: w.query, note: w.whom, form: w.form ?? "", copies: w.copies, w }), by = new Map<string, ReturnType<typeof as>[]>();
  for (const w of wants) {
    const list = by.get(w.whom.toLowerCase()) ?? [], met = besideOf(as(w), list), had = met?.is === "same" ? met.want.w : null;
    if (!had) { out.push({ ...w }); list.push(as(out.at(-1)!)); by.set(w.whom.toLowerCase(), list); continue; }
    const parts = [...(had.parts ?? [had.copies]), w.copies];
    Object.assign(had, { query: fuller(had.query, w.query), shape: had.shape || w.shape, raw: `${had.raw}\n${w.raw}` }, had.ofSet && w.ofSet ? { copies: Math.max(had.copies, w.copies), parts } : { copies: Math.min(MOST_COPIES, had.copies + w.copies), parts });
    met!.want.query = had.query;
  }
  return out;
}

const GAME_OF: Record<Basic, DeckGame> = { land: "magic", energy: "pokemon", don: "one piece" };
const otherGame = (line: string, game: DeckGame): boolean => { if (speaks(line)) return game !== "pokemon"; const [k] = thingOfLine("", line).kinds; return k !== undefined && k.split(":")[0] !== game; };

/** The text as lines, and every line as a want or as what it was. */
export function readWants(text: string): { wants: PastedWant[]; skipped: string[]; /** Headings of a deck and notes: no cards, and nothing that could not be read. */ left: string[]; /** The basic lands and energies of a deck, which are not looked for unless they say so. */ basics: PastedWant[]; basic: Basic | null; /** The game that this deck is of. */ game: DeckGame | ""; /** Lines with something on them, without headings that are names. */ lines: number } {
  const left: string[] = [], whole = text.slice(0, 200_000).replace(/^\uFEFF/, "").replace(/\u00a0/g, " ").split(/\r\n?|\n/).map((l) => l.replace(/^"(.*)"$/, "$1").replace(/^ +| +$/g, "")).filter((l) => l.trim());
  const gone = whole.map((l, i) => NOTE.test(l.trim()) || DECK.test(bare(l)) || PART.test(bare(l)) || (/^about$/i.test(whole[i - 1] ?? "") && /^name /i.test(l))), deck = gone.some((g, i) => g && !NOTE.test(whole[i].trim()));
  const read = setRows(whole.flatMap((l, i) => { if (gone[i]) left.push(l); return gone[i] ? [] : [plainLine(l, deck)]; }));
  // A set with its numbers below it is one card for each number.
  const row = (r: SetRow) => `${r.set} #${r.number}`, all = read.map((l) => (typeof l === "string" ? l : row(l)));
  const numbered = isNumbered(all), tails = all.map((l, i) => (HEADING.test(l) || typeof read[i] !== "string" ? null : tailOf(l)));
  const seen = new Map<string, number>();
  const key = (s: string) => s.toLowerCase();
  for (const t of tails) if (t) seen.set(key(t.name), (seen.get(key(t.name)) ?? 0) + 1);
  const headed = all.map((l) => { const m = HEADING.exec(l); return m && canBeName(m[1]) ? m[1] : ""; });
  for (const h of headed) if (h) seen.set(key(h), 2);
  // Where most lines end in a name, one that comes once is a customer with one card.
  const usual = tails.filter(Boolean).length > all.length / 2;
  let over = "";
  const lines: { text: string; whom: string; raw: string; set?: SetRow }[] = [], skipped: string[] = [];
  all.forEach((raw, i) => {
    const set = read[i];
    if (typeof set !== "string") { lines.push({ text: raw, whom: over, raw, set }); return; }
    if (headed[i]) { over = headed[i]; return; }
    // Another heading ("Sports:") ends what was under a name.
    if (HEADING.test(raw)) over = "";
    if (i === 0 && raw.length < 300 && TITLES.test(raw)) { skipped.push(raw); return; }
    const t = tails[i], sure = t && (seen.get(key(t.name))! > 1 || (usual && !t.weak));
    lines.push({ text: (sure ? t.rest : raw).replace(/\s*[\t|;]\s*/g, ", "), whom: sure ? t.name : over, raw });
  });
  const list = plainList(lines.map((l) => l.text).join("\n"), true);
  const [, ...rows] = list ? Papa.parse<string[]>(list.text, { delimiter: "," }).data : [];
  const wants: PastedWant[] = [];
  lines.forEach((l, i) => {
    if (l.set) { wants.push({ query: l.raw, whom: l.whom, copies: 1, shape: l.set.about, raw: l.raw, ofSet: true }); return; }
    const row = rows[i], { query, form } = formAt(withoutOne(ownWords(l.text, numbered)));
    if (!row?.[0] || !query) { skipped.push(l.raw); return; }
    wants.push({ query, whom: l.whom, copies: Math.min(99, Math.max(1, Number(row[9]) || 1)), shape: row[7] || row[6], raw: l.raw, ...(form && { form }) });
  });
  const kind = deckOf(lines.filter((l) => !l.set).map((l) => l.raw), left.filter((l) => !NOTE.test(l.trim()))), is = (w: PastedWant) => (kind.deck && !w.ofSet && counted(w.raw) !== null ? basicOf(counted(w.raw)!) : null);
  // A deck of nothing but lands is what they want.
  // Without a heading, a list with cards of another game is no deck: "4 Mew, 4 Forest".
  const first = wants.map(is).find((k) => k), mixed = first && kind.game !== GAME_OF[first] && !left.some((l) => !NOTE.test(l.trim())) && wants.some((w) => !is(w) && otherGame(w.query, GAME_OF[first]));
  // A basic land is left out of every list with something else on it, whatever that is: nobody walks to a table for one.
  const land = (w: PastedWant) => !w.ofSet && landOf(w.query) !== null, off = (w: PastedWant) => land(w) || (!mixed && is(w) !== null);
  const basics = wants.some((w) => !land(w) && !is(w)) ? wants.filter(off) : [], out = basics.length ? wants.filter((w) => !off(w)) : wants;
  // A line that speaks of another game stays open to any.
  if (kind.game) for (const w of wants) if (!w.ofSet && !otherGame(w.query, kind.game)) w.game = kind.game;
  for (const w of basics) w.game = land(w) ? "magic" : GAME_OF[is(w)!];
  return { wants: joined(out), basics: joined(basics), basic: !basics.length ? null : basics.some(land) ? "land" : is(basics[0]), game: out.some((w) => w.game) ? kind.game : "", skipped, left, lines: -basics.length + lines.length + skipped.filter((s) => TITLES.test(s)).length };
}
