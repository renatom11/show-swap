import type { ImportedCard, ImportResult } from "./types";
import { mapColumns, normalizeHeader, type Aliases, type Field } from "./columns";
import {
  clean, gradeFromTitle, normalizeKeyPart, parseBool, parseCategory, parseCondition, parseGrade, parseIntent,
  parseMoney, parseQuantity, parseYear, stableHash,
} from "./normalize";

type Row = Record<string, string>;

export interface ParseOptions {
  /** Platform-specific column names; each field given here replaces the shared synonym list. */
  aliases?: Aliases;
  /** Look for "PSA 10" and a year in the card title when there is no such column. */
  readTitle?: boolean;
  /** Last word on a row: adjust the card, or return a reason to skip the row. */
  refine?(card: ImportedCard, row: Row): string | void;
}

// Spreadsheet row numbers, recorded by the CSV reader so warnings stay right when blank lines were dropped.
const rowNumbers = new WeakMap<Row, number>();
export const setRowNumber = (row: Row, n: number) => void rowNumbers.set(row, n);

/**
 * Cert number first (one physical slab). Platform ids usually name the card, not the copy, so
 * variant and grade stay in the key: a PSA 9 and a PSA 10 of one card must not overwrite each other.
 * Without either, a raw card's condition is part of the key, so an NM and an LP copy keep their own keys
 * whatever the row order and whichever of them is in the file.
 */
export function dedupeKey(c: Omit<ImportedCard, "dedupe_key">): string {
  if (c.cert_number) return `cert:${normalizeKeyPart(c.cert_number)}`;
  const tail = [c.variant, c.grader, c.grade];
  const parts = c.external_id
    ? ["id", c.external_id, ...tail]
    : ["card", c.name, `${c.year ?? ""} ${c.set_name}`, c.card_number, ...tail, c.grader || c.grade ? "" : c.condition];
  return `${parts[0]}:${stableHash(parts.map(normalizeKeyPart).join("|"))}`;
}

