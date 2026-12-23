import { showPhase as libShowPhase, type ShowPhase } from "@/lib/format";
import type { Card } from "@/lib/types";

const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** 125000 -> "$1,250"; 1250 -> "$12.50". A missing value is the caller's to word: there is no "Ask". */
export function formatPrice(cents: number): string {
  return cents % 100 === 0 ? whole.format(cents / 100) : exact.format(cents / 100);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Splits "2026-03-14" without going through a time zone. */
export function dateParts(iso: string): { year: number; month: string; day: number } {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { year: y, month: MONTHS[m - 1] ?? "", day: d };
}

/** "Mar 14–15, 2026", "Mar 31 – Apr 1, 2026", "Mar 14, 2026" */
export function formatDateRange(startsOn: string, endsOn: string): string {
  const a = dateParts(startsOn);
  const b = dateParts(endsOn);
  if (startsOn === endsOn) return `${a.month} ${a.day}, ${a.year}`;
  if (a.year !== b.year) return `${a.month} ${a.day}, ${a.year} – ${b.month} ${b.day}, ${b.year}`;
  if (a.month !== b.month) return `${a.month} ${a.day} – ${b.month} ${b.day}, ${b.year}`;
  return `${a.month} ${a.day}–${b.day}, ${b.year}`;
}

export type { ShowPhase } from "@/lib/format";

/**
 * Same rule as showPhase in @/lib/format (this one takes the dates apart). `today` is a YYYY-MM-DD date or an
 * ISO instant; an instant is read in `timezone`, the show's own zone. It is passed in because reading the clock
 * during prerender is an error.
 */
export function showPhase(startsOn: string, endsOn: string, today: string | Date, timezone?: string | null): ShowPhase {
  return libShowPhase({ starts_on: startsOn, ends_on: endsOn, timezone }, today);
}

/** "1999 Base Set"; the year is not repeated when the set name already has it. */
export function cardSetName(c: Pick<Card, "year" | "set_name">): string {
  const year = c.year && !c.set_name.includes(String(c.year)) ? `${c.year} ` : "";
  return `${year}${c.set_name}`.trim();
}

/** "1999 Base Set · #4/102 · 1st Edition" */
export function cardSetLine(c: Pick<Card, "year" | "set_name" | "card_number" | "variant">): string {
  const number = c.card_number && (c.card_number.startsWith("#") ? c.card_number : `#${c.card_number}`);
  return [cardSetName(c), number, c.variant].filter(Boolean).join(" · ");
}

/** "PSA 10", or the raw condition, or "" */
export function cardGradeLine(c: Pick<Card, "grader" | "grade" | "condition">): string {
  return c.grader ? `${c.grader} ${c.grade}`.trim() : c.condition;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}
