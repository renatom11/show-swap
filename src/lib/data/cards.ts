import { copyHanded, countedOut, filed, holdsFor, soldCopies, standAlone } from "./copies";
import { getDb } from "@/lib/db";
import { nextNumber } from "@/lib/db/numbers";
import type { ImportedCard } from "@/lib/importers/types";
import type { Card, CardSource, Intent } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { assertHome } from "./given-back";
import { HANDED, HANDED_MESSAGE, MARKED_GONE, handedKeys, isHandedOver, isSoldCopy, stillTheirs, type LeftOut, SOME_LEFT, STILL_HERE } from "./handed";
import { sportIn } from "@/lib/tables/line";
import { asPrinted } from "@/lib/search/match";
import { isSport } from "@/lib/boxes/sets";
import { isOnly, surnameIn } from "@/lib/search/surname";
import { matchImport, rowsByKey } from "./import-match";
import { fileListsOf, type FileList } from "./file-lists";
import { countsIn, noneLeft, soldWords, type SalesSaid, type Uncounted } from "./import-counts";
import { cardsByNote, noteKeeper } from "./file-notes";
import { NO_PRICES, namesPrice } from "@/lib/sell/kinds";
import { holdsAcross } from "./same-day";
import { cardsByPlace, cardsBySku, markKeeper } from "./shop-marks";
import { followPlaces } from "./which-table";
import { slabKey } from "@/lib/scan/missing";
import { settleMissing } from "./missing-settle";
import { noteDeleted } from "./case-out";
import { leavingCollection } from "./leaving";
import { offSellLists } from "./selling";
import { settleLoopsOf } from "./loop-settle";
import { categoryOf } from "@/lib/sets/kind";
import { INTENTS, SOURCES, assertOneOf, cardIndexer, chunks, clampLimit, clampOffset, cleanIds, indexCard, nowIso, placeholders, showTodaySql, tokenClauses, tx } from "./util";
import { assertNotLent, lentIntent, lentLocked } from "./lent-settle";
import { assertActive } from "./standing";
import { dropPhotos } from "./taken-photos";

export interface CardFilters {
  /** Tokenized search, same rules as searchShow. */
  q?: string;
  intent?: Intent;
  source?: CardSource;
  /** Only cards in this list (the list must belong to the same user). */
  listId?: number;
  /** Only cards that can be added to the user's own case for this show: not in it yet, and not sold or traded in another one. */
  notAtShow?: number;
  /** Only cards that are in the user's own case for this show, and still there. */
  inShow?: number;
  /** Only cards that are still here, or only those that are not (SOME_LEFT in ./handed.ts). */
  here?: boolean;
  went?: boolean;
  /** Only cards on one of the lists that imports leave, and not sold since (./file-lists.ts). What lies in a case at a show comes first. */
  only?: FileList;
  /** Only cards in a company's slab, whichever company. */
  graded?: boolean;
  limit?: number;  // default 500, max 2000
  offset?: number;
}

/** Fields a vendor can set by hand. Everything except `name` is optional. */
export interface CardInput {
  name: string;
  category?: string;
  set_name?: string;
  card_number?: string;
  year?: number | null;
  variant?: string;
  condition?: string;
  grader?: string;
  grade?: string;
  cert_number?: string;
  quantity?: number;
  market_cents?: number | null;
  image_url?: string;
  notes?: string;
  intent?: Intent;
}

const TEXT_FIELDS = [
  "name", "category", "set_name", "card_number", "variant", "condition", "grader", "grade", "cert_number", "image_url", "notes",
] as const;

function centsOrNull(v: number | null | undefined, label: string): number | null {
  if (v === null || v === undefined) return null;
  if (!Number.isFinite(v) || v < 0) throw new ValidationError(`${label} must be zero or more`);
  return Math.round(v);
}
function yearOrNull(v: number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  if (!Number.isInteger(v) || v < 1800 || v > 2200) throw new ValidationError("Year looks wrong");
  return v;
}
function quantity(v: number | undefined): number {
  if (v === undefined) return 1;
  if (!Number.isInteger(v) || v < 0) throw new ValidationError("Quantity must be a whole number");
  return v;
}

