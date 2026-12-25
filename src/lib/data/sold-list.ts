// "Download today's list": what went at a vendor's table, for their own books. One line a sale, by the time it was tapped, and at the end how many
// copies went, for each table. No price and no amount: ShowSwap does not know any. Only ever the vendor's own, also after they left the show.
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { csvCell } from "./cards-csv";
import { LEFT_MARK } from "./util";
import { minuteAt } from "./walk";

interface Sale {
  id: number; line: number; name: string; variant: string; set_name: string; card_number: string; grader: string; grade: string; condition: string;
  status: "sold" | "traded"; at: string; by: string; booth: string;
}
interface Line extends Sale { day: string; time: string; copies: number }

/**
 * At which of a vendor's tables a card was, and its number in their own books. A table is what they wrote as their booth, because nobody says which
 * of several a card lies on, and a number of their own is not stored. Whoever stores one of them reads it in salesAt(),
 * as `booth` or `sku`, and answers with it here: the column, and the count for each table, follow.
 */
const tableOf = (s: Sale): string => s.booth.trim();
const skuOf = (s: Sale & { sku?: string }): string => s.sku ?? "";

/** "B14 / B15", "B14 and B15", "B14-B16": the shop has more than one table. */
export const severalTables = (booth: string): boolean => booth.split(/[,;&+/]|\band\b/i).filter((b) => b.trim()).length > 1 || /^\s*(\p{L}*)\s*\d+\s*[-–]\s*\1\s*\d+\s*$/iu.test(booth);

/** Marked in this case. One marked at another show, which only follows here, is on that show's list. Of a card nobody else has: "own data only" is the vendor's id in both halves. */
function salesAt(userId: number, showId: number): Sale[] {
  const card = "c.id AS id, COALESCE(c.copy_of, c.id) AS line, c.name, c.variant, c.set_name, c.card_number, c.grader, c.grade, c.condition";
  return getDb().prepare(
    `SELECT ${card}, sc.status AS status, CASE WHEN sc.gone_at <> '' THEN sc.gone_at ELSE sc.updated_at END AS at, COALESCE(h.name, v.name) AS by, sv.booth AS booth
     FROM show_vendors sv JOIN users v ON v.id = sv.user_id JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id LEFT JOIN users h ON h.id = sc.gone_by
     WHERE sv.show_id = ? AND sv.user_id = ? AND sc.status IN ('sold','traded')
       AND (sc.gone_at <> '' OR NOT EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = c.id AND o.gone_at <> '') AND NOT EXISTS (SELECT 1 FROM sales_kept o WHERE o.card_id = c.id AND o.marked = 1))
     UNION ALL
     SELECT ${card}, k.status, k.at, COALESCE(h.name, v.name), k.booth
     FROM cards c JOIN users v ON v.id = c.owner_id JOIN sales_kept k ON k.card_id = c.id LEFT JOIN users h ON h.id = k.by_id
     WHERE k.show_id = ? AND c.owner_id = ? AND c.quantity <= 1 AND k.marked = 1 AND NOT EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = c.id AND o.status IN ('sold','traded') AND o.gone_at <> '')`,
  ).all(showId, userId, showId, userId) as Sale[];
}

/** Sold at a show whose case is not there any more: how many are on the list. */
export function salesKept(userId: number, showId: number): number {
  return salesAt(userId, showId).length;
}

/** Null when nothing was ever sold there and they have no table: then there is no list for them. While the show runs it is today's, and afterwards all of it. */
export function soldCsv(userId: number, show: Show, at: Clock = new Date()): string | null {
  const reg = getDb().prepare(`SELECT booth FROM show_vendors WHERE show_id = ? AND user_id = ? AND removed_at NOT LIKE '${LEFT_MARK}%'`).get(show.id, userId) as { booth: string } | undefined;
  const sales = salesAt(userId, show.id);
  if (!reg && !sales.length) return null;
  const today = reg && showPhase(show, at) !== "past" ? showToday(show.timezone, at) : null;
  const lines = new Map<string, Line>();
  for (const s of sales.sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id)) {
    const day = showToday(show.timezone, s.at), min = minuteAt(show, s.at);
    if (today && day !== today) continue;
    const time = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
    // Two copies in the same minute are one line that says 2.
    const key = JSON.stringify([s.line, day, time, s.status, s.by, tableOf(s)]), had = lines.get(key);
    if (had) had.copies++; else lines.set(key, { ...s, day, time, copies: 1 });
  }
  const rows = [...lines.values()], several = severalTables(reg?.booth ?? "") || rows.some((r) => severalTables(r.booth)) || new Set(rows.map(tableOf).filter(Boolean)).size > 1;
  const columns: [heading: string, value: (r: Line) => string | number][] = [
    ["Date", (r) => r.day], ["Time", (r) => r.time], ["Card", (r) => [r.name, r.variant].filter(Boolean).join(", ")], ["Set", (r) => r.set_name], ["Number", (r) => r.card_number],
    ["Grade or condition", (r) => [r.grader, r.grade].filter(Boolean).join(" ") || r.condition], ["Copies", (r) => r.copies], ["Sold or traded", (r) => (r.status === "sold" ? "Sold" : "Traded")], ["Marked by", (r) => r.by],
  ];
  if (several) columns.push(["Booth", tableOf]);
  if (rows.some(skuOf)) columns.push(["SKU", skuOf]);
  const total = (words: string, of: readonly Line[]) => columns.map(([h]) => (h === "Card" ? words : h === "Copies" ? of.reduce((n, r) => n + r.copies, 0) : ""));
  const tables = [...new Set(rows.map(tableOf))].sort();
  const totals = [...(several && tables.length > 1 ? tables.map((t) => total(`Copies, booth ${t || "without a number"}`, rows.filter((r) => tableOf(r) === t))) : []), total("Copies in all", rows)];
  const csv = [columns.map(([h]) => h), ...rows.map((r) => columns.map(([, value]) => value(r))), columns.map(() => ""), ...totals].map((l) => l.map(csvCell).join(","));
  // The mark in front tells Excel that this is UTF-8.
  return `\uFEFF${csv.join("\r\n")}\r\n`;
}
