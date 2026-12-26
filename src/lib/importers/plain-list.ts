// A list as somebody writes it in the notes on their phone, one card on a line: "2x greninja ex 132/106 nm". It becomes a CSV with
// headings, and from there it goes the way of every file. Runs in the browser and is loaded when something is read, so the server has
// no use for it.
import Papa from "papaparse";
import { ALIASES, exactHeadings, isCostHeader, isPriceHeader, normalizeHeader } from "./columns";
import { isTitle } from "./index";
import { conditionCode } from "@/lib/shape";
import { readWhole } from "@/lib/tables/card";
import { codeNumber, howMany, tidy } from "@/lib/tables/line";
import { certInNote, parseCondition, parseGrade, parseYear } from "./normalize";

export interface PlainList {
  /** The same list as a CSV. Line n of the list is row n + 1. */
  text: string;
  /** Lines that are no card, word for word. */
  skipped: string[];
  /** How many lines had a price in them. It is not sent. */
  prices: number;
  /** Every line that is a card, `at` counted from 0, and how many lines there are in all: for ./own-list.ts. */
  lines: ListLine[]; length: number;
}
export interface ListLine { at: number; said: string; /** Without its marks and its price. */ bare: string; row: string[]; priced: boolean }

export const HEADINGS = ["Card Name", "Category", "Set", "Card Number", "Year", "Variant", "Condition", "Grade", "Cert Number", "Quantity", "Notes"];
/** Headings that are also what somebody says about one card. */
const SAID = /^(foil|trade|pc|sold|nfs|for trade|for sale|not for sale|personal collection|market|status|count)$/;
const WORDS = new Set(Object.values(ALIASES).flat().filter((w) => !SAID.test(w)));
const isHeading = (cell: string) => { const t = cell.trim(); return t !== "" && t.length < 40 && !/^[$€£\d]/.test(t) && (WORDS.has(normalizeHeader(t)) || isCostHeader(t) || isPriceHeader(t)); };
/** A row that can only be the headings of a table. */
const isHeadingRow = (cells: string[]) => cells.length > 1 && (exactHeadings(cells) > 0 || cells.filter(isHeading).length > 1);

const NUMBER = /^#?[a-z]{0,5}\d{1,4}[a-z]?\/[a-z]{0,4}\d{1,4}$|^#\s?[a-z\d-]+$/i;
const FINISH = /^(non[- ]?holo|holo(foil)?|reverse( holo(foil)?)?|rev holo|foil|1st( ed(ition)?)?|first edition|shadowless|unlimited|promo|alt( art)?|full art|sir|japanese|jp|silver|gold|refractor|rc|rookie)$/i;
const PRICE = /(?:\b(?:asking|ask|for|at)\s+|@\s*)?(?:[$€£]\s?\d[\d.,]*\s?k?|\b\d[\d.,]*\s?(?:usd|dollars?|bucks)\b)(?:\s*(?:(?:each|ea|per|a)\s+card|obo|each|ea|firm|mv|market|value|comps?)\b)*/gi;
const PAID = /\b(paid|cost( me)?|bought( it)? (for|at))\b.*\d.*$/i;

/** Without the marks in front of a line of a list, and without its number when the lines are numbered. */
const unmarked = (line: string, numbered: boolean) => {
  const s = line.replace(/^"(.*)"$/, "$1").replaceAll('""', '"').replace(/^(?:(?:[-*+•◦▪‣·–—]|\[[ xX]?\]|[☐☑☒✓✔])\s*)+(?=[^\s\d]|\d+\S*\s)/u, "");
  return numbered ? s.replace(/^\d{1,4}[.)]\s+/, "") : s;
};
/** Most lines begin with "1." or "2)". */
export const isNumbered = (lines: readonly string[]) => lines.filter((l) => /^\s*\d{1,4}[.)]\s+\S/.test(l)).length > lines.length / 2;
/** A line in the words it was written in, without marks, price and how many: what somebody looks for goes on their want list as they say it. */
export const ownWords = (line: string, numbered: boolean): string => howMany(tidy(unmarked(line, numbered).replace(PAID, "").replace(PRICE, " ")), true)[1];

