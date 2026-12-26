import type { CardSource, Intent } from "@/lib/types";

/** One card as parsed from a platform export, before it is written to the cards table. */
export interface ImportedCard {
  name: string;
  category: string;
  set_name: string;
  card_number: string;
  year: number | null;
  variant: string;
  condition: string;
  grader: string;
  grade: string;
  cert_number: string;
  quantity: number;
  market_cents: number | null;  // market value if the export has one. The vendor's own prices are never imported.
  /** The file has a price of the vendor's own and no market value: one that was saved from it earlier has to go. */
  unpriced?: true;
  image_url: string;
  notes: string;
  intent?: Intent;              // only if the export says so
  external_id: string;
  dedupe_key: string;           // stable across re-exports of the same card
  /** For a slab with a cert: the key it would have without one. Under it stands what was saved before the cert was known. */
  bare_key?: string;
  /** The key it had when its year ("YR", "'89") was not read yet (asBefore in src/lib/data/import-match.ts). */
  old_key?: string;
  /** The shop's own number for it, and where it keeps it ("Case A"). Never public (src/lib/data/shop-marks.ts). */
  sku?: string;
  place?: string;
  /** What stood in a cell that nobody could read, and what was saved: 'Your file: Qty “lot”. Saved as 1.' For the owner alone. */
  doubt?: string;
  /** The quantity is a guess: a card that is here already keeps its own. */
  unsure?: true;
  /** The note in the file, when only the owner is to see it. `notes` is what buyers read. */
  file_note?: string;
}

/** What the vendor said to a question about the file. Without an answer the import goes on, on the safe side. */
export type Answers = Partial<Record<"name" | "dates" | "grader" | "same", string>>;
/** The one thing worth asking about a file, with an example from it. */
export interface Question {
  id: keyof Answers;
  text: string;
  detail: string;
  /** `value` "" is what happens when nobody answers. */
  options: { value: string; label: string }[];
  /** It has to be answered: nothing is chosen, and nothing is saved before. */
  must?: true;
  /** What it is about, side by side: the line or the row, and the card they have. */
  pairs?: { line: string; have: string }[];
}

export interface ImportResult {
  source: CardSource;
  /** The app behind a file that is read as a spreadsheet, e.g. "TCGplayer". */
  app?: string;
  /** Whose market values these are (./whose.ts). Missing: nobody can tell. */
  marketFrom?: string;
  cards: ImportedCard[];
  /** Rows that say 0, each once: none left of a card. Not among `cards`. */
  zero?: ImportedCard[];
  warnings: string[];           // human readable, e.g. "Row 14 skipped: no card name"
  /** How many rows the warnings are about: many rows with one problem are one warning. */
  flagged: number;
  question?: Question;
  /** Headings of the columns that hold something and were used for nothing. Money is not in it: withoutPrices names that. */
  unused?: string[];
  /** Headings of the shop's own marks: SKU, and the place it is kept in. */
  marks?: { sku: string[]; place: string[] };
}

export interface Importer {
  source: CardSource;
  label: string;                // "Collectr"
  /** How the user gets the file out of that platform: short steps shown in the import UI. */
  exportHelp: string[];
  /** Score 0..1 that these CSV headers are this platform's export. */
  detect(headers: string[]): number;
  parse(rows: Record<string, string>[], answers?: Answers): Omit<ImportResult, "source" | "app">;
}