type Named = Pick<Card, "id" | "name" | "category" | "set_name">;
/** Cards that say "Clemente" and no more, for "roberto clemente" (src/lib/search/surname.ts). `read`: the caller's cards with these words. */
export function onlyCalled<T extends Named>(name: NonNullable<ReturnType<typeof surnameIn>>, read: (sql: string, params: string[]) => T[]): T[] {
  const t = tokenClauses(name.rest, "c");
  return t.params.length ? read(`${t.sql.join(" AND ")} AND (LENGTH(c.name) < ${name.surname.length + 6} OR c.name LIKE '%(%' OR c.name LIKE '%[%' OR c.name LIKE '% - %')`, t.params).filter((c) => isOnly(c, name.surname)) : [];
}
export function cardsBySurname(userId: number, q: string | null | undefined): number[] {
  const name = surnameIn(q ?? "", [], true);
  return name ? onlyCalled(name, (sql, params) => getDb().prepare(`SELECT c.id, c.name, c.category, c.set_name FROM cards c WHERE c.owner_id = ? AND ${sql}`).all(userId, ...params) as Named[]).map((c) => c.id) : [];
}
function whereFor(userId: number, f: CardFilters): { where: string; params: (string | number)[]; /** Found only by a note of their own: they come last. */ noted?: string; /** "Griffey 89" as a number: those come first. */ number?: ReturnType<typeof tokenClauses> } {
  const where = ["c.owner_id = ?", `NOT ${HANDED("c")}`];
  const params: (string | number)[] = [userId];
  if (f.intent) { where.push("c.intent = ?"); params.push(assertOneOf(f.intent, INTENTS, "intent")); }
  if (f.source) { where.push("c.source = ?"); params.push(assertOneOf(f.source, SOURCES, "source")); }
  if (f.listId !== undefined) {
    where.push("c.id IN (SELECT lc.card_id FROM list_cards lc JOIN lists l ON l.id = lc.list_id WHERE l.id = ? AND l.owner_id = ?)");
    params.push(f.listId, userId);
  }
  if (f.notAtShow !== undefined) {
    where.push("c.id NOT IN (SELECT sc.card_id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sv.user_id = ?)");
    params.push(f.notAtShow, userId);
  }
  if (f.inShow !== undefined) {
    where.push("c.id IN (SELECT sc.card_id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sv.user_id = ? AND sc.status IN ('available','reserved'))");
    params.push(f.inShow, userId);
  }
  // The id of a card that was deleted can be another's by now, one that was typed in.
  if (f.only) { where.push("c.source <> 'manual' AND c.id IN (SELECT value FROM json_each(?))"); params.push(JSON.stringify([...fileListsOf(userId)[f.only].keys()])); }
  if (f.notAtShow !== undefined || f.went || f.here || f.only) where.push(`${f.went ? "NOT " : ""}${SOME_LEFT("c")}`);
  if (f.graded) where.push("c.grader <> ''");
  // "bin 12" is what lies there and no card besides: it can all go into the case at once.
  const there = cardsByPlace(userId, f.q);
  if (there.length) { where.push("c.id IN (SELECT value FROM json_each(?))"); params.push(JSON.stringify(there)); return { where: where.join(" AND "), params }; }
  const number = asPrinted(f.q ?? ""), t = tokenClauses(f.q, "c"), noted = t.params.length ? cardsByNote(userId, f.q) : [], also = t.sql.length ? [...cardsBySku(userId, f.q), ...cardsBySurname(userId, f.q), ...noted] : [];
  if (also.length) { where.push(`((${t.sql.join(" AND ")}) OR c.id IN (SELECT value FROM json_each(?)))`); params.push(...t.params, JSON.stringify(also)); }
  else { where.push(...t.sql); params.push(...t.params); }
  return { where: where.join(" AND "), params, ...(noted.length && { noted: JSON.stringify(noted) }), ...(number && { number: tokenClauses(number, "c") }) };
}

