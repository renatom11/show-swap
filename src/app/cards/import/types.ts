import type { CardSource, Intent } from "@/lib/types";

export interface PreviewRow {
  name: string; category: string; set_name: string; card_number: string; year: number | null; variant: string;
  condition: string; grader: string; grade: string; quantity: number; price_cents: number | null;
  market_cents: number | null; notes: string;
  /** null when the file does not say, so the default applies. */
  intent: Intent | null;
  isNew: boolean;
}

export interface ImportPreview {
  source: CardSource;
  sourceLabel: string;
  autoDetected: boolean;
  /** Set when the vendor picked one app but the headings match another. */
  looksLike: string | null;
  count: number;
  newCount: number;
  updateCount: number;
  withNotes: number;
  withPrice: number;
  withMarket: number;
  withIntent: number;
  warnings: string[];
  warningCount: number;
  rows: PreviewRow[];
}

export interface ImportSaved {
  created: number;
  updated: number;
  sourceLabel: string;
  list: { id: number; name: string; added: number } | null;
  /** Set when the cards were saved but the list step failed. */
  listError?: string;
}
