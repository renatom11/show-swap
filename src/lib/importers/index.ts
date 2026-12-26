import Papa from "papaparse";
import type { CardSource } from "@/lib/types";
import type { Answers, Importer, ImportResult, Question } from "./types";
import { exactHeadings, isCostHeader, isPriceHeader, mapColumns, repeats } from "./columns";
import { layoutOf } from "./layouts";
import { parseGrade, parseMoney, tellsCost } from "./normalize";
import { setHeadingRows, setRowNumber } from "./engine";
import { MAX_CELLS, MAX_COLUMNS, MAX_HEADING_CHARS, MAX_ROWS } from "./limits";
import { alt } from "./alt";
import { cardladder } from "./cardladder";
import { collectr } from "./collectr";
import { generic } from "./generic";
import { rarecandy } from "./rarecandy";

export type { Answers, ImportedCard, Importer, ImportResult, Question } from "./types";
import { marketFrom } from "./whose";

/** In the order the import screen should list them. */
export const IMPORTERS: Importer[] = [collectr, alt, cardladder, rarecandy, generic];

interface CsvTable { headers: string[]; rows: Record<string, string>[] }
/** `rejected`: the file is over a limit. Nothing was read, and the one warning says why. */
interface CsvRead extends CsvTable { warnings: string[]; rejected?: true; question?: Question }

const reject = (warning: string): CsvRead => ({ headers: [], rows: [], warnings: [warning], rejected: true });
const count = (n: number) => n.toLocaleString("en-US");
// A heading over the limit is not a heading. It is dropped, not cut: a cut could hide the word "paid" at its end.
const heading = (cell: string) => (cell.length > MAX_HEADING_CHARS ? "" : cell.trim());
const isBlank = (cells: string[]) => cells.every((c) => !c.trim());

/** The cells of the file. Parsing stops soon after the row limit (the extra lines leave room for titles), so a huge file fails fast. */
function split(text: string) {
  let input = text.replace(/^\uFEFF/, "");
  const sep = /^"?sep=(.)"?\r?\n/i.exec(input); // Excel's own first line. It does not show it, nor count it as a row.
  if (sep) input = input.slice(sep[0].length);
  return Papa.parse<string[]>(input, {
    skipEmptyLines: false, preview: MAX_ROWS + 20, ...(sep ? { delimiter: sep[1] } : { delimitersToGuess: [",", "\t", ";", "|"] }),
  });
}

/** What somebody writes above a list: "My cards", "Trade binder". */
export const isTitle = (line: string) => line.length < 60 && /^(my |our |the )?(pok[eé]mon |sports? |trade |card |show )*(cards?|collection|binder|trades?|list|inventory|stock|names?|titles?)( (list|binder|names?|for (sale|trades?)))*\s*:?$/i.test(line.trim());

