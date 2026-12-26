// A pasted list of the vendor's own cards, on the page where it is looked over before it is saved. What a line can mean twice is asked here, what
// is no card is told apart, and what they put right is written into the same CSV. In the browser, like ./plain-list.ts; want lists do not use it.
import { MAX_DIG_NAME, saysPrice, withoutPrice } from "@/lib/dig/boxes";
import { BOX_KINDS } from "@/lib/dig/names";
import { MAKERS, howMany } from "@/lib/tables/line";
import { SEALED } from "@/lib/tables/packs";
import { isGame, readSaid, type SaidYear } from "@/lib/tables/year";
import { asCsv, cardOf, type ListLine, type PlainList } from "./plain-list";

const NAME = 0, KIND = 1, SET = 2, NUMBER = 3, YEAR = 4, VARIANT = 5, SHAPE = 6, GRADE = 7, QTY = 9, NOTE = 10;
/** pack: packs, team bags and lots. They are listed, and nobody calls them cards. */
export interface OwnLine extends ListLine { /** Without how many: the same next week. */ words: string; kind: "card" | "box" | "pack"; /** A number that may be the year. */ ask?: SaidYear; /** A grade, and nobody said whose. */ grade?: string }
export interface OwnList { lines: OwnLine[]; length: number; /** Who made most of the cards that say it. */ maker: string }
export interface LineEdit { name: string; year: string; set: string; condition: string; category?: string }
/** What they said, by the words of the line, so that it still holds when they go back and change another one. */
export interface Fixes {
  /** Is it the year? */ years: Record<string, boolean>;
  /** false: it is a card after all. */ boxes: Record<string, boolean>;
  /** What is in the box. */ says: Record<string, string>;
  /** Which of the boxes on their page it is, and what that is called from now on. null: none of them, so both stay. */ same: Record<string, SameBox | null>;
  /** These are from that maker. */ brand: { name: string; lines: string[] } | null;
  edits: Record<string, LineEdit>;
  /** Baseball, by line. */ sports: Record<string, string>;
  /** Whose grade it is. "": the line does not say, and neither do they. */ graders: Record<string, string>;
  /** By the number of the line. It was gone, and is here again. */ again: Record<string, boolean>;
  /** The list is right about how many, and not what is here. */ counts: Record<string, boolean>;
}
export interface FixedLine { at: number; said: string; name: string; year: string; set: string; condition: string; pack: boolean; /** No year and no set: only its name finds it. */ hard: boolean }

const BOX = new RegExp(`\\b(?:${BOX_KINDS})\\s+(?:(?:white|card)\\s+)?(?:box(?:es)?|bins?|binders?)\\b(?!\\s+topper)|\\b(?:box(?:es)?|bins?|binders?)\\s*(?:$|:|(?:of|full of|with)\\b)`, "i");
const EACH = /[\s,]*(?:\b(?:for|at)\s+)?\b(?:(?:an?|one|two|five|\d+)\s+)?(?:dollars?|bucks?|quarters?|dimes?|nickels?|cents?)\s+(?:each|apiece|a (?:card|piece)|per card)\b/gi;

const FEW = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"], N = `(1\\d|20|[1-9]|${FEW.join("|")})`;
/** "4 of them", "x 4", "3 cards", "four of these: …": how many, where only a person would write it. "3 in one" and "3 players on it" are one card. */
const COPIES = [new RegExp(`[\\s,;(–-]+(?:x\\s+)?${N}(?:\\s+(?:of\\s+(?:them|these|those)|cards|copies))\\)?[.\\s]*$`, "i"), new RegExp(`[\\s,]+\\(?[x×]\\s+${N}\\)?\\s*$`), new RegExp(`^${N}\\s+(?:of\\s+(?:them|these|those)|copies(?:\\s+of)?)[\\s:,-]+(?=\\p{L})`, "iu")];
/** "about 20 Topps 1988": nobody counted them, so they are no 20 copies of one card. */
const LOT = /^(?:(?:about|around|approx(?:imately|\.)?|roughly|maybe|~)\s*(?:\d{1,4}|a (?:dozen|hundred))\b|\d{1,4}\s*(?:or so|\+)(?=\s))/i;
const HOLDER = "(?:(?:hard|plastic|clear|acrylic|sealed|thick|screw[- ]?down)\\s+){0,2}(?:case|holder|slab|sleeve|top[- ]?loader)", COMPANY = /\b(?:psa|bgs|beckett|bvg|cgc|sgc|tag|csg)\b/i;
/** "in hard case, 7", "slab 7", "graded 8.5": the number on the label, without who put it there. */
const LABELED = new RegExp(`[\\s,;(–-]*\\b(?:in\\s+(?:an?\\s+)?)?(?:(?:hard|plastic|clear|acrylic|sealed|thick|screw[- ]?down)\\s+(?:plastic\\s+)?(?:case|holder|slab)|slab(?:bed)?|graded?)\\b[\\s,:;–-]*(?:(?:it\\s+)?says\\s+|with\\s+an?\\s+|grade[d:]?\\s+|an?\\s+)*(10|[1-9](?:\\.5)?)\\)?(?=\\s*(?:,|$))`, "i");
const HELD = new RegExp(`[\\s,;(–-]*\\bin\\s+(?:an?\\s+)?${HOLDER}\\)?(?=\\s*(?:,|$))`, "i");

