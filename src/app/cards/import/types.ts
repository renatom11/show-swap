import type { MissingNotice } from "@/lib/scan/missing";
import type { SameAsk } from "@/lib/same-day";
import type { SalesSaid, Uncounted } from "@/lib/data";
import type { Question } from "@/lib/importers";
import type { DigBox } from "@/lib/dig/boxes";
import type { Fixes } from "@/lib/importers/own-list";
import type { CardSource, Intent } from "@/lib/types";

export const NO_FIXES: Fixes = { years: {}, boxes: {}, says: {}, same: {}, brand: null, edits: {}, sports: {}, graders: {}, again: {}, counts: {} };

/** A box on their page already. */
export type HadBox = Pick<DigBox, "key" | "name" | "kind" | "says" | "lines">;
export type KnownRow = { at: number; id: number; name: string; about: string; have: number; gone: boolean; /** How many the line says. */ says: number; /** Read better with saving. */ old?: true };
export interface PreviewRow {
  /** The line of a pasted list it is from, counted from 0. */
  at?: number;
  name: string; category: string; set_name: string; card_number: string; year: number | null; variant: string;
  condition: string; grader: string; grade: string; cert_number: string; quantity: number;
  market_cents: number | null; notes: string;
  /** null when the file does not say, so the default applies. */
  intent: Intent | null;
  isNew: boolean;
  /** They handed this card over, so saving leaves it out. */
  handedOver: boolean;
  /** They have it from another app or by hand, so saving leaves it as it is. */
  same: boolean;
  /** Nobody has said yet whether it is one they have. */
  asked: boolean;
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
  sameCount: number;
  /** Of those: cards that get a detail they lack. */
  fillCount: number;
  /** How many would go in a case: every card, for a typed list, and only the new ones, for a file. Without the personal collection of whoever is asked "Mark the cards as". */
  forCase: { typed: number; fresh: number };
  /** The one thing worth asking about this file, or what they have just answered. */
  question: Question | null;
  /** Cards from the last file of this app that are not in this one, the first of them one by one. `part`: so many that this file may be only a part. */
  notInFile: { count: number; part: boolean; cards: { id: number; name: string; about: string }[] };
  /** Cards with a cell that nobody could read: "Needs a look" in My cards. */
  look: number;
  /** Cards whose quantity will be another one, those in a case first, and how many there are in all. By what they say about the sales. */
  changes: { rows: { id: number; name: string; was: number; now: Record<SalesSaid, number>; inCase: boolean; promised: number }[]; total: Record<SalesSaid, { n: number; inCase: number }> };
  /** Copies sold at their table that this file may count or not, with an example, and what they said the last time. */
  sales: { n: number; example: string; said: SalesSaid } | null;
  /** Cards of theirs of which the file says 0. `often`: so many that 0 may mean something else. */
  zero: { n: number; inCase: number; often: boolean; names: string[]; promised: { name: string; n: number }[] } | null;
  withNotes: number;
  /** The notes of the new cards, for whoever wants buyers to read them. */
  notes: { name: string; note: string }[];
  withMarket: number;
  withIntent: number;
  warnings: string[];
  warningCount: number;
  /** Rows that the warnings are about. */
  flagged: number;
  /** The first of them, and how many lines there are. The page asks for the others in steps (MoreRows). */
  rows: PreviewRow[]; lines: number;
  /** Notices about slabs in the file. */
  missing: MissingNotice[];
  /** Headings that were used for nothing, and those only the vendor and their helpers see. */
  unused: string[];
  kept: string[];
  /** Of a pasted list: lines that are cards of theirs already and are not in the numbers above, the sport of each card that says none ("": nobody knows; left out: no question), and their boxes. */
  known?: KnownRow[]; /** Cards of theirs that are one of the boxes on the list. */ boxed?: { id: number; name: string }[]; sports?: [at: number, sport: string][]; boxes?: HadBox[];
  /** What to type to find what lies in one place of theirs, "Bin 12". "" when the file has no places. */
  find: string;
}

/** How many lines come with one tap. A list of a show is there at once, a file of ten thousand is not. */
export const ROWS_STEP = 500;
/** What the page gets for `from` in the body: the lines from there on, and nothing else. */
export interface MoreRows { rows: PreviewRow[] }

export interface ImportSaved {
  created: number;
  updated: number;
  /** What there is to look at in My cards now: not in this file, and cells that nobody could read. */
  notInFile: { count: number; part: boolean }; look: number;
  /** They were not sure whether the file knows what was sold: these are to be counted at the table, the first of them here. */
  count: { n: number; cards: ({ id: number } & Uncounted)[] };
  /** Cards that were here from somewhere else, and lacked something that the file knows. */
  filled: number;
  sourceLabel: string;
  /** Cards in the file that were handed over on ShowSwap, so they were not added again. */
  leftOut: { id: number; title: string; where: string; copies: number }[];
  list: { id: number; name: string; added: number } | null;
  missing: MissingNotice[];
  /** Their cases at several tables, with how many cards have none yet. */
  noTable: { slug: string; name: string; cards: number }[];
  /** The ones for the case of the show they came from, unless they are very many: typed, or new in the file, and not their personal collection. */
  ids?: number[];
  /** They were to go into the case, and this is asked first (src/components/SameDay.tsx). */
  same?: SameAsk;
  /** They are in it already, with the same tap. Or why not. */
  put?: { added: number; alreadyInCase: number; skippedSold: number; notices: number[]; tickOff?: true };
  putError?: string;
  /** Lines that were boxes to dig through: what they are called on their table now, or why not. */
  boxes?: string[]; boxError?: string;
  /** Set when the cards were saved but the list step failed. */
  listError?: string;
}
