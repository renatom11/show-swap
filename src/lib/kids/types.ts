// "Kids' hunt": what a phone gets and keeps. A hunt knows nothing of a child: not an age, not a name.
import { boxNameRefused } from "@/lib/dig/dollar-box";
import type { FloorMap } from "@/lib/floormap";
import type { Cell } from "@/lib/route";
import type { Card } from "@/lib/types";

/** How hard. On the page this is an age; nowhere else is it called one. */
export type Level = 1 | 2 | 3;
export const LEVELS: readonly Level[] = [1, 2, 3];
export const LENGTHS = [30, 60] as const;
export type Length = (typeof LENGTHS)[number];
export const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level);
export const isLength = (v: unknown): v is Length => LENGTHS.includes(v as Length);

export type HuntCard = Pick<Card, "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade" | "category" | "image_url">;
export interface HuntTask {
  key: string;
  /** Place in `stops`. */
  stop: number;
  /** Read out loud. */
  say: string;
  /** What it is called afterwards: "a dragon". */
  what: string;
  /** Drawn large, for somebody who cannot read yet: "10", "M", or a color. */
  sign: string;
  /** One line that is true, for after the find. */
  fact: string;
  /** A number on the card that can be looked at: what to ask for, and between what it is right. */
  check: { ask: string; min: number; max: number } | null;
  /** Up to three that fit, for the hint. */
  like: string[];
  card: HuntCard;
}
export interface HuntStop {
  id: number; name: string; booth: string;
  /** "" when the hall has no rows. */
  row: string;
  /** On the map. "" when it is not. */
  label: string;
  path: Cell[];
  /** What the table says to kids. "" when it has not said anything. */
  kids: string;
}
export interface Hunt {
  v: 1;
  slug: string; show: string;
  /** "Sunday, December 20", for the certificate. */
  day: string;
  /** The table is named at once, and pictures are large. */
  easy: boolean;
  stops: HuntStop[]; tasks: HuntTask[];
  map: FloorMap | null;
  start: { kind: "entrance" | "booth"; label: string; at: Cell } | null;
}
export interface KindTable { id: number; name: string; booth: string; line: string; /** Cards there that are open to a trade. Not known in a hunt from before. */ trade?: number }

// ---- What a table can say ----

export const KIDS_LINES: readonly string[] = ["A free card for every kid", "Dollar box for kids", "Ask me about my first card", "Show me your favorite card", "Kids’ questions are welcome"].filter((l) => !boxNameRefused(l, "lines"));
export const MAX_KIDS_LINE = 60;
/** Stored in place of a line: this table wants to be left out. */
export const NO_KIDS = "-";
/** What a table says to kids, "" when it says nothing. */
export const kidsLine = (kids: string | null | undefined): string => (kids && kids !== NO_KIDS ? kids : "");
/** Open to a trade, and there to be traded. */
export const forTrade = (c: { status: string; location: string; intent: string }): boolean => c.status === "available" && c.location !== "off_site" && (c.intent === "for_trade" || c.intent === "sale_or_trade");