export function parseRows(rows: Row[], options: ParseOptions = {}): Omit<ImportResult, "source"> {
  const warnings: string[] = [];
  const cards: ImportedCard[] = [];
  if (rows.length === 0) return { cards, warnings: ["The file has no card rows."] };

  const headers = Object.keys(rows[0]);
  const columns = mapColumns(headers, options.aliases);
  if (!columns.name) {
    return { cards, warnings: [`No card name column found. Columns in this file: ${headers.join(", ")}`] };
  }

  const copies = new Map<string, number>(); // dedupe key -> how many cards in this file share it
  const seen = new Map<string, ImportedCard>(); // the same plus intent, condition and what the card is called

  rows.forEach((row, i) => {
    const label = `Row ${rowNumbers.get(row) ?? i + 2}`;
    const all = (f: Field) => (columns[f] ?? []).map((h) => clean(row[h])).filter(Boolean);
    const get = (f: Field) => all(f)[0] ?? "";
    const money = (f: Field) => all(f).map(parseMoney).find((m) => m !== null) ?? null;

    const name = get("name");
    if (!name) return void warnings.push(`${label} skipped: no card name`);
    if (parseBool(get("watchlist"))) return void warnings.push(`${label} skipped: ${name} is on a watchlist, not owned`);
    // A sold column holds a yes/no, a price or a date; "no" and "$0.00" mean unsold.
    const isSold = all("sold").some((v) => parseBool(v) ?? (parseMoney(v) !== null || /[1-9]/.test(v)));
    if (isSold || /^sold$/i.test(get("status"))) return void warnings.push(`${label} skipped: ${name} is marked as sold`);

    let quantity = parseQuantity(get("quantity"));
    if (quantity === null) {
      warnings.push(`${label}: could not read quantity "${get("quantity")}" for ${name}, using 1`);
      quantity = 1;
    }
    if (quantity < 1) return void warnings.push(`${label} skipped: ${name} has quantity ${quantity}`);

    // Some exports put "PSA 10" in the condition column rather than a grade column.
    let grading = parseGrade(get("grade"), get("grader"));
    if (!grading.grade) {
      const fromCondition = parseGrade(get("condition"), grading.grader);
      if (fromCondition.grader && fromCondition.grade) grading = fromCondition;
    }
    if (options.readTitle && !grading.grader && !grading.grade) grading = gradeFromTitle(name);

    let cert = get("cert").replace(/^['#\s]+/, "").replace(/\.0+$/, "");
    if (/^\d(\.\d+)?e\+?\d+$/i.test(cert)) {
      warnings.push(`${label}: the cert number for ${name} was rounded by a spreadsheet app (${cert}) and was left out`);
      cert = "";
    }

    // The length check comes first: the pattern is slow on very long digit runs.
    // "Yes", "pending" or a print run is not a cert; using one as an identity would merge different cards.
    if (cert.length < 5 || cert.length > 40 || !/^[a-z\d-]*\d[a-z\d-]*$/i.test(cert)) cert = "";

    const setName = get("set");
    const image = get("image");
    const variant = get("variant");
    const forSale = parseBool(get("forSale")), forTrade = parseBool(get("forTrade")), pc = parseBool(get("pc"));
    const intent = pc ? "pc"
      : forSale && forTrade ? "sale_or_trade"
      : forSale ? "for_sale"
      : forTrade ? "for_trade"
      : forSale === false ? "pc"
      : parseIntent(get("intent"));

    const card: ImportedCard = {
      name,
      category: parseCategory(get("category")),
      set_name: setName,
      card_number: get("number").replace(/^['#\s]+/, ""),
      year: parseYear(get("year")) ?? parseYear(setName) ?? (options.readTitle ? parseYear(name) : null),
      variant: /^(normal|base|none|false|no)$/i.test(variant) ? "" : variant,
      condition: grading.grader || grading.grade ? "" : parseCondition(get("condition")),
      ...grading,
      cert_number: cert,
      quantity,
      market_cents: money("market"),
      image_url: /^https?:\/\//i.test(image) ? image : "",
      notes: get("notes"),
      ...(intent ? { intent } : {}),
      external_id: get("externalId"),
      dedupe_key: "",
    };
    const skip = options.refine?.(card, row);
    if (skip) return void warnings.push(`${label} skipped: ${name} ${skip}`);

    if (card.market_cents === null) {
      const unread = all("market").find((v) => /[1-9]/.test(v));
      if (unread) warnings.push(`${label}: could not read the value "${unread.slice(0, 40)}" for ${name}, so it has no market value`);
    }

    // Two rows can share a key (same card in two portfolios). Never lose one.
    const base = dedupeKey(card);
    const n = (copies.get(base) ?? 0) + 1;
    if (n > 1 && card.cert_number) {
      return void warnings.push(`${label} skipped: cert ${card.cert_number} (${name}) is already in this file`);
    }
    // The name is in it because a platform's id can stand for more than one card.
    const identity = [base, card.intent, card.condition, ...[card.name, card.set_name, card.card_number].map(normalizeKeyPart)].join("|");
    const other = seen.get(identity);
    if (other) {
      other.quantity += card.quantity;
      other.market_cents ??= card.market_cents;
      return void warnings.push(`${label}: ${name} matches an earlier row, quantities were added together`);
    }
    card.dedupe_key = n === 1 ? base : `${base}#${n}`;
    copies.set(base, n);
    seen.set(identity, card);
    cards.push(card);
  });
  return { cards, warnings };
}

/** Adds up the weight of every signature header present, capped at 1. Keys are normalized headers. */
export function scoreHeaders(headers: string[], weights: Record<string, number>): number {
  const present = new Set(headers.map(normalizeHeader));
  return Math.min(1, Object.entries(weights).reduce((sum, [h, w]) => sum + (present.has(h) ? w : 0), 0));
}
