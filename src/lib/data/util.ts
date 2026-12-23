import { getDb } from "@/lib/db";
import type { CardLocation, CardSource, Intent, ShowCardStatus } from "@/lib/types";
import { ValidationError } from "./errors";

export const INTENTS: readonly Intent[] = ["for_sale", "for_trade", "sale_or_trade", "pc"];
export const SOURCES: readonly CardSource[] = ["manual", "collectr", "alt", "cardladder", "rarecandy", "generic"];
export const LOCATIONS: readonly CardLocation[] = ["on_floor", "behind_case", "off_site"];
export const SHOW_CARD_STATUSES: readonly ShowCardStatus[] = ["available", "reserved", "sold", "traded"];

/** ISO-8601 UTC timestamp, same shape as the schema defaults. */
export function nowIso(): string {
  return new Date().toISOString();
}

export { todayIso } from "@/lib/format";

export function tx<T>(fn: () => T): T {
  return getDb().transaction(fn)();
}

export function assertOneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new ValidationError(`Invalid ${label}`);
  }
  return value as T;
}

/** Unique positive integer ids from arbitrary input. */
export function cleanIds(ids: readonly number[]): number[] {
  return [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => "?").join(",");
}

/** Split a free text query into lowercase search tokens ("Charizard #4/102 PSA-9" -> charizard, 4, 102, psa, 9). */
export function tokenize(q: string | null | undefined): string[] {
  if (!q) return [];
  const tokens = q
    .toLowerCase()
    .replace(/[#/\-,()"]+/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
  return [...new Set(tokens)].slice(0, 10);
}

/**
 * SQL text haystack for a cards row aliased `alias`: every searchable field, lowercased,
 * space separated and space padded so tokens can be matched on word boundaries.
 * Includes grader+grade joined ("psa10") so both "psa 10" and "psa10" match.
 */
export function cardHaystack(alias = "c"): string {
  const a = alias;
  const raw =
    `${a}.name || ' ' || ${a}.set_name || ' ' || ${a}.card_number || ' ' || ${a}.variant || ' ' || ` +
    `${a}.grader || ' ' || ${a}.grade || ' ' || ${a}.grader || ${a}.grade || ' ' || ${a}.category || ' ' || ` +
    `coalesce(${a}.year, '') || ' ' || ${a}.condition || ' ' || ${a}.cert_number`;
  return `(' ' || replace(replace(replace(lower(${raw}), '#', ''), '/', ' '), '-', ' ') || ' ')`;
}

function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/**
 * WHERE fragments requiring every token to match the card haystack.
 * Words match by prefix ("char" finds Charizard); pure numbers must match a whole word
 * so "9" finds grade 9 but not 1999 or #95.
 */
export function tokenClauses(q: string | null | undefined, alias = "c"): { sql: string[]; params: string[] } {
  const hay = cardHaystack(alias);
  const sql: string[] = [];
  const params: string[] = [];
  for (const t of tokenize(q)) {
    sql.push(`${hay} LIKE ? ESCAPE '\\'`);
    params.push(/^\d+(\.\d+)?$/.test(t) ? `% ${likeEscape(t)} %` : `% ${likeEscape(t)}%`);
  }
  return { sql, params };
}

export function clampLimit(limit: number | undefined, dflt: number, max = 500): number {
  if (limit === undefined || !Number.isFinite(limit)) return dflt;
  return Math.max(1, Math.min(max, Math.floor(limit)));
}
export function clampOffset(offset: number | undefined): number {
  if (offset === undefined || !Number.isFinite(offset)) return 0;
  return Math.max(0, Math.floor(offset));
}

/** A sold or traded card can no longer be held: decline every open request on it (optionally keeping one). */
export function closeOpenReservations(showCardIds: readonly number[], exceptReservationId = 0): void {
  if (!showCardIds.length) return;
  getDb()
    .prepare(
      `UPDATE reservations SET status = 'declined', updated_at = ?
       WHERE status IN ('pending','confirmed') AND id != ? AND show_card_id IN (${showCardIds.map(() => "?").join(",")})`,
    )
    .run(nowIso(), exceptReservationId, ...showCardIds);
}
