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
import { setRows, type SetRow } from "@/lib/sets/said";
import { gradeIn } from "@/lib/search/line";
import type { WantForm } from "@/lib/types";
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
/** "SB: 1 Duress", and "4xOP01-016" without a space. */
const plainLine = (l: string) => l.replace(/^SB:\s*/, "").replace(/^(\d{1,2})[x×](?=[a-z]{2,4}\d)/i, "$1x ");
const RAW = /[\s,(]+(?:raw(?: only)?|only raw|no slabs?|ungraded)\)?$/i, SLABS = /[\s,(]+(?:slabs only|only slabs|slabbed|graded(?: only)?|only graded)\)?$/i;
/** On a wrestling card it is the show: "Monday Night Raw", "Smackdown vs. Raw". */
const RAW_SHOW = /\b(?:wwe|wwf|wrestling|wrestlemania|smackdown|monday|night|is|vs\.?|the|&|and)\b[^,]*\sraw$/i;
/** What the end of a line says about slabs, and the line without it. */
function formAt(line: string): { query: string; form?: WantForm } {
  const re = RAW.test(line) && !RAW_SHOW.test(line) ? RAW : SLABS.test(line) ? SLABS : null, rest = re ? line.replace(re, "").trim() : "";
  if (rest) return { query: rest, form: re === RAW ? "raw" : "graded" };
  return { query: line, ...(gradeIn(line) !== null && { form: "any" as const }) };
}

/** The text as lines, and every line as a want or as what it was. */
export function readWants(text: string): { wants: PastedWant[]; skipped: string[]; /** Lines with something on them, without headings that are names. */ lines: number } {
  const read = setRows(text.slice(0, 200_000).replace(/^\uFEFF/, "").replace(/\u00a0/g, " ").split(/\r\n?|\n/).map((l) => l.replace(/^"(.*)"$/, "$1").replace(/^ +| +$/g, "")).filter((l) => l.trim()).flatMap((l, i, list) => (DECK.test(l) || (/^about$/i.test(list[i - 1] ?? "") && /^name /i.test(l)) ? [] : [plainLine(l)])));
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
  return { wants, skipped, lines: lines.length + skipped.filter((s) => TITLES.test(s)).length };
}
