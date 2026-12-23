// What a vendor says about their boxes, once, and what ShowSwap makes of it. Pure: the same code answers on the server and on a phone
// without signal. A vendor's boxes are kept as one JSON text (box_plans, src/lib/data/boxes.ts).
import type { Card, CardLocation, ShowCardStatus } from "@/lib/types";

/** last: by the last word of the name, as sports cards are filed. none: not in any order. */
export type Sort = "set" | "name" | "last" | "number" | "price" | "none";
export type Kind = "box" | "binder" | "case";

/** Which cards are in it. Nobody ticks cards: whatever fits is in there, also what is added tomorrow. */
export interface Rule {
  form: "raw" | "slab" | "any";
  /** gameKey() of the category; "" = any. */
  game: string;
  /** "" = all of it, "era:sv", or "set:<key>" for one set. */
  part: string;
  /** Market value in cents, from and below. */
  min: number | null;
  max: number | null;
  /** Also cards that are marked as behind the case. */
  behind: boolean;
}
/** Which card a row starts with, copied: the card itself may be sold by now. */
export type Anchor = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year"> & { cents: number | null };
/** "Found it", or "It wasn't there". */
export interface Check { id: string; card: number; ok: boolean }

export interface Box {
  key: string;
  /** Read out to people: "the white box". */
  name: string;
  kind: Kind;
  /** Rows of a box, shelves of a case. A binder has one. */
  rows: number;
  /** Pockets on a page of a binder. */
  pockets: number;
  sort: Sort;
  /** With sort "set": which sets come first. */
  sets: "old" | "new" | "az";
  rule: Rule;
  /** What rows 2, 3... start with. Null: worked out, as if every row held the same number of cards. */
  starts: (Anchor | null)[];
  /** Buyers may read "Ask for the white box, row 2". */
  tell: boolean;
  /** How it was sorted before the vendor said that it is out of order. */
  was: Sort | null;
  checks: Check[];
}

/** A card in the vendor's case at one show. */
export type BoxCard = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "grader" | "grade" | "quantity"> & {
  show_card_id: number;
  card_id: number;
  location: CardLocation;
  status: ShowCardStatus;
  cents: number | null;
  /** Goes together with others, so it may be bundled up: never named as a neighbour. */
  lot: boolean;
};

/** Where one card is. */
export interface Place {
  box: string;
  name: string;
  kind: Kind;
  sort: Sort;
  /** 0-based. -1 when it could be one or the other. */
  row: number;
  rows: number;
  /** "Row 2, about a third in", "Page 4, about pocket 5", "Somewhere among 214 cards". */
  say: string;
  /** The section it is in: "Paldea Evolved", "$5 to $10". */
  part: string;
  /** The cards to look for on either side, as they lie there. "" = nothing on that side, or no order to go by. */
  after: string;
  before: string;
  /** Cards that are in the same spot as far as the order says, itself included: twelve Pikachu in a box by name. */
  among: number;
  /** Why the answer is less certain than others. */
  doubt: string;
  /** Kept aside for somebody: this is where it goes back to. */
  aside: boolean;
  /** It was not where it should be, several times. */
  shaky: boolean;
  /** For putting cards in the order in which a hand passes them. */
  order: readonly [box: number, at: number];
}
