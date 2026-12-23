import Papa from "papaparse";
import type { CardSource } from "@/lib/types";
import type { Importer, ImportResult } from "./types";
import { mapColumns } from "./columns";
import { setRowNumber } from "./engine";
import { MAX_CELLS, MAX_COLUMNS, MAX_HEADING_CHARS, MAX_ROWS } from "./limits";
import { alt } from "./alt";
import { cardladder } from "./cardladder";
import { collectr } from "./collectr";
import { generic } from "./generic";
import { rarecandy } from "./rarecandy";

export type { ImportedCard, Importer, ImportResult } from "./types";

/** In the order the import screen should list them. */
export const IMPORTERS: Importer[] = [collectr, alt, cardladder, rarecandy, generic];

interface CsvTable { headers: string[]; rows: Record<string, string>[] }
/** `rejected`: the file is over a limit. Nothing was read, and the one warning says why. */
interface CsvRead extends CsvTable { warnings: string[]; rejected?: true }

const reject = (warning: string): CsvRead => ({ headers: [], rows: [], warnings: [warning], rejected: true });
const count = (n: number) => n.toLocaleString("en-US");

function readCsv(text: string): CsvRead {
  const warnings: string[] = [];
  if (text.startsWith("PK\u0003\u0004")) {
    return { headers: [], rows: [], warnings: ["This is an Excel file. Save it as CSV and upload that instead."] };
  }
  // Parsing stops soon after the row limit (the extra lines leave room for titles), so a huge file fails fast.
  const { data, errors, meta } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    skipEmptyLines: false, preview: MAX_ROWS + 20,
  });
  const tooManyRows = `This file has more than ${count(MAX_ROWS)} rows, so nothing was imported. Split it into smaller files and import them one at a time.`;
  if (meta.truncated) return reject(tooManyRows);
  if (errors.some((e) => e.type === "Quotes")) {
    warnings.push("The file has a mismatched quotation mark, so some rows may be missing. Check the card count.");
  }
  // A heading over the limit is not a heading. It is dropped, not cut: a cut could hide the word "paid" at its end.
  const heading = (cell: string) => (cell.length > MAX_HEADING_CHARS ? "" : cell.trim());
  const isBlank = (cells: string[]) => cells.every((c) => !c.trim());

  // Some exports put a title or date above the headings: use the first early row that looks like headings.
  const early = data.slice(0, 10);
  let headerAt = early.findIndex((cells) => {
    const map = mapColumns(cells.slice(0, MAX_COLUMNS).map(heading));
    return map.name !== undefined && new Set(Object.values(map).flat()).size >= 2;
  });
  if (headerAt < 0) headerAt = data.findIndex((cells) => !isBlank(cells));
  if (headerAt < 0) return { headers: [], rows: [], warnings };

  // Spreadsheets often export empty columns on the right. Those do not count.
  const headerCells = data[headerAt];
  let width = headerCells.length;
  while (width > 0 && !headerCells[width - 1].trim()) width--;
  if (width > MAX_COLUMNS) {
    return reject(`This file has ${count(width)} columns and the limit is ${MAX_COLUMNS}, so nothing was imported. Remove the columns you don't need and try again.`);
  }

  const headers: string[] = [];
  const used = new Set<string>();
  const nextSuffix = new Map<string, number>();
  headerCells.slice(0, MAX_COLUMNS).forEach((cell, i) => {
    if (cell.length > MAX_HEADING_CHARS) {
      warnings.push(`Column ${i + 1} was ignored: its heading is longer than ${MAX_HEADING_CHARS} characters`);
    }
    const base = heading(cell) || `Column ${i + 1}`;
    let header = base;
    let n = nextSuffix.get(base) ?? 2;
    while (used.has(header)) header = `${base} ${n++}`;
    nextSuffix.set(base, n);
    used.add(header);
    headers.push(header);
  });

  // Every row gets every column, so a tiny file with short rows can still ask for a lot of work.
  if ((data.length - headerAt - 1) * headers.length > MAX_CELLS) {
    return reject("This file has too many rows and columns together, so nothing was imported. Remove the columns you don't need, or split it into smaller files.");
  }
  const rows: CsvTable["rows"] = [];
  data.slice(headerAt + 1).forEach((cells, i) => {
    if (isBlank(cells)) return;
    const row = Object.fromEntries(headers.map((h, c) => [h, (cells[c] ?? "").trim()]));
    const rowNumber = headerAt + i + 2;
    setRowNumber(row, rowNumber);
    if (!isBlank(cells.slice(headers.length))) {
      warnings.push(`Row ${rowNumber} has more values than there are columns, so check that card's details`);
    }
    rows.push(row);
  });
  if (rows.length > MAX_ROWS) return reject(tooManyRows);
  return { headers, rows, warnings };
}

export function parseCsv(text: string): CsvTable {
  const { headers, rows } = readCsv(text);
  return { headers, rows };
}

/** The platform whose export these headers look like, or "generic" when none is a clear match. */
export function detectSource(headers: string[]): CardSource {
  const [best] = IMPORTERS.map((i) => ({ source: i.source, score: i.detect(headers) }))
    .sort((a, b) => b.score - a.score);
  return best.score >= 0.5 ? best.source : "generic";
}

export function importCsv(text: string, source?: CardSource): ImportResult {
  const { headers, rows, warnings, rejected } = readCsv(text);
  if (rejected) return { source: source ?? "generic", cards: [], warnings };
  const wanted = source ?? detectSource(headers);
  // "manual" has no file format of its own.
  const importer = IMPORTERS.find((i) => i.source === wanted) ?? generic;
  const result = importer.parse(rows);
  return { source: importer.source, cards: result.cards, warnings: [...warnings, ...result.warnings] };
}