export function cardOf(line: string): { row: string[]; priced: boolean } | null {
  let s = line.replace(PAID, "").replace(PRICE, " ");
  const priced = s !== line;
  let n: number;
  [n, s] = howMany(tidy(s), true);
  if (n < 1 || !/\p{L}/u.test(s)) return null;
  const { cert } = /\b(psa|bgs|cgc|sgc)\b/i.test(s) ? certInNote(s) : { cert: "" };
  if (cert) s = tidy(s.replace(new RegExp(`(?:\\b(?:cert\\w*|serial|slab)\\b)?[\\s:#.]*${cert}`, "i"), " "));
  let set = "", number = "", condition = "", variant = "", grader = "", grade = "", flaw = "", sport = "";
  const said = parseYear(s);
  const cells = s.split(/\s*[,;|\t]\s*/).filter(Boolean);
  if (cells.length > 1 && !/^\d{4}\b/.test(cells[0])) {
    s = cells[0];
    for (const c of cells.slice(1)) {
      const g = parseGrade(c);
      if (!number && codeNumber(c)?.rest === "") number = codeNumber(c)!.number;
      else if (!number && NUMBER.test(c)) number = c.replace(/^#\s?/, "");
      else if (g.grader && g.grade && c.length < 30) ({ grader, grade } = g);
      else if (!condition && conditionCode(c)) condition = parseCondition(conditionCode(c));
      else if (/^(19|20)\d\d$/.test(c)) continue; // the year, which is known
      else if (/^(?:baseball|basketball|football|hockey|soccer)$/i.test(c)) sport = c[0].toUpperCase() + c.slice(1).toLowerCase();
      else if (set || FINISH.test(c)) variant = `${variant} ${/^(rc|rookie)$/i.test(c) ? "Rookie" : c}`.trim();
      else set = c;
    }
  } else s = cells.join(" ");
  // From here on it is the line that somebody types on the quick table, and read the same.
  const read = readWhole(s, 300, sport);
  if (n === 1) [n, s] = [read.copies ?? 1, read.name]; // "mew 5x lp"
  else s = read.name;
  if (read.grade && !grade && !condition) { ({ grader, grade } = read); flaw = read.flaw?.slice(0, 2) ?? ""; }
  if (!grade) condition ||= read.condition;
  return { priced, row: [s, read.category, set || read.set_name, number || read.card_number, String(said ?? read.year ?? ""), [read.variant, variant].filter(Boolean).join(" "), condition, `${grader} ${grade}${flaw && ` (${flaw})`}`.trim(), cert, String(n)] };
}

export const asCsv = (rows: string[][]) => Papa.unparse([HEADINGS, ...rows], { newline: "\n" });

/** `loose`: pasted, or a file of plain text. A .csv with commas in it is a table even when it has no headings. Null: this is no plain list. */
export function plainList(text: string, loose: boolean): PlainList | null {
  if (text.length > 2_000_000 || /^PK|^%PDF|\0|^\uFEFF?"?sep=/.test(text)) return null;
  const { data, meta } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { delimitersToGuess: [",", "\t", ";", "|"], skipEmptyLines: "greedy", preview: 500 });
  if (!data.length || data.slice(0, 10).some(isHeadingRow)) return null;
  const wide = data.filter((cells) => cells.filter((c) => c.trim()).length > 1).length;
  // Copied out of a spreadsheet, or a file of columns: which one is the name is asked there.
  if (loose ? meta.delimiter !== "," && wide > data.length / 2 : wide > 0) return null;

  const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/).map((l) => l.replace(/\u00a0/g, " ").trim());
  while (lines.length && !lines.at(-1)) lines.pop();
  const full = lines.filter(Boolean), numbered = isNumbered(full);
  const skipped: string[] = [], found: ListLine[] = [];
  let prices = 0, first = true;
  const rows = lines.map((line, at) => {
    if (!line) return [""];
    const s = unmarked(line, numbered);
    const title = first && isTitle(s);
    first = false;
    const card = title || s.length > 300 || /:$/.test(s) || !/\p{L}/u.test(s) || /^(grand |sub ?)?totals?\b[^a-z]*(\d+ (cards?|items?))?$/i.test(s) ? null : cardOf(s);
    if (!card) { skipped.push(line); return [""]; }
    if (card.priced) prices++;
    found.push({ at, said: line, bare: tidy(s.replace(PAID, "").replace(PRICE, " ")), ...card });
    return card.row;
  });
  return { text: asCsv(rows), skipped, prices, lines: found, length: lines.length };
}

/** What the import says about a row of that CSV, said about the line of the list. */
export const aboutLines = (sentence: string) =>
  sentence.replace(/\brow(s?) (\d+(?:, \d+)*)/gi, (all, s: string, n: string) => `${all[0] === "R" ? "L" : "l"}ine${s} ${n.split(", ").map((x) => Number(x) - 1).join(", ")}`).replace("earlier row", "earlier line");