/** SQL: card `c` lies in a case of its owner's at a show that is not over. Binds the day it is at each show. */
const IN_A_CASE = `EXISTS (SELECT 1 FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE sc.card_id = c.id AND sc.lent = 0
  AND sc.status IN ('available','reserved') AND s.ends_on >= (SELECT value FROM json_each(?) WHERE key = s.timezone))`;
/** The user's master inventory, name order. */
export function listMyCards(userId: number, filters: CardFilters = {}): Card[] {
  const { where, params, noted, number } = whereFor(userId, filters), first = `${filters.only ? `${IN_A_CASE} DESC, ` : ""}${noted ? "c.id IN (SELECT value FROM json_each(?)), " : ""}${number ? `${number.sql.join(" AND ")} DESC, ` : ""}`;
  if (filters.only) params.push(showTodaySql().params[0]);
  if (noted) params.push(noted);
  if (number) params.push(...number.params);
  return getDb()
    .prepare(`SELECT c.* FROM cards c WHERE ${where} ORDER BY ${first}c.name COLLATE NOCASE, c.set_name COLLATE NOCASE, c.id LIMIT ? OFFSET ?`)
    .all(...params, clampLimit(filters.limit, 500, 2000), clampOffset(filters.offset)) as Card[];
}

/** The ids of every card that matches, however many: for "select all", which reaches past the page. */
export function listMyCardIds(userId: number, filters: CardFilters = {}): number[] {
  const { where, params } = whereFor(userId, filters);
  return (getDb().prepare(`SELECT c.id FROM cards c WHERE ${where} ORDER BY c.id`).all(...params) as { id: number }[]).map((r) => r.id);
}

export function countMyCards(userId: number, filters: CardFilters = {}): number {
  const { where, params } = whereFor(userId, filters);
  return (getDb().prepare(`SELECT COUNT(*) AS n FROM cards c WHERE ${where}`).get(...params) as { n: number }).n;
}

/** `zero` of `gone`: nobody said that they were sold, there are just none left. */
export interface CardsHere { here: number; gone: number; zero: number }
const COUNTED = `COALESCE(SUM(${SOME_LEFT("c")}), 0) AS here, COALESCE(SUM(NOT ${SOME_LEFT("c")}), 0) AS gone, COALESCE(SUM(c.quantity < 1 AND NOT ${MARKED_GONE("c")}), 0) AS zero`;
/** Both numbers of "245 cards here, 6 sold or traded" for the cards that match, in one go through them. */
export function countHere(userId: number, filters: CardFilters = {}): CardsHere {
  const { where, params } = whereFor(userId, filters);
  return getDb().prepare(`SELECT ${COUNTED} FROM cards c WHERE ${where}`).get(...params) as CardsHere;
}
/** The same of everything they have, by where it came from. */
export function countHereBySource(userId: number): Partial<Record<CardSource, CardsHere>> {
  const rows = getDb().prepare(`SELECT c.source, ${COUNTED} FROM cards c WHERE c.owner_id = ? AND NOT ${HANDED("c")} GROUP BY c.source`).all(userId) as (CardsHere & { source: CardSource })[];
  return Object.fromEntries(rows.map(({ source, ...n }) => [source, n]));
}

/** Those of their cards that say neither a sport nor a game: "hockey" does not find them. */
export const countUnsaid = (userId: number): number => (getDb().prepare(`SELECT COUNT(*) AS n FROM cards c WHERE c.owner_id = ? AND c.category = '' AND ${STILL_HERE("c")}`).get(userId) as { n: number }).n;

/** Public read by id (cards are visible to anyone once in a case). Null when missing. */
export function getCard(cardId: number): Card | null {
  return (getDb().prepare("SELECT * FROM cards WHERE id = ?").get(cardId) as Card | undefined) ?? null;
}

