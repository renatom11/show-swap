// "Sold today: 23", the page behind it and "Download today's list": what went at a vendor's table, for their own books. One line a sale, by the time it was tapped, and at the end how many
// copies went, for each table. No price and no amount: ShowSwap does not know any. Only ever the vendor's own, also after they left the show.
import { timeValue } from "@/lib/hours";
import { clockText } from "@/lib/clock";
import { CARD_BOOTH, tablesOf } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { csvCell } from "./cards-csv";
import { shopMarksOf } from "./shop-marks";
import { cameFor, tradedFor } from "./took-in";
import { LEFT_MARK } from "./util";
import { minuteAt } from "./walk";

interface Sale {
  id: number; entry: number; line: number; name: string; variant: string; set_name: string; card_number: string; grader: string; grade: string; condition: string;
  status: "sold" | "traded"; at: string; by: string; booth: string;
}
interface Line extends Sale { day: string; time: string; /** "2026-12-26 20:58": what a spreadsheet and a register sort by. */ sort: string; copies: number }
/** A line as a page reads it. `entry`: the last of its copies in the case, for Undo. 0 when that case is gone. */
export interface SoldLine { entry: number; day: string; time: string; title: string; about: string; copies: number; status: "sold" | "traded"; by: string; booth: string; sku: string; /** What came for it. */ came: string; /** It came in by hand: what becomes of it is asked in the case. */ asks: boolean }

/** At which of a vendor's tables a card was: the one its entry says, or all that they wrote as their booth. */
const tableOf = (s: Sale): string => s.booth.trim();
const severalTables = (booth: string): boolean => tablesOf(booth).length > 0;

/** Marked in this case. One marked at another show, which only follows here, is on that show's list. Of a card nobody else has: "own data only" is the vendor's id in both halves. */
function salesAt(userId: number, showId: number): Sale[] {
  const card = "c.id AS id, COALESCE(c.copy_of, c.id) AS line, c.name, c.variant, c.set_name, c.card_number, c.grader, c.grade, c.condition";
  return getDb().prepare(
    `SELECT ${card}, sc.id AS entry, sc.status AS status, CASE WHEN sc.gone_at <> '' THEN sc.gone_at ELSE sc.updated_at END AS at, COALESCE(h.name, v.name) AS by, ${CARD_BOOTH} AS booth
     FROM show_vendors sv JOIN users v ON v.id = sv.user_id JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id LEFT JOIN users h ON h.id = sc.gone_by
     WHERE sv.show_id = ? AND sv.user_id = ? AND sc.status IN ('sold','traded')
       AND (sc.gone_at <> '' OR NOT EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = c.id AND o.gone_at <> '') AND NOT EXISTS (SELECT 1 FROM sales_kept o WHERE o.card_id = c.id AND o.marked = 1))
     UNION ALL
     SELECT ${card}, 0, k.status, k.at, COALESCE(h.name, v.name), k.booth
     FROM cards c JOIN users v ON v.id = c.owner_id JOIN sales_kept k ON k.card_id = c.id LEFT JOIN users h ON h.id = k.by_id
     WHERE k.show_id = ? AND c.owner_id = ? AND c.quantity <= 1 AND k.marked = 1 AND NOT EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = c.id AND o.status IN ('sold','traded') AND o.gone_at <> '')`,
  ).all(showId, userId, showId, userId) as Sale[];
}

/** Sold at a show whose case is not there any more: how many are on the list. */
export function salesKept(userId: number, showId: number): number {
  return salesAt(userId, showId).length;
}

/** One line for each card and minute, by time. `today`: the day it is at the show, null when it is over or they left. Null like soldCsv. */
function linesAt(userId: number, show: Show, at: Clock) {
  const reg = getDb().prepare(`SELECT booth FROM show_vendors WHERE show_id = ? AND user_id = ? AND removed_at NOT LIKE '${LEFT_MARK}%'`).get(show.id, userId) as { booth: string } | undefined;
  const sales = salesAt(userId, show.id);
  if (!reg && !sales.length) return null;
  const lines = new Map<string, Line>();
  for (const s of sales.sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id)) {
    const day = showToday(show.timezone, s.at), min = minuteAt(show, s.at);
    const time = clockText(min), sort = `${day} ${timeValue(min)}`;
    // Two copies in the same minute are one line that says 2.
    const key = JSON.stringify([s.line, day, time, s.status, s.by, tableOf(s)]), had = lines.get(key);
    if (had) { had.copies++; had.entry = s.entry; } else lines.set(key, { ...s, day, time, sort, copies: 1 });
  }
  return { rows: [...lines.values()], here: sales.filter((s) => s.entry).length, today: reg && showPhase(show, at) !== "past" ? showToday(show.timezone, at) : null, booth: reg?.booth ?? "" };
}
const severalIn = (rows: readonly Line[], booth: string) => severalTables(booth) || rows.some((r) => severalTables(r.booth)) || new Set(rows.map(tableOf).filter(Boolean)).size > 1;
const conditionOf = (r: Sale) => [r.grader, r.grade].filter(Boolean).join(" ") || r.condition;

