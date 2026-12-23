import Papa from "papaparse";
import type { CardSource } from "@/lib/types";
import type { Importer, ImportResult } from "./types";
import { mapColumns } from "./columns";
import { setRowNumber } from "./engine";
import { alt } from "./alt";
import { cardladder } from "./cardladder";
import { collectr } from "./collectr";
import { generic } from "./generic";
import { rarecandy } from "./rarecandy";

export type { ImportedCard, Importer, ImportResult } from "./types";

/** In the order the import screen should list them. */
export const IMPORTERS: Importer[] = [collectr, alt, cardladder, rarecandy, generic];

interface CsvTable { headers: string[]; rows: Record<string, string>[] }

function readCsv(text: string): CsvTable & { warnings: string[] } {
  const warnings: string[] = [];
  if (text.startsWith("PK\u0003\u0004")) {
    return { headers: [], rows: [], warnings: ["This is an Excel file. Save it as CSV and upload that instead."] };
  }
  const { data, errors } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: false });
  if (errors.some((e) => e.type === "Quotes")) {
    warnings.push("The file has a mismatched quotation mark, so some rows may be missing. Check the card count.");
  }
  const isBlank = (cells: string[]) => cells.every((c) => !c.trim());

  // Some exports put a title or date above the headings: use the first early row that looks like headings.
  const early = data.slice(0, 10);
  let headerAt = early.findIndex((cells) => {
    const map = mapColumns(cells.map((c) => c.trim()));
    return map.name !== undefined && new Set(Object.values(map).flat()).size >= 2;
  });
  if (headerAt < 0) headerAt = data.findIndex((cells) => !isBlank(cells));
  if (headerAt < 0) return { headers: [], rows: [], warnings };

  const headers: string[] = [];
  data[headerAt].forEach((cell, i) => {
    const base = cell.trim() || `Column ${i + 1}`;
    let header = base;
    for (let n = 2; headers.includes(header); n++) header = `${base} ${n}`;
    headers.push(header);
  });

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
  const { headers, rows, warnings } = readCsv(text);
  const wanted = source ?? detectSource(headers);
  // "manual" has no file format of its own.
  const importer = IMPORTERS.find((i) => i.source === wanted) ?? generic;
  const result = importer.parse(rows);
  return { source: importer.source, cards: result.cards, warnings: [...warnings, ...result.warnings] };
}
