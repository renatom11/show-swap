// Labels and small pure helpers for the vendor pages. Safe to import from client components.
import type { CardLocation, CardSource, Intent, ShowCardStatus } from "@/lib/types";

/** What a client-called server action returns. `message` is safe to show. */
export interface ActionResult {
  ok: boolean;
  message: string;
}

export const INTENT_OPTIONS: { value: Intent; label: string; hint: string }[] = [
  { value: "for_sale", label: "For sale", hint: "Shows your asking price." },
  { value: "for_trade", label: "For trade", hint: "You want a trade, not cash." },
  { value: "sale_or_trade", label: "Sale or trade", hint: "Either works." },
  { value: "pc", label: "Personal collection", hint: "Not for sale. People can still ask to see it." },
];
export const INTENT_SHORT: Record<Intent, string> = {
  for_sale: "For sale",
  for_trade: "For trade",
  sale_or_trade: "Sale or trade",
  pc: "PC",
};

export const LOCATION_OPTIONS: { value: CardLocation; label: string; short: string; hint: string }[] = [
  { value: "on_floor", label: "On the floor", short: "Floor", hint: "In the display case at your booth." },
  { value: "behind_case", label: "Behind the case", short: "Behind", hint: "At the show but not displayed. People ask to see it." },
  { value: "off_site", label: "Not at the show", short: "Off-site", hint: "At home or in the vault, available by arrangement." },
];
export const STATUS_OPTIONS: { value: ShowCardStatus; label: string }[] = [
  { value: "available", label: "Available" },
  { value: "reserved", label: "Reserved" },
  { value: "sold", label: "Sold" },
  { value: "traded", label: "Traded" },
];

export const SOURCE_LABEL: Record<CardSource, string> = {
  manual: "Added by hand",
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

/** 125050 -> "1250.50", for the value of a price input. */
export function moneyInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}


/** What a form server action returns through useActionState. */
export interface FormState {
  error?: string;
  message?: string;
  /** With an error: what was typed, so the form can put it back. */
  values?: Record<string, string>;
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
/** Explicit page props: the generated RouteProps helper only knows routes after a dev server or build has run. */
export interface RouteProps<P extends string = never> {
  params: Promise<Record<P, string>>;
  searchParams: SearchParams;
}