/** The same list for the page, the last sale first, and of every day. Null when there is none for them. */
export function soldLines(userId: number, show: Show, at: Clock = new Date()): { lines: SoldLine[]; today: string | null; /** In the case, and marked at another show: on that one's list. */ elsewhere: number } | null {
  const l = linesAt(userId, show, at);
  if (!l) return null;
  const skus = shopMarksOf(userId, l.rows.map((r) => r.id)), several = severalIn(l.rows, l.booth), went = l.rows.filter((r) => r.status === "traded").map((r) => r.id), came = tradedFor(userId, went), hand = cameFor(userId, went);
  const gone = getDb().prepare("SELECT COUNT(*) AS n FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ? AND sv.user_id = ? AND sc.status IN ('sold','traded')").get(show.id, userId) as { n: number };
  return { today: l.today, elsewhere: gone.n - l.here, lines: l.rows.reverse().map((r) => ({
    entry: r.entry, day: r.day, time: r.time, title: [r.name, r.variant].filter(Boolean).join(", "), about: [r.set_name, r.card_number && `#${r.card_number.replace(/^#/, "")}`, conditionOf(r)].filter(Boolean).join(" · "),
    copies: r.copies, status: r.status, by: r.by, booth: several ? tableOf(r) : "", sku: skus.get(r.id)?.sku ?? "", came: came.get(r.id) ?? "", asks: hand.has(r.id),
  })) };
}
/** "23", or "23, traded: 2": copies. */
export const soldCount = (lines: readonly Pick<SoldLine, "copies" | "status">[]): string => {
  const n = (s: string) => lines.reduce((sum, l) => sum + (l.status === s ? l.copies : 0), 0), traded = n("traded");
  return `${n("sold").toLocaleString("en-US")}${traded ? `, traded: ${traded.toLocaleString("en-US")}` : ""}`;
};
/** What "Sold today" says on other pages. "" when the show does not run, or nothing went today. */
export function soldToday(userId: number, show: Show, at: Clock = new Date()): string {
  const l = linesAt(userId, show, at), now = l?.today ? l.rows.filter((r) => r.day === l.today) : [];
  return now.length ? soldCount(now) : "";
}

/** Null when nothing was ever sold there and they have no table: then there is no list for them. While the show runs it is today's, and afterwards all of it. */
export function soldCsv(userId: number, show: Show, at: Clock = new Date()): string | null {
  const l = linesAt(userId, show, at);
  if (!l) return null;
  const rows = l.rows.filter((r) => !l.today || r.day === l.today), skus = shopMarksOf(userId, rows.map((r) => r.id)), skuOf = (r: Sale) => skus.get(r.id)?.sku ?? "", several = severalIn(rows, l.booth);
  const columns: [heading: string, value: (r: Line) => string | number][] = [
    ["Date", (r) => r.day], ["Time", (r) => r.time], ["Card", (r) => [r.name, r.variant].filter(Boolean).join(", ")], ["Set", (r) => r.set_name], ["Number", (r) => r.card_number],
    ["Grade or condition", conditionOf], ["Copies", (r) => r.copies], ["Sold or traded", (r) => (r.status === "sold" ? "Sold" : "Traded")], ["Marked by", (r) => r.by],
  ];
  const came = tradedFor(userId, rows.filter((r) => r.status === "traded").map((r) => r.id));
  if (came.size) columns.push(["Came in", (r) => (r.status === "traded" ? came.get(r.id) ?? "" : "")]);
  if (several) columns.push(["Booth", tableOf]);
  if (rows.some(skuOf)) columns.push(["SKU", skuOf]);
  columns.push(["Date and time to sort by", (r) => r.sort]);
  const total = (words: string, of: readonly Line[]) => columns.map(([h]) => (h === "Card" ? words : h === "Copies" ? of.reduce((n, r) => n + r.copies, 0) : ""));
  const tables = [...new Set(rows.map(tableOf))].sort();
  const totals = [...(several && tables.length > 1 ? tables.map((t) => total(`Copies, booth ${t || "without a number"}`, rows.filter((r) => tableOf(r) === t))) : []), total("Copies in all", rows)];
  const csv = [columns.map(([h]) => h), ...rows.map((r) => columns.map(([, value]) => value(r))), columns.map(() => ""), ...totals].map((l) => l.map(csvCell).join(","));
  // The mark in front tells Excel that this is UTF-8.
  return `\uFEFF${csv.join("\r\n")}\r\n`;
}
