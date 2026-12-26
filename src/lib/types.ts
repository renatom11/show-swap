// Row types mirror src/lib/db/schema.ts exactly (snake_case columns).
export type Intent = "for_sale" | "for_trade" | "sale_or_trade" | "pc";
export type CardSource = "manual" | "collectr" | "alt" | "cardladder" | "rarecandy" | "generic";
export type CardLocation = "on_floor" | "behind_case" | "off_site";
export type ShowCardStatus = "available" | "reserved" | "sold" | "traded";
export type ReservationStatus = "pending" | "confirmed" | "declined" | "cancelled" | "completed";
export type TradeStatus = "pending" | "accepted" | "declined" | "withdrawn" | "countered" | "cancelled" | "completed";

/**
 * What somebody means who filters by `wanted`: a card for sale or trade is for sale, and it is for trade. Everything else is
 * itself. The same rule live and offline.
 */
export function intentsFor(wanted: Intent): Intent[] {
  return wanted === "for_sale" || wanted === "for_trade" ? [wanted, "sale_or_trade"] : [wanted];
}
export const INTENT_LABEL: Record<Intent, string> = {
  for_sale: "For sale",
  for_trade: "For trade",
  sale_or_trade: "Sale or trade",
  pc: "Personal collection",
};
/** What visitors read. A vendor picks "On the floor" (src/app/cards/_lib/options.ts). */
export const LOCATION_LABEL: Record<CardLocation, string> = {
  on_floor: "At the table",
  behind_case: "At the booth, ask to see",
  off_site: "Not at the show",
};

export interface User { id: number; email: string; name: string; bio: string; created_at: string }
export interface Show {
  id: number; slug: string; name: string; venue: string; city: string; region: string;
  starts_on: string; ends_on: string; description: string;
  /** IANA time zone of the venue, e.g. "America/Los_Angeles". The show's dates are days in this zone. */
  timezone: string;
  organizer_id: number; created_at: string;
  /** How many tables the hall has, as the organizer said. 0 or missing: they did not. */
  table_count?: number;
  /** Street and number. "" when not given. */
  address?: string;
  /** What the door costs, as the organizer wrote it: "$5", and for children "free under 12". */
  entry?: string;
  entry_child?: string;
  /** "Free, enter by the north gate": the organizer's words. '' = they did not say. */
  parking?: string;
  /** Where the help desk is, in the organizer's words. "" when they did not say. */
  help_desk?: string;
  /** The organizer's show this one was made from (src/lib/data/again.ts). */
  from_show?: number | null;
  /** Since when its organizer says that it does not take place. '' = it does. */
  called_off: string;
  /** Since when it takes place after all, for the picture to post. "" when it need not say so. */
  back_on?: string;
}
export interface Card {
  id: number; owner_id: number; name: string; category: string; set_name: string; card_number: string;
  year: number | null; variant: string; condition: string; grader: string; grade: string; cert_number: string;
  quantity: number; market_cents: number | null; image_url: string; notes: string;
  /** Whose figure that is: "collectr 2026-12-20" (src/lib/importers/whose.ts). "" or missing: nobody can tell. */
  market_from?: string;
  intent: Intent; source: CardSource; external_id: string; dedupe_key: string; created_at: string; updated_at: string;
  /** One of several copies, sold: the card it was one of (src/lib/data/copies.ts). */
  copy_of?: number | null;
  /** Marked "Sold or gone": how many there were (src/lib/data/gone.ts). */
  gone_qty?: number;
}
export interface CardList { id: number; owner_id: number; name: string; created_at: string }
export interface ShowVendor {
  id: number; show_id: number; user_id: number; booth: string; blurb: string; created_at: string;
  /** Set when the site's owner took this case off the public pages (src/lib/data/reports.ts). */
  removed_at?: string;
  /** 1: there is more at the table than the case lists. 2: the table sells no cards (src/lib/tables/none.ts). */
  partial?: number;
  /** 1: no notes of the organizer to all vendors, please (src/lib/data/organizer.ts). */
  hush?: number;
  /** 1: visitors read how many copies of a card there are (src/lib/data/copies-shown.ts). */
  show_copies?: number;
  /** What the table says to families, "-" to be left out of their hunts (src/lib/data/kids.ts). */
  kids?: string;
  /** Slabs with a covered label, for "Guess the grade" (src/lib/data/guess.ts). Names cards of the case: for the server alone. */
  covers?: string;
}
export interface ShowCard {
  id: number; show_vendor_id: number; card_id: number; location: CardLocation; status: ShowCardStatus; updated_at: string;
  /** Not 0: somebody else’s card, by its record in lent_cards (src/lib/data/lent.ts). */
  lent: number;
  /** Several copies: how many the vendor put aside by hand (src/lib/data/copies.ts). */
  held: number;
}
export interface Reservation {
  id: number; show_card_id: number; requester_id: number; note: string; eta: string;
  status: ReservationStatus; created_at: string; updated_at: string;
  /** Completed only: what this person's visit came to. "" = nobody said, for example when the card was marked sold in the case. */
  outcome: "" | "available" | "sold" | "traded";
  /** A sale ended it: what it was before. */
  was: "" | "pending" | "confirmed";
  /** Asked for with other cards in one request: the id of the first of them. 0 = alone. */
  asked_with: number;
  /** "That wasn't me": the outcome they say was not theirs. */
  not_me: "" | "available" | "sold" | "traded" | "trade";
  /** How many copies they asked for, and how many it is about: the same while it waits, then how many are kept for them, and at the end how many they took. */
  asks: number; copies: number;
}
export interface Thread {
  id: number; show_id: number | null; show_card_id: number | null; starter_id: number; vendor_id: number; asks: number | null;
  created_at: string; updated_at: string;
}
export interface Message { id: number; thread_id: number; sender_id: number; body: string; created_at: string; read_at: string | null }

/** A show card joined with its card, vendor and booth: the shape used by the public case and search. */
export interface CaseEntry extends Card {
  show_card_id: number; show_id: number; show_vendor_id: number;
  location: CardLocation; status: ShowCardStatus;
  /** Not 0: shown for a collector. Then owner_id is the vendor's too, and what is only the owner's is left out (asShown in src/lib/data/lent-settle.ts). */
  lent: number;
  vendor_id: number; vendor_name: string; /** Where this card is: its own table, or all that the vendor wrote (src/lib/booths.ts). */ booth: string;
  /** One of the vendor's several tables. "" or missing: not said. */ at_table?: string;
  /** Several copies: how many the vendor put aside by hand. For the vendor and helpers alone: no visitor is told that one of several is held. */
  held?: number;
  /** So many of the vendor's copies are in this case (src/lib/data/part.ts). `quantity` says no more than that already. */ part?: number;
  /** 1: on hold because the last copy is held at another show of theirs that day (src/lib/data/same-day.ts). */ away?: number;
}

/** any: graded or not. */
export type WantForm = "any" | "graded" | "raw";
/** Something a collector is hunting for. `paused` is 0, 1, or 2 once it was bought. */
export interface Want {
  id: number; user_id: number; query: string; form: WantForm; min_grade: number | null; show_id: number | null;
  paused: number; /** For its owner alone. */ note: string; /** How many they still need. */ copies: number; /** The game of the deck it was pasted with (src/lib/wants/deck.ts), "" for any card. */ game: string; created_at: string; updated_at: string;
}
export interface Notification {
  id: number; user_id: number; kind: string; text: string; href: string; dedupe_key: string | null;
  created_at: string; read_at: string | null;
}
