// "Download my cards": the whole collection as a spreadsheet that the import page reads back (src/lib/importers/generic.ts).
import { getDb } from "@/lib/db";
import type { Card, Intent } from "@/lib/types";
import { HANDED } from "./handed";
import { shopMarksOf } from "./shop-marks";

const INTENT_WORDS: Record<Intent, string> = { for_sale: "For sale", for_trade: "For trade", sale_or_trade: "For sale or trade", pc: "Personal collection" };
const COLUMNS: [heading: string, value: (c: Card & { file_note: string }) => string | number | null][] = [
  ["Name", (c) => c.name], ["Category", (c) => c.category], ["Set", (c) => c.set_name], ["Card Number", (c) => c.card_number], ["Year", (c) => c.year],
  ["Variant", (c) => c.variant], ["Condition", (c) => c.condition], ["Grader", (c) => c.grader], ["Grade", (c) => c.grade], ["Cert Number", (c) => c.cert_number],
  ["Quantity", (c) => c.quantity], ["Market Value (from your file)", (c) => (c.market_cents === null ? "" : (c.market_cents / 100).toFixed(2))], ["Intent", (c) => INTENT_WORDS[c.intent]],
  ["Notes", (c) => c.notes], ["Image URL", (c) => c.image_url], ["External ID", (c) => c.external_id],
  ["Private note", (c) => c.file_note],
];

/** A text that starts like a formula gets a ' in front, so that a spreadsheet app shows it and does not run it. The import takes it off again (clean). */
export function csvCell(value: string | number | null): string {
  const s = String(value ?? "");
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]|^\s|\s$/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Only ever the person's own cards, all of them, by name. Cards they handed over belong to somebody else now. Works for a paused account. */
export function cardsCsv(userId: number): string {
  const cards = getDb().prepare(`SELECT c.*, COALESCE((SELECT n.note FROM file_notes n WHERE n.card_id = c.id), '') AS file_note FROM cards c WHERE c.owner_id = ? AND NOT ${HANDED("c")} ORDER BY c.name COLLATE NOCASE, c.set_name COLLATE NOCASE, c.id`).all(userId) as (Card & { file_note: string })[];
  // Only for somebody whose own file had them.
  const marks = shopMarksOf(userId, cards.map((c) => c.id)), columns: typeof COLUMNS = marks.size ? [...COLUMNS, ["SKU", (c) => marks.get(c.id)?.sku ?? ""], ["Location", (c) => marks.get(c.id)?.place ?? ""]] : COLUMNS;
  const lines = [columns.map(([h]) => h), ...cards.map((c) => columns.map(([, value]) => csvCell(value(c))))].map((l) => l.join(","));
  // The mark in front tells Excel that this is UTF-8.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