/** Owner read: throws NotFoundError / NotAllowedError. */
export function getMyCard(userId: number, cardId: number): Card {
  const card = getCard(cardId);
  if (!card) throw new NotFoundError("Card not found");
  if (card.owner_id !== userId) throw new NotAllowedError("That card belongs to someone else");
  return card;
}

/** Throws NotAllowedError unless every id is a card owned by userId. Returns the cleaned ids. */
export function assertOwnsCards(userId: number, cardIds: readonly number[]): number[] {
  const ids = cleanIds(cardIds);
  if (ids.length === 0) return ids;
  const db = getDb();
  let owned = 0;
  for (const part of chunks(ids)) {
    owned += (
      db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE owner_id = ? AND id IN (${placeholders(part.length)})`).get(userId, ...part) as {
        n: number;
      }
    ).n;
  }
  if (owned !== ids.length) throw new NotAllowedError("Some of those cards are not yours");
  return ids;
}

/** Add a card by hand (source = 'manual'). */
export function createCard(userId: number, input: CardInput): Card {
  assertActive(userId);
  const name = (input.name ?? "").trim();
  if (!name) throw new ValidationError("Card name is required");
  if (input.notes && namesPrice(input.notes)) throw new ValidationError(NO_PRICES);
  const intent = input.intent ? assertOneOf(input.intent, INTENTS, "intent") : "for_sale";
  const info = getDb()
    .prepare(
      `INSERT INTO cards (id, owner_id, name, category, set_name, card_number, year, variant, condition, grader, grade, cert_number,
                          quantity, market_cents, image_url, notes, intent, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual')`,
    )
    .run(
      nextNumber("cards"), userId, name, categoryOf({ name, category: input.category ?? "", set_name: input.set_name ?? "" }), (input.set_name ?? "").trim(), (input.card_number ?? "").trim(),
      yearOrNull(input.year), (input.variant ?? "").trim(), (input.condition ?? "").trim(), (input.grader ?? "").trim(),
      (input.grade ?? "").trim(), (input.cert_number ?? "").trim(), quantity(input.quantity),
      centsOrNull(input.market_cents, "Market value"),
      (input.image_url ?? "").trim(), (input.notes ?? "").trim(), intent,
    );
  const id = Number(info.lastInsertRowid);
  indexCard(id);
  if (input.image_url) dropPhotos(userId);
  return getCard(id)!;
}

/** What a vendor has said yes to when the card is in their case (./lent.ts), and how many there are. */
const ON_THE_CARD = ["name", "category", "set_name", "card_number", "year", "variant", "condition", "grader", "grade", "cert_number", "quantity"] as const;
/** Owner only. Only the keys present in `patch` change. */
export function updateCard(userId: number, cardId: number, patch: Partial<CardInput>): Card {
  assertActive(userId);
  const before = getMyCard(userId, cardId);
  if (isSoldCopy(before)) patch = { ...patch, quantity: undefined }; // one that went is not counted here (./copies.ts)
  if (isHandedOver(cardId)) throw new ValidationError(HANDED_MESSAGE);
  if (patch.quantity !== undefined) try { assertHome(cardId); } catch { patch = { ...patch, quantity: undefined }; } // how many they have says nothing about it (./given-back.ts)
  if (patch.notes && namesPrice(patch.notes)) throw new ValidationError(NO_PRICES);
  if (ON_THE_CARD.some((f) => patch[f] !== undefined && String(patch[f] ?? "").trim() !== String(before[f] ?? ""))) assertNotLent(userId, [cardId]);
  if (patch.intent !== undefined) lentIntent(userId, [cardId], patch.intent);
  if ((["name", "category", "set_name"] as const).some((f) => patch[f] !== undefined)) {
    const said = { name: patch.name ?? before.name, category: patch.category ?? before.category, set_name: patch.set_name ?? before.set_name };
    if (!said.category.trim()) patch = { ...patch, category: categoryOf(said) };
  }
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  for (const f of TEXT_FIELDS) {
    const v = patch[f];
    if (v === undefined) continue;
    const s = String(v).trim();
    if (f === "name" && !s) throw new ValidationError("Card name is required");
    sets.push(`${f} = ?`);
    params.push(s);
  }
  if (patch.year !== undefined) { sets.push("year = ?"); params.push(yearOrNull(patch.year)); }
  // Saying how many they have is also saying that they have it: a finished trade no longer counts against the card.
  if (patch.quantity !== undefined) { sets.push("quantity = ?", "mine_at = ?"); params.push(quantity(patch.quantity), nowIso()); if (patch.quantity !== before.quantity) sets.push("gone_qty = 0"); }
  if (patch.market_cents !== undefined) { sets.push("market_from = ''", "market_cents = ?"); params.push(centsOrNull(patch.market_cents, "Market value")); }
  if (patch.intent !== undefined) { sets.push("intent = ?"); params.push(assertOneOf(patch.intent, INTENTS, "intent")); }
  // Another slab from now on: what the old number was, and how long it was here, says nothing about this one (./missing.ts).
  const other = slabKey({ cert: patch.cert_number ?? before.cert_number, grader: patch.grader ?? before.grader }) !== slabKey({ cert: before.cert_number, grader: before.grader });
  if (other) { sets.push("cert_at = ?"); params.push(nowIso()); }
  if (sets.length) {
    getDb().prepare(`UPDATE cards SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`).run(...params, nowIso(), cardId);
    if (other) settleMissing([cardId]);
    if (patch.quantity !== undefined) getDb().prepare("DELETE FROM sales_kept WHERE card_id = ? AND show_id IS NULL AND status = 'traded'").run(cardId); // ./gave-away.ts
    if (patch.quantity !== undefined && patch.quantity !== before.quantity) { holdsFor(cardId, before.quantity, patch.quantity); holdsAcross([cardId]); }
    indexCard(cardId);
    if (patch.image_url) dropPhotos(userId);
    settleLoopsOf(userId);
  }
  return getCard(cardId)!;
}

/** Owner only. Also removes the card from lists, cases and (by cascade) its reservations. */
export function deleteCard(userId: number, cardId: number): void {
  getMyCard(userId, cardId);
  assertNotLent(userId, [cardId]);
  tx(() => {
    leavingCollection([cardId]);
    noteDeleted([cardId]);
    standAlone([cardId]);
    getDb().prepare("DELETE FROM cards WHERE id = ?").run(cardId);
    offSellLists(userId, [cardId]);
  });
  settleLoopsOf(userId);
}

/** Owner only (all ids must be yours). Returns how many were deleted. */
export function bulkDeleteCards(userId: number, cardIds: readonly number[]): number {
  const ids = assertOwnsCards(userId, cardIds);
  if (!ids.length) return 0;
  assertNotLent(userId, ids);
  const db = getDb();
  const n = tx(() => {
    leavingCollection(ids);
    noteDeleted(ids);
    standAlone(ids);
    const n = chunks(ids).reduce(
      (n, part) => n + db.prepare(`DELETE FROM cards WHERE owner_id = ? AND id IN (${placeholders(part.length)})`).run(userId, ...part).changes,
      0,
    );
    offSellLists(userId, ids);
    return n;
  });
  settleLoopsOf(userId);
  return n;
}

/** Owner only (all ids must be yours). Returns how many were updated. */
export function bulkSetIntent(userId: number, cardIds: readonly number[], intent: Intent): number {
  assertActive(userId);
  assertOneOf(intent, INTENTS, "intent");
  const ids = assertOwnsCards(userId, cardIds);
  if (!ids.length) return 0;
  const db = getDb();
  const now = nowIso();
  const n = tx(() => {
    lentIntent(userId, ids, intent);
    return chunks(ids).reduce(
      (n, part) =>
        n +
        db
          .prepare(`UPDATE cards SET intent = ?, updated_at = ? WHERE owner_id = ? AND id IN (${placeholders(part.length)})`)
          .run(intent, now, userId, ...part).changes,
      0,
    );
  });
  settleLoopsOf(userId);
  return n;
}

/** Card counts per source, for the import screen. */
export function countCardsBySource(userId: number): Partial<Record<CardSource, number>> {
  const rows = getDb().prepare(`SELECT source, COUNT(*) AS n FROM cards WHERE owner_id = ? AND NOT ${HANDED("cards")} GROUP BY source`).all(userId) as {
    source: CardSource; n: number;
  }[];
  return Object.fromEntries(rows.map((r) => [r.source, r.n]));
}

/** The fields a card is searched and filed by (cardSearchText, identify). */
const INDEXED = ["name", "category", "set_name", "card_number", "year", "variant", "condition", "grader", "grade", "cert_number"] as const;

function fallbackKey(c: ImportedCard): string {
  return [c.name, c.set_name, c.card_number, c.year ?? "", c.variant, c.grader, c.grade, c.cert_number, c.condition]
    .map((s) => String(s ?? "").trim().toLowerCase())
    .join("|");
}

export interface SaveImportResult {
  created: number;
  updated: number;
  /** Ids of every card touched, in input order (deduplicated). Handy for "add the import to a list". */
  cardIds: number[];
  /** Cards in the file that this person handed over on ShowSwap. They did not come back; `copies` is how many were left out. */
  leftOut: LeftOut[];
  /** The cards that a cell of the file nobody could read is about, by id (./file-lists.ts). */
  doubts: Map<number, string>;
  /** Those of them that are about sales at the table: they were not sure (./import-counts.ts). */
  sales: Map<number, Uncounted>;
}

/**
 * Upsert an import on (owner_id, source, dedupe_key). Re-importing the same export never duplicates.
 * On update only the platform-owned fields are refreshed (name, category, set, number, year, variant, condition,
 * grade, cert, quantity, market value, image, external id), and an empty incoming value never blanks one that is
 * already there, so details filled in by hand survive. The ShowSwap-owned fields are never written on update:
 * intent and notes come from the file only when the card is first created, so a deleted note stays deleted.
 * `file_note` is for the owner alone (./file-notes.ts) and follows the file.
 * A card they handed over on ShowSwap (./handover.ts) is left out: the other app does not know it is gone.
 * There is no asking price: ShowSwap never stores one, whatever the file holds (the price is set at the booth).
 */
/** `marketFrom`: whose the market values are, when the file is known to be that app's own. `typed`: lines of a list, matched as such (./import-match.ts). `said`: whether the file knows what was sold at the table (./import-counts.ts). */
export function saveImport(userId: number, source: CardSource, importedCards: readonly ImportedCard[], marketFrom = "", typed = false, said: SalesSaid = ""): SaveImportResult {
  assertActive(userId);
  assertOneOf(source, SOURCES, "source");
  const db = getDb();
  const insert = db.prepare(
    `INSERT INTO cards (id, owner_id, name, category, set_name, card_number, year, variant, condition, grader, grade, cert_number,
                        quantity, market_cents, market_from, image_url, notes, intent, source, external_id, dedupe_key)
     VALUES (@id, @owner_id, @name, @category, @set_name, @card_number, @year, @variant, @condition, @grader, @grade, @cert_number,
             @quantity, @market_cents, @market_from, @image_url, @notes, @intent, @source, @external_id, @dedupe_key)`,
  );
  const update = db.prepare(
    `UPDATE cards SET
       name = @name,
       category = CASE WHEN @category <> '' THEN @category ELSE category END,
       set_name = CASE WHEN @set_name <> '' THEN @set_name ELSE set_name END,
       cert_at = CASE WHEN (@cert_number <> '' AND @cert_number <> cert_number) OR (@grader <> '' AND @grader <> grader) THEN @now ELSE cert_at END,
       card_number = CASE WHEN @card_number <> '' THEN @card_number ELSE card_number END,
       variant = CASE WHEN @variant <> '' THEN @variant ELSE variant END,
       condition = CASE WHEN @condition <> '' THEN @condition ELSE condition END,
       grader = CASE WHEN @grader <> '' THEN @grader ELSE grader END,
       grade = CASE WHEN @grade <> '' THEN @grade ELSE grade END,
       cert_number = CASE WHEN @cert_number <> '' THEN @cert_number ELSE cert_number END,
       image_url = CASE WHEN @image_url <> '' THEN @image_url ELSE image_url END,
       external_id = CASE WHEN @external_id <> '' THEN @external_id ELSE external_id END,
       year = COALESCE(@year, year),
       -- The same file again says nothing new about a traded card. One that counts fewer has caught up with the trade.
       -- Nor does one that counts fewer because two slabs saved as one entry come apart now.
       mine_at = CASE WHEN @quantity > 0 AND @quantity < quantity AND NOT (cert_number = '' AND @cert_number <> '') THEN @now ELSE mine_at END,
       quantity = @quantity,
       market_cents = CASE WHEN @unpriced THEN NULL ELSE COALESCE(@market_cents, market_cents) END,
       market_from = CASE WHEN @unpriced THEN '' WHEN @market_cents IS NULL THEN market_from ELSE @market_from END,
       updated_at = @now
     WHERE id = @id`,
  );
  // Everything the loop asks for each card is read or prepared once, up front: this runs while every other visitor waits.
  return tx(() => {
    const index = cardIndexer();
    const keepNote = noteKeeper(userId), keepMark = markKeeper(userId), moved: number[] = [];
    const owned = rowsByKey(userId, source);
    const gone = handedKeys(userId, source), lent = lentLocked(userId), copies = soldCopies(userId);
    let created = 0, free = nextNumber("cards");
    let updated = 0;
    const cardIds: number[] = [];
    const seen = new Set<number>();
    const leftOut: LeftOut[] = [], doubts = new Map<number, string>(), sales = new Map<number, Uncounted>();
    const relabelled: number[] = [], recounted: number[] = [];
    const keyed = importedCards.map((c) => ({ ...c, dedupe_key: (c.dedupe_key ?? "").trim() || fallbackKey(c) }));
    const matched = matchImport(owned, keyed, typed), counts = countsIn(userId, source, owned, matched), caught: number[] = [], none: { id: number; left: number }[] = [];
    for (const c of matched) {
      const name = (c.name ?? "").trim();
      if (!name) continue;
      const row = {
        owner_id: userId,
        name,
        category: (c.category ?? "").trim(),
        set_name: (c.set_name ?? "").trim(),
        card_number: (c.card_number ?? "").trim(),
        year: Number.isInteger(c.year) ? c.year : null,
        variant: (c.variant ?? "").trim(),
        condition: (c.condition ?? "").trim(),
        grader: (c.grader ?? "").trim(),
        grade: (c.grade ?? "").trim(),
        cert_number: (c.cert_number ?? "").trim(),
        quantity: Number.isInteger(c.quantity) && c.quantity >= 0 ? c.quantity : 1,
        market_cents: c.market_cents ?? null,
        market_from: (c.market_cents ?? null) === null ? "" : marketFrom,
        image_url: (c.image_url ?? "").trim(),
        notes: (c.notes ?? "").trim(),
        intent: c.intent && INTENTS.includes(c.intent) ? c.intent : "for_sale",
        source,
        external_id: (c.external_id ?? "").trim(),
        dedupe_key: c.dedupe_key,
      };
      const existing = owned.get(row.dedupe_key), left = existing && !existing.handed ? existing : undefined;
      // Their sheet still says "Bradshaw football", and they have said yes to "Bradshaw".
      if (left && sportIn(name)?.name.toLowerCase() === left.name.toLowerCase()) row.name = left.name;
      // "lot" says nothing about how many, and nor does an old file about a line that went as a whole.
      const stays = left && (c.unsure && left.quantity || (left.gone && left.gone_qty)), count = existing && counts.get(row.dedupe_key), sold = existing && !stays && copies.get(existing.id);
      if (stays) row.quantity = left.quantity!;
      // A sport they said themselves is not another one because a file says so.
      row.category = (left?.category && isSport(left.category) && left.category) || row.category || existing?.category || categoryOf(row);
      if (sold) {
        const inFile = row.quantity;
        row.quantity = count ? count.now[said] : countedOut(existing.handed ? 1 : existing.quantity!, sold, inFile);
        // Only a yes settles them. After a no they are taken off the next file too.
        if (count?.named || (count?.asks && said === "yes")) caught.push(existing.id);
        const theirs = inFile > row.quantity && copyHanded(existing.id);
        if (theirs) leftOut.push({ ...theirs, copies: Math.min(theirs.copies, inFile - row.quantity) });
      } else if (count) row.quantity = count.now[said];
      if (count && count.was && !row.quantity) none.push({ id: count.id, left: 0 });
      const still = !stays && gone.has(row.dedupe_key) ? stillTheirs(userId, source, row.dedupe_key, row.quantity) : { copies: row.quantity, left: null };
      if (still.left) {
        leftOut.push(still.left);
        row.quantity = still.copies;
        if (!still.copies) continue;
      }
      let id: number;
      if (existing && !existing.handed) {
        id = existing.id;
        // In somebody else's case: what both said yes to stays as it was. The next import brings it up to date.
        if (lent.has(id)) {
          if (!seen.has(id)) { seen.add(id); cardIds.push(id); }
          continue;
        }
        update.run({ ...row, id, now: nowIso(), unpriced: c.unpriced ? 1 : 0 }); // the statement has no notes or intent: those stay as set
        if (existing.quantity! > 1 || row.quantity > 1) holdsFor(id, existing.quantity!, row.quantity);
        if (existing.quantity !== row.quantity) recounted.push(id);
        if ((row.cert_number && row.cert_number !== existing.cert_number) || (row.grader && row.grader !== existing.grader)) relabelled.push(id);
        // Usually only the value changed. Fields the file leaves empty kept their old text, so the row is read again.
        if (INDEXED.some((f) => row[f] !== "" && row[f] !== null && row[f] !== existing[f])) {
          index(id);
          for (const f of INDEXED) if (row[f] !== "" && row[f] !== null) Object.assign(existing, { [f]: row[f] });
        }
        // A key repeated inside one file is not an "update" of a card that this same import created.
        if (!seen.has(id)) updated++;
      } else {
        id = Number(insert.run({ ...row, id: free++ }).lastInsertRowid);
        index(id, row);
        owned.set(row.dedupe_key, { ...row, id, handed: 0, gone: 0 });
        created++;
      }
      // The same text in both places would be one note too many.
      const note = (c.file_note ?? "").trim();
      if ((c.sku || c.place) && keepMark(id, { sku: c.sku ?? "", place: c.place ?? "" })) moved.push(id);
      if (note && note !== (existing ? existing.notes : row.notes)) keepNote(id, note);
      const open = count?.asks && !said && !typed ? soldWords(count.file, count.sold, row.quantity) : "";
      if (open) sales.set(id, { name, about: [row.set_name, row.card_number && `#${row.card_number.replace(/^#/, "")}`, `${row.grader} ${row.grade}`.trim() || row.condition, c.sku].filter(Boolean).join(" · "), quantity: row.quantity, words: open });
      if (c.doubt || open) doubts.set(id, `${open} ${c.doubt ?? ""}`.trim());
      if (!seen.has(id)) { seen.add(id); cardIds.push(id); }
    }
    filed(caught);
    // None left after a no: a visitor would find a card that is not there.
    noneLeft(userId, none, false);
    dropPhotos(userId);
    settleMissing(relabelled);
    holdsAcross(recounted);
    followPlaces(userId, moved);
    return { created, updated, cardIds, leftOut, doubts, sales };
  });
}
