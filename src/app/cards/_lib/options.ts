// Labels and small pure helpers for the vendor pages. Safe to import from client components.
import type { SameAsk } from "@/lib/same-day";
import type { CardLocation, CardSource, Intent, ShowCardStatus } from "@/lib/types";

/** What a client-called server action returns. `message` is safe to show. */
export interface ActionResult {
  /** Not done: some of the cards are in another case on the same day, and this is asked first (src/components/SameDay.tsx). */
  same?: SameAsk;
  ok: boolean;
  message: string;
  /** "Sold it" in My cards: what Undo takes back. */
  sold?: { id: number; n: number };
  /** Put in by the phone: the sale, where this phone knows what they had paid for it (src/components/told/Got.tsx). */
  again?: { tap: string; slug: string; at: number };
  /** "One fewer, not sold here": the card, and how many it has now. */
  fewer?: { id: number; n: number };
  /** "Sold or gone" for several: the cards that "Put all back" is about. */
  gone?: number[];
  /** "Looks right": the cards that Undo puts back on the list. */
  looked?: number[];
}

/** More of one card than that is a slip of the thumb. */
export const MAX_COUNT = 99_999;

export const INTENT_OPTIONS: { value: Intent; label: string; hint: string }[] = [
  { value: "for_sale", label: "For sale", hint: "You name the price in person, at the booth." },
  { value: "for_trade", label: "For trade", hint: "You want a trade, not cash." },
  { value: "sale_or_trade", label: "Sale or trade", hint: "Either works." },
  { value: "pc", label: "Personal collection", hint: "Not for sale. People can still ask to see it." },
];

export const LOCATION_OPTIONS: { value: CardLocation; label: string; short: string; hint: string }[] = [
  { value: "on_floor", label: "On the floor", short: "Floor", hint: "At your booth, in sight. Visitors read “At the table”." },
  { value: "behind_case", label: "Behind the case", short: "Behind", hint: "At the show but not displayed. People ask to see it." },
  { value: "off_site", label: "Not at the show", short: "Home", hint: "At home or in the vault, available by arrangement." },
];
export const STATUS_OPTIONS: { value: ShowCardStatus; label: string }[] = [
  { value: "available", label: "Available" },
  { value: "reserved", label: "On hold" },
  { value: "sold", label: "Sold" },
  { value: "traded", label: "Traded" },
];

export const SOURCE_LABEL: Record<CardSource, string> = {
  manual: "Added by you",
  collectr: "Collectr",
  alt: "Alt",
  cardladder: "Card Ladder",
  rarecandy: "Rare Candy",
  generic: "Spreadsheet",
};

export function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === "string" && allowed.includes(value as T) ? (value as T) : undefined;
}

export function toId(value: unknown): number | undefined {
  const n = typeof value === "number" ? value : typeof value === "string" && /^\d{1,15}$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export function toIds(values: readonly unknown[], max = 2000): number[] {
  const out = new Set<number>();
  for (const v of values) {
    const id = toId(v);
    if (id) out.add(id);
    if (out.size >= max) break;
  }
  return [...out];
}

interface Way { op: string; label: string; note: string }
/** What a form server action returns through useActionState. */
export interface FormState {
  error?: string;
  /** With an error: nobody did anything wrong, so it is said without the red. */
  plain?: boolean;
  message?: string;
  /** Only heard: what was done, where the page shows it by itself. And the id of what to go on from (src/components/aloud.tsx). */
  said?: string;
  at?: string;
  /** With an error: another table has the name of this account, so the form asks for a new one in a field `name` that starts with this. */
  rename?: string;
  /** With an error: the show whose organizer can help. A button to write to them. */
  organizer?: number;
  /** With an error: what was typed, so the form can put it back. */
  values?: Record<string, string>;
  /** With an error: nothing was put in, because this is asked first. The form is sent again with the answer (sameOf). */
  same?: SameAsk;
  /** With an error: one tap that sends the form again with op=`op`, and what it does then. `or`: a second one. */
  way?: Way & { or?: Way };
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
/** Explicit page props: the generated RouteProps helper only knows routes after a dev server or build has run. */
export interface RouteProps<P extends string = never> {
  params: Promise<Record<P, string>>;
  searchParams: SearchParams;
}
