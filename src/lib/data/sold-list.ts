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
  show_id: number | null; /** "Sold or gone": so many at once (./gone.ts). */ gone_qty: number;
  id: number; entry: number; line: number; name: string; variant: string; set_name: string; card_number: string; grader: string; grade: string; condition: string;
  status: "sold" | "traded"; at: string; by: string; booth: string;
}
interface Line extends Sale { day: string; time: string; /** "2026-12-26 20:58": what a spreadsheet and a register sort by. */ sort: string; copies: number }
/** A line as a page reads it. `entry`: the last of its copies in the case, for Undo. 0 when that case is gone. */
export interface SoldLine { entry: number; day: string; time: string; title: string; about: string; copies: number; status: "sold" | "traded"; by: string; booth: string; sku: string; /** What came for it. */ came: string; /** It came in by hand: what becomes of it is asked in the case. */ asks: boolean }

/** At which of a vendor's tables a card was: the one its entry says, or all that they wrote as their booth. */
const tableOf = (s: Sale): string => s.booth.trim();
const severalTables = (booth: string): boolean => tablesOf(booth).length > 0;

/** Marked in this case, or with null in any and in none. One marked at another show, which only follows here, is on that show's list. Of a card nobody else has: "own data only" is the vendor's id in both halves. */
function salesAt(userId: number, showId: number | null): Sale[] {
  const at = showId === null ? [] : [showId];
  const card = "c.id AS id, COALESCE(c.copy_of, c.id) AS line, c.name, c.variant, c.set_name, c.card_number, c.grader, c.grade, c.condition, c.gone_qty";
  return getDb().prepare(
    `SELECT ${card}, sv.show_id AS show_id, sc.id AS entry, sc.status AS status, CASE WHEN sc.gone_at <> '' THEN sc.gone_at ELSE sc.updated_at END AS at, COALESCE(h.name, v.name) AS by, ${CARD_BOOTH} AS booth
     FROM show_vendors sv JOIN users v ON v.id = sv.user_id JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id LEFT JOIN users h ON h.id = sc.gone_by
     WHERE ${showId === null ? "" : "sv.show_id = ? AND "}sv.user_id = ? AND sc.status IN ('sold','traded')
       AND (sc.gone_at <> '' OR NOT EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = c.id AND o.gone_at <> '') AND NOT EXISTS (SELECT 1 FROM sales_kept o WHERE o.card_id = c.id AND o.marked = 1))
     UNION ALL
     SELECT ${card}, k.show_id, 0, k.status, k.at, COALESCE(h.name, v.name), k.booth
     FROM cards c JOIN users v ON v.id = c.owner_id JOIN sales_kept k ON k.card_id = c.id LEFT JOIN users h ON h.id = k.by_id
     WHERE ${showId === null ? "" : "k.show_id = ? AND "}c.owner_id = ? AND c.quantity <= 1 AND k.marked = 1 AND NOT EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = c.id AND o.status IN ('sold','traded') AND o.gone_at <> '')`,
  ).all(...at, userId, ...at, userId) as Sale[];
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
const titleOf = (r: Sale) => [r.name, r.variant].filter(Boolean).join(", ");
const aboutOf = (r: Sale) => [r.set_name, r.card_number && `#${r.card_number.replace(/^#/, "")}`, conditionOf(r)].filter(Boolean).join(" · ");
const conditionOf = (r: Sale) => [r.grader, r.grade].filter(Boolean).join(" ") || r.condition;

/** The same list for the page, the last sale first, and of every day. Null when there is none for them. */
export function soldLines(userId: number, show: Show, at: Clock = new Date()): { lines: SoldLine[]; today: string | null; /** In the case, and marked at another show: on that one's list. */ elsewhere: number } | null {
  const l = linesAt(userId, show, at);
  if (!l) return null;
  const skus = shopMarksOf(userId, l.rows.map((r) => r.id)), several = severalIn(l.rows, l.booth), went = l.rows.filter((r) => r.status === "traded").map((r) => r.id), came = tradedFor(userId, went), hand = cameFor(userId, went);
  const gone = getDb().prepare("SELECT COUNT(*) AS n FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ? AND sv.user_id = ? AND sc.status IN ('sold','traded')").get(show.id, userId) as { n: number };
  return { today: l.today, elsewhere: gone.n - l.here, lines: l.rows.reverse().map((r) => ({
    entry: r.entry, day: r.day, time: r.time, title: titleOf(r), about: aboutOf(r),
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

// The mark in front tells Excel that this is UTF-8.
const asFile = (lines: readonly string[]) => `\uFEFF${lines.join("\r\n")}\r\n`;
/** Null when nothing was ever sold there and they have no table: then there is no list for them. While the show runs it is today's, and afterwards all of it. */
export function soldCsv(userId: number, show: Show, at: Clock = new Date()): string | null {
  const l = linesAt(userId, show, at);
  if (!l) return null;
  const rows = l.rows.filter((r) => !l.today || r.day === l.today), skus = shopMarksOf(userId, rows.map((r) => r.id)), skuOf = (r: Sale) => skus.get(r.id)?.sku ?? "", several = severalIn(rows, l.booth);
  const columns: [heading: string, value: (r: Line) => string | number][] = [
    ["Date", (r) => r.day], ["Time", (r) => r.time], ["Card", titleOf], ["Set", (r) => r.set_name], ["Number", (r) => r.card_number],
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
  return asFile(csv);
}

// What went, all shows (judge 12, C3): the same sales by month, and each under the show where it was marked. No amount and no place for one.
type How = "sold" | "traded" | "gone";
export interface WentLine { day: string; title: string; about: string; how: How; copies: number }
/** Copies. `gone`: "Sold or gone", which nobody knows more about. */
export type WentCount = Record<How, number>;
/** `show` null: between two shows, or its show has been deleted. */
export interface WentAt extends WentCount { show: { slug: string; name: string; open: boolean } | null; lines: WentLine[] }
export interface WentMonth extends WentCount { /** "2027-01" */ month: string; shows: number; at: WentAt[] }
type Where = Pick<Show, "id" | "slug" | "name" | "timezone"> & { removed_at: string };
const HOW: Record<How, string> = { sold: "Sold", traded: "Traded", gone: "Sold or gone" };
const count = (lines: readonly WentLine[]): WentCount => ({ sold: 0, traded: 0, gone: 0, ...Object.fromEntries((["sold", "traded", "gone"] as const).map((h) => [h, lines.reduce((n, l) => n + (l.how === h ? l.copies : 0), 0)])) });

/** The last month first, in it the last show first, and there the last sale first. */
export function wentByMonth(userId: number): WentMonth[] {
  const sales = salesAt(userId, null).sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);
  if (!sales.length) return [];
  const db = getDb(), shows = new Map((db.prepare("SELECT id, slug, name, timezone, removed_at FROM shows WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify([...new Set(sales.map((s) => s.show_id))])) as Where[]).map((s) => [s.id, s]));
  // The clock of their last show, for what was sold at home.
  const home = (db.prepare("SELECT s.timezone FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? ORDER BY s.starts_on DESC, s.id DESC LIMIT 1").get(userId) as { timezone: string } | undefined)?.timezone ?? "America/New_York";
  const seen = new Set<number>(), lines = new Map<string, WentLine & { show: Where | null }>();
  for (const s of sales) {
    // Marked in two cases before it was written down where: once is enough.
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const show = shows.get(s.show_id ?? 0) ?? null, day = showToday(show?.timezone ?? home, s.at), how: How = s.gone_qty ? "gone" : s.status, copies = Math.max(1, s.gone_qty);
    const key = JSON.stringify([show?.id, day, s.line, how]), had = lines.get(key);
    if (had) had.copies += copies; else lines.set(key, { day, title: titleOf(s), about: aboutOf(s), how, copies, show });
  }
  const all = [...lines.values()].reverse();
  return [...Map.groupBy(all, (l) => l.day.slice(0, 7))].sort(([a], [b]) => b.localeCompare(a)).map(([month, of]) => {
    const at = [...Map.groupBy(of, (l) => l.show)].sort(([a], [b]) => Number(!a) - Number(!b)).map(([show, ls]): WentAt => ({
      show: show && { slug: show.slug, name: show.name, open: !show.removed_at }, ...count(ls), lines: ls.map(({ show: _, ...l }) => { void _; return l; }).sort((a, b) => b.day.localeCompare(a.day)),
    }));
    return { month, shows: at.filter((a) => a.show).length, ...count(of), at };
  });
}
/** "7 sold, 1 traded". */
export const wentCount = (n: WentCount): string => (["sold", "traded", "gone"] as const).flatMap((h) => (n[h] ? [`${n[h].toLocaleString("en-US")} ${HOW[h].toLowerCase()}`] : [])).join(", ");

/** Whether there are sales at two shows, for the link on My table. One show has its own list. */
export function wentAtTwo(userId: number): boolean {
  const db = getDb();
  const now = (db.prepare(
    `SELECT DISTINCT sv.show_id AS id FROM show_vendors sv CROSS JOIN show_cards sc ON sc.show_vendor_id = sv.id AND sc.status IN ('sold','traded')
     WHERE sv.user_id = ? AND (sc.gone_at <> '' OR NOT EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = sc.card_id AND o.status IN ('sold','traded') AND o.gone_at <> '') AND NOT EXISTS (SELECT 1 FROM sales_kept o WHERE o.card_id = sc.card_id AND o.marked = 1)) LIMIT 2`,
  ).all(userId) as { id: number }[]).map((r) => r.id);
  if (now.length > 1) return true;
  // Taken out of the case since, or they left that show: few, on the whole site, next to the cards of one vendor.
  const kept = db.prepare("SELECT DISTINCT k.show_id AS id FROM sales_kept k CROSS JOIN cards c ON c.id = k.card_id WHERE k.show_id > 0 AND k.marked = 1 AND c.owner_id = ? AND c.quantity <= 1").all(userId) as { id: number }[];
  return new Set([...now, ...kept.map((r) => r.id)]).size > 1;
}

/** `month` "2027-01", or all of them. Null when there is nothing. */
export function wentCsv(userId: number, month: string | null): string | null {
  const months = wentByMonth(userId).filter((m) => !month || m.month === month);
  if (!months.length) return null;
  const rows = months.flatMap((m) => m.at.flatMap((a) => a.lines.map((l) => [l.day, a.show?.name ?? "", [l.title, l.about].filter(Boolean).join(" · "), HOW[l.how], l.copies]))).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return asFile([["Date", "Show", "Card", "Sold or traded", "Copies"], ...rows].map((r) => r.map(csvCell).join(",")));
}
