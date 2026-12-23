import type { MissingNotice } from "@/lib/scan/missing";
import type { CardSource, Intent } from "@/lib/types";

export interface PreviewRow {
  name: string; category: string; set_name: string; card_number: string; year: number | null; variant: string;
  condition: string; grader: string; grade: string; quantity: number;
  market_cents: number | null; notes: string;
  /** null when the file does not say, so the default applies. */
  intent: Intent | null;
  isNew: boolean;
  /** They handed this card over, so saving leaves it out. */
  handedOver: boolean;
}

export interface ImportPreview {
  source: CardSource;
  sourceLabel: string;
  autoDetected: boolean;
  /** Set when the vendor picked one app but the headings match another. */
  looksLike: string | null;
  count: number;
  /** The same cards with every copy counted. */
  copies: number;
  newCount: number;
  updateCount: number;
  handedOverCount: number;
  withNotes: number;
  withMarket: number;
  withIntent: number;
  warnings: string[];
  warningCount: number;
  rows: PreviewRow[];
  /** Notices about slabs in the file. */
  missing: MissingNotice[];
}

export interface ImportSaved {
  created: number;
  updated: number;
  sourceLabel: string;
  /** Cards in the file that were handed over on ShowSwap, so they were not added again. */
  leftOut: { id: number; title: string; where: string; copies: number }[];
  list: { id: number; name: string; added: number } | null;
  missing: MissingNotice[];
  /** Set when the cards were saved but the list step failed. */
  listError?: string;
}