const DOUBT = /(?<=^|[\s,(])((?:(?:18|19|20)\d\d|['’]?(?:0|[4-9])\d)(?:-\d\d)?)\s?(?:\(\?+\)|\?+)(?=[\s,)]|$)/, NOT_SURE = "not sure of the year";
/** What only a list of their own says: read out of the line, and the rest is read as ever. */
function heard(line: ListLine): { row: string[]; words: string; lot: boolean; grade?: string } {
  let s = line.bare, n = 0, grade: string | undefined, note = "";
  const lot = LOT.test(s) && !COMPANY.test(s);
  if (lot) {
    const [first, ...more] = s.split(/\s*[,;]\s*/), row = cardOf(first)?.row;
    if (!row) return { row: line.row, words: s, lot: false };
    const name = row[NAME][0].toLowerCase() + row[NAME].slice(1);
    row[NAME] = `Lot of ${name}${/(?:[\d+]|dozen|hundred|or so)$/i.test(name) ? " cards" : ""}`;
    row[QTY] = "1"; row[NOTE] = more.join(", ");
    return { row, words: s, lot };
  }
  const count = SEALED.test(s) || BOX.test(s) || /\b(?:sets?|lot|pack|bag)\b/i.test(s) ? undefined : COPIES.map((re) => re.exec(s)).find((m) => m && /\p{L}{2}/u.test(s.replace(m[0], "")));
  if (count) { n = Number(count[1]) || FEW.indexOf(count[1].toLowerCase()) + 1; s = s.replace(count[0], "").trim(); }
  const words = howMany(s, true)[1], doubt = DOUBT.exec(s);
  // "1973?" is the year, as far as they know.
  if (doubt) s = s.slice(0, doubt.index) + doubt[1] + s.slice(doubt.index + doubt[0].length);
  const label = COMPANY.test(s) ? null : LABELED.exec(s), held = label ?? HELD.exec(s);
  if (held && /\p{L}{2}/u.test(s.slice(0, held.index))) {
    grade = label?.[1];
    note = held[0].replace(/^[\s,;(–-]+|\)$/g, "");
    s = s.slice(0, held.index) + s.slice(held.index + held[0].length);
  }
  const row = s === line.bare ? [...line.row] : cardOf(s)?.row ?? [...line.row];
  if (n > 1 && row[QTY] === "1") row[QTY] = String(n);
  // "George Brett 1975 Topps, corner bent": what stands behind the comma is not who made it.
  const maker = cardOf(s.split(/\s*[,;|\t]\s*/)[0])?.row[SET] ?? "";
  if (row[SET] && row[SET] !== maker && MAKERS.test(maker) && !MAKERS.test(row[SET])) { row[VARIANT] = [row[VARIANT], row[SET]].filter(Boolean).join(" "); row[SET] = maker; }
  row[NOTE] = [doubt && NOT_SURE, !label && note].filter(Boolean).join(", ");
  return { row, words, lot: false, ...(grade && !row[GRADE] && { grade }) };
}

export function ownList(list: PlainList): OwnList {
  const makers = new Map<string, number>();
  for (const { row } of list.lines) { const m = MAKERS.exec(row[SET])?.[0].trim(); if (m) makers.set(m, (makers.get(m) ?? 0) + 1); }
  // A list with more old cards than game cards on it is about sports, and then "Yaz 67" is no Pokemon number.
  const has = (is: (row: string[]) => boolean) => list.lines.filter((l) => is(l.row)).length;
  const games = has((r) => isGame(r[KIND])), sports = has((r) => MAKERS.test(r[SET]) || (Number(r[YEAR]) > 1900 && Number(r[YEAR]) < 1996));
  const lines = list.lines.map((line): OwnLine => {
    const { row, words, lot, grade } = heard(line), l = { ...line, row, words, ...(grade && { grade }) };
    const slab = l.row[GRADE] !== "" || l.row[NUMBER] !== "", sealed = lot || SEALED.test(l.bare);
    if (!slab && !sealed && BOX.test(l.bare)) return { ...l, kind: "box" };
    // "Rose, 73, VG".
    if (!row[YEAR] && /^['’]?\d\d(?:-\d\d)?$/.test(row[SET])) [row[NAME], row[SET]] = [`${row[NAME]} ${row[SET]}`, ""];
    const pack = !slab && sealed;
    const said = readSaid({ name: row[NAME], category: row[KIND], set_name: row[SET], year: Number(row[YEAR]) || null, condition: row[SHAPE], grade: row[GRADE] }, sports > games || (!games && /rookie/i.test(row[VARIANT])));
    let ask = said?.ask;
    if (said) {
      // "Mantle Topps 75" can be the number on its back.
      const word = /(\S+)\s+(\d\d)$/.exec(l.bare);
      if (said.year && !row[YEAR] && word && MAKERS.test(word[1]) && said.year % 100 === Number(word[2])) ask = { year: said.year, name: said.name, ask: true };
      else [row[NAME], row[YEAR]] = [said.name, String(said.year ?? "")];
      row[SHAPE] = said.condition;
    }
    if (pack) row[NAME] = row[NAME][0].toUpperCase() + row[NAME].slice(1);
    return { ...l, row, kind: pack ? "pack" : "card", ...(ask && !pack ? { ask } : {}) };
  });
  return { lines, length: list.length, maker: [...makers].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Topps" };
}

const isBox = (l: OwnLine, fixes: Fixes) => l.kind === "box" && fixes.boxes[l.said] !== false;
/** The list as it is saved, with everything they said. `bare`: the lines with a year and no maker, whom one question covers. */
export function withFixes(own: OwnList, fixes: Fixes): { text: string; lines: FixedLine[]; bare: FixedLine[] } {
  const rows = Array.from({ length: own.length }, () => [""]), out: FixedLine[] = [], bare: FixedLine[] = [];
  for (const l of own.lines) {
    if (isBox(l, fixes)) continue;
    const row = [...l.row], edit = fixes.edits[l.said];
    if (l.ask && fixes.years[l.said]) [row[NAME], row[YEAR]] = [l.ask.name, String(l.ask.year)];
    // On the label there is a number, and nobody knows whose: it stays a note until they say.
    if (l.grade) { const by = fixes.graders[l.said]; if (by) [row[GRADE], row[SHAPE]] = [`${by} ${l.grade}`, ""]; else row[NOTE] = [`Graded ${l.grade}, no company said`, row[NOTE]].filter(Boolean).join(", "); }
    // Whoever writes another year is sure of it.
    if (edit && edit.year !== row[YEAR]) row[NOTE] = row[NOTE].replace(new RegExp(`(?:, )?${NOT_SURE}`), "");
    if (edit) [row[NAME], row[YEAR], row[SET], row[SHAPE]] = [edit.name, edit.year, edit.set, edit.condition];
    if (edit?.category !== undefined) row[KIND] = edit.category;
    const line = (): FixedLine => ({ at: l.at, said: l.said, name: row[NAME], year: row[YEAR], set: row[SET], condition: row[SHAPE], pack: l.kind === "pack", hard: l.kind !== "pack" && !row[YEAR] && !row[SET] && !row[NUMBER] });
    if (l.kind === "card" && !edit && !row[SET] && row[YEAR] && !isGame(row[KIND]) && row[KIND] !== "Non-sport" && !(own.maker === "Topps" && Number(row[YEAR]) < 1951)) bare.push(line());
    if (!edit && fixes.brand?.lines.includes(l.said) && !row[SET]) row[SET] = fixes.brand.name;
    rows[l.at] = row;
    out.push(line());
  }
  return { text: asCsv(rows), lines: out, bare };
}

export interface SameBox { key: string; name: string; says: string }
export interface SaidBox { said: string; /** The line without what it costs: the same next week. */ line: string; same?: SameBox | null; name: string; kind: "box" | "binder"; /** "": they have not said what is in it. */ says: string }
/** The lines that are boxes, without what they cost. */
export function boxesOf(own: OwnList, fixes: Fixes): SaidBox[] {
  return own.lines.filter((l) => isBox(l, fixes)).map((l) => {
    const words = l.bare.replace(EACH, " ").replace(/\s+/g, " ").trim(), m = /^(.*?\b(box(?:es)?|bins?|binders?))\b\s*(?:(?::|\bfull of\b|\bof\b|\bwith\b)\s*(.+))?$/i.exec(words.replace(/\s+cards?$/i, ""));
    const name = (m?.[1] ?? words).replace(/\b(?:dollar|quarter|dime|nickel|penny|cheap|bargain)\s+/gi, "").trim();
    const kind = /binder/i.test(m?.[2] ?? "") ? "binder" : "box", called = saysPrice(name) || /^(?:box(?:es)?|bins?|binders?)$/i.test(name) ? "" : name.slice(0, MAX_DIG_NAME).trim(), inside = withoutPrice(m?.[3] ?? "");
    return { said: l.said, line: `${called || kind}${inside && `: ${inside}`}`.toLowerCase().slice(0, 120).trim(), kind, name: called, says: fixes.says[l.said] === undefined ? inside : withoutPrice(fixes.says[l.said]), ...(fixes.same[l.said] !== undefined && { same: fixes.same[l.said] }) };
  });
}