/** Something a card has and a heading has not: "4/102", "$12", "PSA 9". */
const isData = (cell: string) => /^[$€£#]?\d[\d.,/]*$|^(psa|bgs|cgc|sgc) ?\d+(\.5)?$/i.test(cell.trim());

/** Which row has the headings. Some files put a title or a date above them. -1: none that we know. */
function findHeadings(data: string[][]): number {
  const early = data.slice(0, 10).map((cells) => cells.slice(0, MAX_COLUMNS).map(heading));
  const exact = early.findIndex((cells) => exactHeadings(cells) >= 2);
  if (exact >= 0) return exact;
  const loose = early.findIndex((cells) => {
    if (cells.some(isData)) return false;
    const map = mapColumns(cells);
    return map.name !== undefined && new Set(Object.values(map).flat()).size >= 2;
  });
  if (loose >= 0) return loose;
  const first = data.findIndex((cells) => !isBlank(cells));
  return first >= 0 && first < 10 && !early[first].some(isData) && mapColumns(early[first]).name && (width(data) > 1 || exactHeadings(early[first])) ? first : -1;
}

/** Is there a cell in this heading row that is no heading we know? */
const strangers = (cells: string[]) => {
  const names = cells.slice(0, MAX_COLUMNS).map(heading).filter(Boolean), known = new Set(Object.values(mapColumns(names)).flat());
  return names.some((h) => !known.has(h) && !isCostHeader(h) && !isPriceHeader(h));
};

/** Of the sheets in a workbook, the one to read. */
export const looksLikeCards = (rows: string[][]) => findHeadings(rows) >= 0;

/** The most columns that one of the first rows uses. */
const width = (data: string[][]) => data.slice(0, 200).reduce((w, cells) => { let n = Math.min(cells.length, MAX_COLUMNS); while (n > w && !cells[n - 1].trim()) n--; return Math.max(w, n); }, 0);

/**
 * Headings for a file that has none we know, from what is in the columns. Which of the columns with words is the card's name cannot
 * be told, so the first one is taken and the vendor is asked. Null when no column has words in it.
 */
function guessHeadings(data: string[][], answer?: number): { at: number; headers: string[]; top?: string[]; question?: Question } | null {
  const at = data.findIndex((cells) => !isBlank(cells));
  const body = data.slice(at + 1, at + 201).filter((c) => !isBlank(c));
  const first = data[at] ?? [];
  const sample = body.length ? body : [first];
  const columns = width(data);
  const share = (c: number, test: (v: string) => boolean) => {
    const filled = sample.map((r) => (r[c] ?? "").trim()).filter(Boolean);
    return filled.length ? filled.filter(test).length / filled.length : 0;
  };
  // The first row is a card when it looks like the rows under it: nobody's headings are "4/102". A line in a file with one column is one too, unless it is a title.
  const isCard = first.some(isData) || (columns === 1 && !isTitle(first[0] ?? ""));
  const headers = Array.from({ length: columns }, (_, c) => (isCard ? "" : heading(first[c] ?? "")));
  const map = mapColumns(headers.filter(Boolean));
  const taken = new Set(Object.values(map).flat());
  const texts: number[] = [];
  const put = (c: number, h: string) => { headers[c] = headers.includes(h) ? headers[c] : h; };
  for (let c = 0; c < columns; c++) {
    if (headers[c] && (taken.has(headers[c]) || isCostHeader(headers[c]) || isPriceHeader(headers[c]))) continue;
    const graded = (v: string) => /^(raw|ungraded)$/i.test(v) || Boolean(parseGrade(v).grader && parseGrade(v).grade);
    if (share(c, (v) => v.length < 30 && graded(v)) > 0.6) put(c, "Grade");
    else if (share(c, (v) => /^#?[a-z]{0,5}\d{1,4}[a-z]?\/[a-z]{0,4}\d{1,4}$/i.test(v)) >= 0.5) put(c, "Card Number");
    else if (share(c, (v) => /^\d{7,10}$/.test(v)) > 0.6) put(c, "Cert Number");
    else if (share(c, (v) => /^(19|20)\d\d(-\d\d)?$|^['’]\d\d$/.test(v)) > 0.6) put(c, "Year");
    else if (share(c, (v) => /\p{L}{2}/u.test(v)) > 0.6) texts.push(c);
  }
  if (!texts.length) return null;
  const name = answer !== undefined && texts.includes(answer) ? answer : texts[0];
  headers[name] = "Card Name";
  const set = texts.find((c) => c !== name);
  if (set !== undefined && !map.set) put(set, "Set");
  const top = isCard ? undefined : first; // the row that was taken for headings
  if (texts.length === 1) return { at: isCard ? at - 1 : at, headers, top };
  const example = (c: number) => { const v = (isCard ? first[c] : "")?.trim() || sample.map((r) => (r[c] ?? "").trim()).find(Boolean) || ""; return v.length > 40 ? `${v.slice(0, 38)}…` : v; };
  return {
    at: isCard ? at - 1 : at, headers, top,
    question: {
      id: "name", text: "Which of these is the name of a card?", detail: "The columns in this file have no headings that we know.",
      options: texts.slice(0, 5).map((c) => ({ value: c === texts[0] ? "" : String(c), label: example(c) })),
    },
  };
}

function readCsv(text: string, answer?: number): CsvRead {
  const warnings: string[] = [];
  if (text.startsWith("PK\u0003\u0004")) {
    return { headers: [], rows: [], warnings: ["This is an Excel file. Save it as CSV and upload that instead."] };
  }
  if (/^%PDF|\0/.test(text.slice(0, 200))) return { headers: [], rows: [], warnings: ["This is not a spreadsheet file. Choose the CSV that your app exported."] };
  const { data, errors, meta } = split(text);
  const tooManyRows = `This file has more than ${count(MAX_ROWS)} rows, so nothing was imported. Split it into smaller files and import them one at a time.`;
  if (meta.truncated) return reject(tooManyRows);
  if (errors.some((e) => e.type === "Quotes")) warnings.push(BAD_QUOTES);

  let headerAt = findHeadings(data);
  let question: Question | undefined;
  let headerCells = data[headerAt] ?? [];
  let top = headerAt >= 0 && !exactHeadings(headerCells) && strangers(headerCells) ? headerCells : undefined;
  if (headerAt < 0) {
    const guess = guessHeadings(data, answer);
    if (guess) ({ at: headerAt, headers: headerCells, top, question } = guess);
    else {
      headerAt = data.findIndex((cells) => !isBlank(cells));
      if (headerAt < 0) return { headers: [], rows: [], warnings };
      headerCells = data[headerAt];
    }
  }

  // None of these words is a heading we know, so it can be a card. Never lose one without a word.
  if (top && width(data) > 1) warnings.push(`Row ${headerAt + 1} was read as the headings, not as a card: “${top.map((c) => c.trim()).filter(Boolean).join(", ").slice(0, 200)}”`);

  // Spreadsheets often export empty columns on the right. Those do not count.
  let used = headerCells.length;
  while (used > 0 && !headerCells[used - 1].trim()) used--;
  if (used > MAX_COLUMNS) {
    return reject(`This file has ${count(used)} columns and the limit is ${MAX_COLUMNS}, so nothing was imported. Remove the columns you don't need and try again.`);
  }

  const headers: string[] = [];
  const taken = new Set<string>();
  const nextSuffix = new Map<string, number>();
  headerCells.slice(0, MAX_COLUMNS).forEach((cell, i) => {
    if (cell.length > MAX_HEADING_CHARS) {
      warnings.push(`Column ${i + 1} was ignored: its heading is longer than ${MAX_HEADING_CHARS} characters`);
    }
    const base = heading(cell) || `Column ${i + 1}`;
    let header = base;
    let n = nextSuffix.get(base) ?? 2;
    while (taken.has(header)) header = `${base} ${n++}`;
    nextSuffix.set(base, n);
    taken.add(header);
    headers.push(header);
  });

  // Every row gets every column, so a tiny file with short rows can still ask for a lot of work.
  if ((data.length - headerAt - 1) * headers.length > MAX_CELLS) {
    return reject("This file has too many rows and columns together, so nothing was imported. Remove the columns you don't need, or split it into smaller files.");
  }
  const rows: CsvTable["rows"] = [];
  const again: number[] = [];
  let places = headers; // which heading each cell belongs to; another one after a second heading row
  data.slice(headerAt + 1).forEach((cells, i) => {
    if (isBlank(cells)) return;
    if (exactHeadings(cells) >= 2 && !cells.some(isData)) { // several sheets under each other, each with its headings
      places = cells.slice(0, MAX_COLUMNS).map((cell, c) => heading(cell) || `Column ${c + 1}`);
      for (const h of places) if (!headers.includes(h) && headers.length < MAX_COLUMNS) headers.push(h);
      return;
    }
    if (repeats(cells, places)) return void again.push(headerAt + i + 2); // the same headings, one of which we do not know word for word
    const row = Object.fromEntries(headers.map((h) => [h, ""]));
    places.forEach((h, c) => { if (h in row) row[h] = (cells[c] ?? "").trim(); });
    const rowNumber = headerAt + i + 2;
    setRowNumber(row, rowNumber);
    if (!isBlank(cells.slice(places.length))) {
      warnings.push(`Row ${rowNumber} has more values than there are columns, so check that card's details`);
    }
    rows.push(row);
  });
  if (rows.length > MAX_ROWS) return reject(tooManyRows);
  setHeadingRows(rows, again);
  // The headings are taken from the first row, so it has to know those of a second sheet too.
  if (rows[0]) for (const h of headers) rows[0][h] ??= "";
  return { headers, rows, warnings, ...(question ? { question } : {}) };
}

const BAD_QUOTES = "The file has a mismatched quotation mark, so some rows may be missing. Check the card count.";

export function parseCsv(text: string): CsvTable {
  const { headers, rows } = readCsv(text);
  return { headers, rows };
}

/**
 * The same file without what is nobody's business: what the vendor paid, and prices of their own. Runs on the vendor's device, before
 * the file is sent. The headings stay, because they tell which app the file is from.
 * `own`: headings of the vendor's own prices, to say that they were left out. `notes`: notes that said what a card cost.
 * `warnings`: what cannot be seen any more in the text that is sent.
 */
export function withoutPrices(text: string): { text: string; own: string[]; /** Every other column of money that was emptied. */ money: string[]; notes: number; warnings: string[] } {
  const { data, errors, meta } = split(text);
  const own = new Set<string>(), gone = new Set<string>();
  let notes = 0, touched = false;
  const at = meta.truncated ? -1 : findHeadings(data);
  if (at < 0) return { text, own: [], money: [], notes, warnings: [] };
  let money: [number, string, string][] = [], noteAt: number[] = [], app = "";
  const headings = (cells: string[]) => {
    const names = cells.slice(0, MAX_COLUMNS).map(heading), map = mapColumns(names, {}, ["alt value", "current value", "rare candy price", "rare candy value"]);
    app = layoutOf(names)?.app ?? "";
    // Too long for a heading: nobody reads the column, so nobody needs it.
    money = cells.flatMap((cell, c): [number, string, string][] => { const h = heading(cell); return (cell.trim() && !h) || isCostHeader(h) ? [[c, "", h]] : isPriceHeader(h) && !map.market?.includes(h) ? [[c, h, h]] : []; });
    noteAt = names.flatMap((h, c) => (map.notes?.includes(h) ? [c] : []));
  };
  let above = data[at];
  headings(above);
  data.forEach((cells, i) => {
    if (i <= at || repeats(cells, above)) return;
    if (exactHeadings(cells) >= 2 && !cells.some(isData)) return headings(above = cells);
    for (const [c, h, name] of money) if (cells[c]?.trim()) {
      if (h && (!app || app === "eBay") && parseMoney(cells[c]) !== null) own.add(h);
      if (name) gone.add(name);
      cells[c] = ""; touched = true;
    }
    for (const c of noteAt) if (cells[c] && tellsCost(cells[c])) { cells[c] = ""; notes++; touched = true; }
  });
  return touched
    ? { text: Papa.unparse(data, { newline: "\n" }), own: [...own], money: [...gone].filter((h) => !own.has(h)), notes, warnings: errors.some((e) => e.type === "Quotes") ? [BAD_QUOTES] : [] }
    : { text, own: [], money: [], notes, warnings: [] };
}

/** The platform whose export these headers look like, or "generic" when none is a clear match. */
export function detectSource(headers: string[]): CardSource {
  const [best] = IMPORTERS.map((i) => ({ source: i.source, score: i.detect(headers) }))
    .sort((a, b) => b.score - a.score);
  return best.score >= 0.5 ? best.source : "generic";
}

export function importCsv(text: string, source?: CardSource, answers: Answers = {}): ImportResult {
  const { headers, rows, warnings, rejected, question } = readCsv(text, answers.name ? Number(answers.name) : undefined);
  if (rejected) return { source: source ?? "generic", cards: [], warnings, flagged: 0 };
  const wanted = source ?? detectSource(headers);
  // "manual" has no file format of its own.
  const importer = IMPORTERS.find((i) => i.source === wanted) ?? generic;
  const result = importer.parse(rows, answers);
  const app = importer === generic ? layoutOf(headers)?.app : undefined;
  // One question for a file and not more: without an answer to the others, what they are about is left out.
  const ask = [question, result.question].find((q) => q && (q.id in answers || !Object.keys(answers).length));
  const from = marketFrom(headers);
  return {
    source: importer.source, ...(app ? { app } : {}), ...(from ? { marketFrom: from } : {}), cards: result.cards, ...(result.zero ? { zero: result.zero } : {}), warnings: [...warnings, ...result.warnings],
    flagged: warnings.length + result.flagged, ...(result.unused ? { unused: result.unused } : {}), ...(result.marks ? { marks: result.marks } : {}), ...(ask && result.cards.length ? { question: ask } : {}),
  };
}
