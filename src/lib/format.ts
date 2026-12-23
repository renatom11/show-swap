import type { Card, Show } from "@/lib/types";

/** "$1,250", "$12.50", or "Ask" when there is no price. */
export function formatMoney(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "Ask";
  const whole = cents % 100 === 0;
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(iso: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/** "Dec 23, 2026", "Dec 23–24, 2026", "Nov 30 – Dec 1, 2026", "Dec 31, 2026 – Jan 1, 2027". */
export function formatDateRange(starts_on: string, ends_on: string): string {
  const a = parts(starts_on);
  const b = parts(ends_on) ?? a;
  if (!a || !b) return "";
  const mon = (p: { m: number }) => MONTHS[p.m - 1] ?? "";
  if (a.y === b.y && a.m === b.m && a.d === b.d) return `${mon(a)} ${a.d}, ${a.y}`;
  if (a.y === b.y && a.m === b.m) return `${mon(a)} ${a.d}–${b.d}, ${a.y}`;
  if (a.y === b.y) return `${mon(a)} ${a.d} – ${mon(b)} ${b.d}, ${a.y}`;
  return `${mon(a)} ${a.d}, ${a.y} – ${mon(b)} ${b.d}, ${b.y}`;
}

/** Today's date as YYYY-MM-DD in the server's local time zone. */
export function todayIso(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export type ShowPhase = "upcoming" | "live" | "past";

/** `today` is YYYY-MM-DD (defaults to the server's local date). */
export function showPhase(show: Pick<Show, "starts_on" | "ends_on">, today: string = todayIso()): ShowPhase {
  if (today < show.starts_on) return "upcoming";
  if (today > show.ends_on) return "past";
  return "live";
}

export type CardTitleFields = Pick<Card, "name"> &
  Partial<Pick<Card, "year" | "set_name" | "card_number" | "variant" | "grader" | "grade">>;

/** e.g. "2018 Prizm Luka Doncic #280 Silver PSA 10". Works on Card, CaseEntry, ReservationView. */
export function cardTitle(card: CardTitleFields): string {
  const num = (card.card_number ?? "").trim();
  const grade = [card.grader, card.grade].map((s) => (s ?? "").trim()).filter(Boolean).join(" ");
  return [
    card.year ? String(card.year) : "",
    (card.set_name ?? "").trim(),
    card.name.trim(),
    num ? (num.startsWith("#") ? num : `#${num}`) : "",
    (card.variant ?? "").trim(),
    grade,
  ]
    .filter(Boolean)
    .join(" ");
}
