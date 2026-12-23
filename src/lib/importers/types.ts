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
  price_cents: number | null;   // asking price if the export has one
  market_cents: number | null;  // market value if the export has one
  image_url: string;
  notes: string;
  intent?: Intent;              // only if the export says so
  external_id: string;
  dedupe_key: string;           // stable across re-exports of the same card
}

export interface ImportResult {
  source: CardSource;
  cards: ImportedCard[];
  warnings: string[];           // human readable, e.g. "Row 14 skipped: no card name"
}

export interface Importer {
  source: CardSource;
  label: string;                // "Collectr"
  /** How the user gets the file out of that platform: short steps shown in the import UI. */
  exportHelp: string[];
  /** Score 0..1 that these CSV headers are this platform's export. */
  detect(headers: string[]): number;
  parse(rows: Record<string, string>[]): Omit<ImportResult, "source">;
}
