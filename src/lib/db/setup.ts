// Schema, column migrations and the search index, run whenever a database is opened. Shared by both drivers:
// better-sqlite3 (local, src/lib/db/index.ts) and Durable Object storage (Cloudflare, src/lib/db/durable.ts).
// So only plain SQL that both accept: no custom functions, no BEGIN, at most 100 bound values per statement.
import { DEFAULT_TIMEZONE } from "@/lib/format";
import { readAgain } from "./read-again";
import { NUMBERED, SCHEMA } from "@/lib/db/schema";
import { cardSearchText, type SearchableCard } from "./text";
import { identify, SLOT_VERSION } from "@/lib/sets/identify";

/** The part of better-sqlite3 the application uses. src/lib/db/durable.ts implements it for Cloudflare. */
export interface DbStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
}
export interface Db {
  prepare(sql: string): DbStatement;
  exec(sql: string): unknown;
  transaction<T>(fn: () => T): () => T;
}

/** Columns added after a table first shipped. CREATE TABLE IF NOT EXISTS does not touch an existing table. */
export const MIGRATIONS: { table: string; column: string; ddl: string }[] = [
  { table: "shows", column: "timezone", ddl: `ALTER TABLE shows ADD COLUMN timezone TEXT NOT NULL DEFAULT '${DEFAULT_TIMEZONE}'` },
  { table: "show_cards", column: "added_at", ddl: "ALTER TABLE show_cards ADD COLUMN added_at TEXT NOT NULL DEFAULT ''" },
  { table: "walk_cards", column: "for_show", ddl: "ALTER TABLE walk_cards ADD COLUMN for_show INTEGER" },
  { table: "walk_cards", column: "hole", ddl: "ALTER TABLE walk_cards ADD COLUMN hole INTEGER NOT NULL DEFAULT 0" },
  { table: "reservations", column: "outcome", ddl: "ALTER TABLE reservations ADD COLUMN outcome TEXT NOT NULL DEFAULT ''" },
  { table: "cards", column: "mine_at", ddl: "ALTER TABLE cards ADD COLUMN mine_at TEXT NOT NULL DEFAULT ''" },
  { table: "passport_pages", column: "vendors", ddl: "ALTER TABLE passport_pages ADD COLUMN vendors INTEGER NOT NULL DEFAULT -1" },
  { table: "show_vendors", column: "removed_at", ddl: "ALTER TABLE show_vendors ADD COLUMN removed_at TEXT NOT NULL DEFAULT ''" },
  { table: "eyes_requests", column: "reported_by", ddl: "ALTER TABLE eyes_requests ADD COLUMN reported_by INTEGER" },
  { table: "shows", column: "removed_at", ddl: "ALTER TABLE shows ADD COLUMN removed_at TEXT NOT NULL DEFAULT ''" },
  { table: "cards", column: "cert_at", ddl: "ALTER TABLE cards ADD COLUMN cert_at TEXT NOT NULL DEFAULT ''" },
  { table: "show_cards", column: "moved_at", ddl: "ALTER TABLE show_cards ADD COLUMN moved_at TEXT NOT NULL DEFAULT ''" },
  { table: "blocks", column: "called", ddl: "ALTER TABLE blocks ADD COLUMN called TEXT NOT NULL DEFAULT ''" },
  { table: "show_vendors", column: "partial", ddl: "ALTER TABLE show_vendors ADD COLUMN partial INTEGER NOT NULL DEFAULT 0" },
  { table: "shows", column: "table_count", ddl: "ALTER TABLE shows ADD COLUMN table_count INTEGER NOT NULL DEFAULT 0" },
  { table: "walks", column: "dug", ddl: "ALTER TABLE walks ADD COLUMN dug TEXT NOT NULL DEFAULT ''" },
  { table: "walks", column: "chosen", ddl: "ALTER TABLE walks ADD COLUMN chosen TEXT NOT NULL DEFAULT ''" },
  { table: "show_vendors", column: "kids", ddl: "ALTER TABLE show_vendors ADD COLUMN kids TEXT NOT NULL DEFAULT ''" },
  { table: "sessions", column: "via", ddl: "ALTER TABLE sessions ADD COLUMN via TEXT NOT NULL DEFAULT ''" },
  { table: "users", column: "notes_seen", ddl: "ALTER TABLE users ADD COLUMN notes_seen INTEGER NOT NULL DEFAULT 0" },
  { table: "show_vendors", column: "covers", ddl: "ALTER TABLE show_vendors ADD COLUMN covers TEXT NOT NULL DEFAULT ''" },
  { table: "show_cards", column: "lent", ddl: "ALTER TABLE show_cards ADD COLUMN lent INTEGER NOT NULL DEFAULT 0" },
  { table: "hunt_people", column: "sets", ddl: "ALTER TABLE hunt_people ADD COLUMN sets TEXT NOT NULL DEFAULT '{}'" },
  { table: "hunt_people", column: "quiet", ddl: "ALTER TABLE hunt_people ADD COLUMN quiet TEXT NOT NULL DEFAULT '[]'" },
  { table: "handovers", column: "desk_id", ddl: "ALTER TABLE handovers ADD COLUMN desk_id INTEGER REFERENCES users(id) ON DELETE SET NULL" },
  { table: "card_prices", column: "shown_from", ddl: "ALTER TABLE card_prices ADD COLUMN shown_from TEXT NOT NULL DEFAULT ''" },
  { table: "card_prices", column: "was", ddl: "ALTER TABLE card_prices ADD COLUMN was TEXT NOT NULL DEFAULT ''" },
  { table: "shows", column: "address", ddl: "ALTER TABLE shows ADD COLUMN address TEXT NOT NULL DEFAULT ''" },
  { table: "shows", column: "entry", ddl: "ALTER TABLE shows ADD COLUMN entry TEXT NOT NULL DEFAULT ''" },
  { table: "shows", column: "entry_child", ddl: "ALTER TABLE shows ADD COLUMN entry_child TEXT NOT NULL DEFAULT ''" },
  { table: "shows", column: "help_desk", ddl: "ALTER TABLE shows ADD COLUMN help_desk TEXT NOT NULL DEFAULT ''" },
  { table: "shows", column: "parking", ddl: "ALTER TABLE shows ADD COLUMN parking TEXT NOT NULL DEFAULT ''" },
  { table: "shows", column: "from_show", ddl: "ALTER TABLE shows ADD COLUMN from_show INTEGER" },
  { table: "booth_breaks", column: "by_organizer", ddl: "ALTER TABLE booth_breaks ADD COLUMN by_organizer INTEGER NOT NULL DEFAULT 0" },
  { table: "show_vendors", column: "hush", ddl: "ALTER TABLE show_vendors ADD COLUMN hush INTEGER NOT NULL DEFAULT 0" },
  { table: "show_vendors", column: "show_copies", ddl: "ALTER TABLE show_vendors ADD COLUMN show_copies INTEGER NOT NULL DEFAULT 0" },
  { table: "reports", column: "for_show", ddl: "ALTER TABLE reports ADD COLUMN for_show INTEGER" },
  { table: "cards", column: "copy_of", ddl: "ALTER TABLE cards ADD COLUMN copy_of INTEGER REFERENCES cards(id) ON DELETE CASCADE" },
  { table: "table_helped", column: "tap", ddl: "ALTER TABLE table_helped ADD COLUMN tap TEXT NOT NULL DEFAULT ''" },
  { table: "cards", column: "copy_filed", ddl: "ALTER TABLE cards ADD COLUMN copy_filed INTEGER NOT NULL DEFAULT 0" },
  { table: "wants", column: "note", ddl: "ALTER TABLE wants ADD COLUMN note TEXT NOT NULL DEFAULT ''" },
  { table: "set_chases", column: "note", ddl: "ALTER TABLE set_chases ADD COLUMN note TEXT NOT NULL DEFAULT ''" },
  { table: "cards", column: "market_from", ddl: "ALTER TABLE cards ADD COLUMN market_from TEXT NOT NULL DEFAULT ''" },
  { table: "shows", column: "called_off", ddl: "ALTER TABLE shows ADD COLUMN called_off TEXT NOT NULL DEFAULT ''" },
  { table: "shows", column: "back_on", ddl: "ALTER TABLE shows ADD COLUMN back_on TEXT NOT NULL DEFAULT ''" },
  { table: "organizer_notes", column: "until", ddl: "ALTER TABLE organizer_notes ADD COLUMN until TEXT NOT NULL DEFAULT ''" },
  { table: "organizer_notes", column: "off", ddl: "ALTER TABLE organizer_notes ADD COLUMN off TEXT NOT NULL DEFAULT ''" },
  { table: "organizer_notes", column: "fixes", ddl: "ALTER TABLE organizer_notes ADD COLUMN fixes INTEGER NOT NULL DEFAULT 0" },
  { table: "organizer_notes", column: "gone", ddl: "ALTER TABLE organizer_notes ADD COLUMN gone INTEGER NOT NULL DEFAULT -1" },
  { table: "show_cards", column: "at_table", ddl: "ALTER TABLE show_cards ADD COLUMN at_table TEXT NOT NULL DEFAULT ''" },
  { table: "walk_skips", column: "stops", ddl: "ALTER TABLE walk_skips ADD COLUMN stops TEXT NOT NULL DEFAULT ''" },
  // "On hold" used to be about every copy there is, and stays so for the lines it was tapped on.
  { table: "show_cards", column: "held", ddl: `ALTER TABLE show_cards ADD COLUMN held INTEGER NOT NULL DEFAULT 0;
    UPDATE show_cards SET held = MAX(0, (SELECT c.quantity FROM cards c WHERE c.id = card_id) - (SELECT COUNT(*) FROM reservations r WHERE r.show_card_id = show_cards.id AND r.status = 'confirmed'))
    WHERE status = 'reserved' AND lent = 0 AND (SELECT c.quantity FROM cards c WHERE c.id = card_id) > 1` },
  { table: "show_cards", column: "gone_at", ddl: "ALTER TABLE show_cards ADD COLUMN gone_at TEXT NOT NULL DEFAULT ''" },
  { table: "show_cards", column: "gone_by", ddl: "ALTER TABLE show_cards ADD COLUMN gone_by INTEGER REFERENCES users(id) ON DELETE SET NULL" },
  { table: "reservations", column: "was", ddl: "ALTER TABLE reservations ADD COLUMN was TEXT NOT NULL DEFAULT ''" },
  { table: "reservations", column: "asked_with", ddl: "ALTER TABLE reservations ADD COLUMN asked_with INTEGER NOT NULL DEFAULT 0" },
  { table: "wants", column: "copies", ddl: "ALTER TABLE wants ADD COLUMN copies INTEGER NOT NULL DEFAULT 1" },
  { table: "reservations", column: "not_me", ddl: "ALTER TABLE reservations ADD COLUMN not_me TEXT NOT NULL DEFAULT ''" },
  { table: "bought", column: "hold", ddl: "ALTER TABLE bought ADD COLUMN hold TEXT NOT NULL DEFAULT ''" },
  { table: "bought", column: "ticked", ddl: "ALTER TABLE bought ADD COLUMN ticked TEXT NOT NULL DEFAULT ''" },
  { table: "bought", column: "walk", ddl: "ALTER TABLE bought ADD COLUMN walk TEXT NOT NULL DEFAULT ''" },
  { table: "trades", column: "says", ddl: "ALTER TABLE trades ADD COLUMN says TEXT NOT NULL DEFAULT ''" },
  { table: "loop_legs", column: "says", ddl: "ALTER TABLE loop_legs ADD COLUMN says TEXT NOT NULL DEFAULT ''" },
  { table: "loop_legs", column: "said_at", ddl: "ALTER TABLE loop_legs ADD COLUMN said_at TEXT NOT NULL DEFAULT ''" },
  { table: "loop_legs", column: "grader", ddl: "ALTER TABLE loop_legs ADD COLUMN grader TEXT NOT NULL DEFAULT ''" },
  { table: "loop_legs", column: "cert_number", ddl: "ALTER TABLE loop_legs ADD COLUMN cert_number TEXT NOT NULL DEFAULT ''" },
  ...["wrong_at", "wrong_says", "wrong_says_at", "back_at", "back_says", "back_says_at"].map((column) => ({ table: "loop_legs", column, ddl: `ALTER TABLE loop_legs ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''` })),
  { table: "loop_legs", column: "got", ddl: "ALTER TABLE loop_legs ADD COLUMN got TEXT NOT NULL DEFAULT ''" },
  { table: "loop_legs", column: "got_at", ddl: "ALTER TABLE loop_legs ADD COLUMN got_at TEXT NOT NULL DEFAULT ''" },
  { table: "trades", column: "has_by", ddl: "ALTER TABLE trades ADD COLUMN has_by INTEGER NOT NULL DEFAULT 0" },
  { table: "trades", column: "has_at", ddl: "ALTER TABLE trades ADD COLUMN has_at TEXT NOT NULL DEFAULT ''" },
  ...["back_at", "back_ok"].map((column) => ({ table: "trade_cards", column, ddl: `ALTER TABLE trade_cards ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''` })),
  { table: "trade_cards", column: "cert_number", ddl: "ALTER TABLE trade_cards ADD COLUMN cert_number TEXT NOT NULL DEFAULT ''" },
  { table: "users", column: "channel", ddl: "ALTER TABLE users ADD COLUMN channel TEXT NOT NULL DEFAULT ''" },
  { table: "users", column: "sales_said", ddl: "ALTER TABLE users ADD COLUMN sales_said TEXT NOT NULL DEFAULT ''" },
  { table: "users", column: "first_from", ddl: "ALTER TABLE users ADD COLUMN first_from TEXT NOT NULL DEFAULT ''" },
  { table: "lent_cards", column: "no_at", ddl: "ALTER TABLE lent_cards ADD COLUMN no_at TEXT NOT NULL DEFAULT ''" },
  { table: "threads", column: "asks", ddl: "ALTER TABLE threads ADD COLUMN asks INTEGER" },
  { table: "case_out", column: "top", ddl: "ALTER TABLE case_out ADD COLUMN top INTEGER NOT NULL DEFAULT 0" },
  { table: "cards", column: "gone_qty", ddl: "ALTER TABLE cards ADD COLUMN gone_qty INTEGER NOT NULL DEFAULT 0" },
  { table: "table_lines", column: "feet", ddl: "ALTER TABLE table_lines ADD COLUMN feet TEXT NOT NULL DEFAULT ''" },
  { table: "passport_pages", column: "disputed", ddl: "ALTER TABLE passport_pages ADD COLUMN disputed INTEGER NOT NULL DEFAULT 0" },
  { table: "reservations", column: "asks", ddl: "ALTER TABLE reservations ADD COLUMN asks INTEGER NOT NULL DEFAULT 1" },
  { table: "reservations", column: "copies", ddl: "ALTER TABLE reservations ADD COLUMN copies INTEGER NOT NULL DEFAULT 1" },
  { table: "reservations", column: "kept", ddl: "ALTER TABLE reservations ADD COLUMN kept INTEGER NOT NULL DEFAULT 0" },
  { table: "reservations", column: "want_id", ddl: "ALTER TABLE reservations ADD COLUMN want_id INTEGER NOT NULL DEFAULT 0" },
  { table: "reservations", column: "want_also", ddl: "ALTER TABLE reservations ADD COLUMN want_also TEXT NOT NULL DEFAULT ''" },
  { table: "reservations", column: "want_took", ddl: "ALTER TABLE reservations ADD COLUMN want_took INTEGER NOT NULL DEFAULT 0" },
  { table: "show_cards", column: "gone_with", ddl: "ALTER TABLE show_cards ADD COLUMN gone_with INTEGER NOT NULL DEFAULT 0" },
  { table: "bought", column: "copies", ddl: "ALTER TABLE bought ADD COLUMN copies INTEGER NOT NULL DEFAULT 1" },
  { table: "bought", column: "card_id", ddl: "ALTER TABLE bought ADD COLUMN card_id INTEGER REFERENCES cards(id) ON DELETE SET NULL" },
  { table: "bought", column: "facts", ddl: "ALTER TABLE bought ADD COLUMN facts TEXT NOT NULL DEFAULT ''" },
  { table: "show_looks", column: "less", ddl: "ALTER TABLE show_looks ADD COLUMN less TEXT NOT NULL DEFAULT '[]'" },
  { table: "show_looks", column: "back", ddl: "ALTER TABLE show_looks ADD COLUMN back INTEGER NOT NULL DEFAULT 0" },
  { table: "show_looks", column: "rang", ddl: "ALTER TABLE show_looks ADD COLUMN rang TEXT NOT NULL DEFAULT '{}'" },
  { table: "show_looks", column: "gone", ddl: "ALTER TABLE show_looks ADD COLUMN gone TEXT NOT NULL DEFAULT ''" },
  { table: "wants", column: "game", ddl: "ALTER TABLE wants ADD COLUMN game TEXT NOT NULL DEFAULT ''" },
  { table: "show_cards", column: "part", ddl: "ALTER TABLE show_cards ADD COLUMN part INTEGER NOT NULL DEFAULT 0" },
  { table: "show_cards", column: "away", ddl: "ALTER TABLE show_cards ADD COLUMN away INTEGER NOT NULL DEFAULT 0" },
  { table: "line_places", column: "unheard", ddl: "ALTER TABLE line_places ADD COLUMN unheard INTEGER NOT NULL DEFAULT 0" },
  { table: "push_devices", column: "words", ddl: "ALTER TABLE push_devices ADD COLUMN words INTEGER NOT NULL DEFAULT 0" },
  { table: "push_devices", column: "word_seen", ddl: "ALTER TABLE push_devices ADD COLUMN word_seen INTEGER NOT NULL DEFAULT 0" },
  { table: "hunt_groups", column: "meet_booth", ddl: "ALTER TABLE hunt_groups ADD COLUMN meet_booth TEXT NOT NULL DEFAULT ''" },
  { table: "hunt_groups", column: "meet_now", ddl: "ALTER TABLE hunt_groups ADD COLUMN meet_now INTEGER NOT NULL DEFAULT 0" },
  { table: "hunt_people", column: "meet_says", ddl: "ALTER TABLE hunt_people ADD COLUMN meet_says TEXT NOT NULL DEFAULT ''" },
  { table: "hunt_people", column: "meet_said", ddl: "ALTER TABLE hunt_people ADD COLUMN meet_said TEXT NOT NULL DEFAULT ''" },
];

/** Indexes on columns that an older database only gets above, so they cannot be in SCHEMA. */
export const AFTER_MIGRATIONS = "CREATE INDEX IF NOT EXISTS show_cards_away ON show_cards(card_id) WHERE away = 1; CREATE INDEX IF NOT EXISTS show_cards_part ON show_cards(card_id) WHERE part > 0 AND status IN ('available','reserved'); CREATE INDEX IF NOT EXISTS line_places_unheard ON line_places(day) WHERE unheard = 1; CREATE INDEX IF NOT EXISTS cards_copies ON cards(copy_of) WHERE copy_of IS NOT NULL; CREATE INDEX IF NOT EXISTS threads_asks ON threads(vendor_id) WHERE asks IS NOT 0; CREATE INDEX IF NOT EXISTS case_out_top ON case_out(top); CREATE INDEX IF NOT EXISTS organizer_notes_all ON organizer_notes(until) WHERE until <> ''";

const GONE_BEFORE = 1000;
function migrate(db: Db): void {
  for (const m of MIGRATIONS) {
    const cols = db.prepare(`PRAGMA table_info(${m.table})`).all() as { name: string }[];
    if (cols.some((c) => c.name === m.column)) continue;
    try {
      db.exec(m.ddl);
    } catch (err) {
      // Another process opening the same file may have added it first.
      if (!/duplicate column name/i.test(String((err as Error)?.message))) throw err;
    }
  }
  // Before their numbers were written down some had gone already, and lists and phones still name those. A new database has none.
  for (const t of NUMBERED.filter((x) => x !== "show_cards")) db.exec(`INSERT OR IGNORE INTO numbers_used (what, top) SELECT '${t}', COALESCE(MAX(id) + ${GONE_BEFORE}, 0) FROM ${t}`);
  // On Cloudflare one statement goes at a time.
  for (const sql of AFTER_MIGRATIONS.split("; ")) db.exec(sql);
}

/** Give cards saved before the card_search table existed their search text. Normally finds nothing to do. */
function indexMissingCards(db: Db): void {
  const missing = db
    .prepare("SELECT c.* FROM cards c WHERE NOT EXISTS (SELECT 1 FROM card_search t WHERE t.card_id = c.id)")
    .all() as (SearchableCard & { id: number })[];
  if (!missing.length) return;
  const add = db.prepare("INSERT OR IGNORE INTO card_search (card_id, text) VALUES (?, ?)");
  db.transaction(() => { for (const c of missing) add.run(c.id, cardSearchText(c)); })();
}

/** The same for card_slots, and again for every card when the rules that read a card number change. */
function slotMissingCards(db: Db): void {
  const missing = db
    .prepare("SELECT c.* FROM cards c WHERE NOT EXISTS (SELECT 1 FROM card_slots k WHERE k.card_id = c.id AND k.v = ?)")
    .all(SLOT_VERSION) as (SearchableCard & { id: number })[];
  if (!missing.length) return;
  const store = slotWriter(db);
  db.transaction(() => { for (const c of missing) store(c.id, c); })();
}

/** Store which set and pocket a card belongs to. Called with every write to a card (indexCard in src/lib/data/util.ts). */
export function storeSlot(db: Db, cardId: number, card: SearchableCard): void {
  slotWriter(db)(cardId, card);
}
/** The same for many cards: the statement is prepared once. */
export function slotWriter(db: Db): (cardId: number, card: SearchableCard) => void {
  const put = db.prepare("INSERT OR REPLACE INTO card_slots (card_id, set_key, slot, total, v) VALUES (?, ?, ?, ?, ?)");
  return (cardId, card) => {
    const s = identify(card);
    put.run(cardId, s?.set_key ?? "", s?.slot ?? "", s?.total ?? null, SLOT_VERSION);
  };
}

export function setUpDb(db: Db): void {
  db.exec(SCHEMA);
  migrate(db);
  readAgain(db);
  // A server on Cloudflare starts many times a day, and looking for cards that miss something reads all of them.
  const done = `${SLOT_VERSION}.1`, state = db.prepare("SELECT value FROM db_state WHERE key = 'indexed'").get() as { value: string } | undefined;
  if (state?.value === done && newestIsIndexed(db)) return;
  indexMissingCards(db);
  // "Pokemon Japan" as a category used to be read as English. Only those are worked out again: a new SLOT_VERSION would write every card.
  if (state?.value === "1") db.exec("DELETE FROM card_slots WHERE card_id IN (SELECT id FROM cards WHERE category LIKE '%japan%')");
  slotMissingCards(db);
  db.prepare("INSERT OR REPLACE INTO db_state (key, value) VALUES ('indexed', ?)").run(done);
}
/** An older version of the code, put back for a while, would have written the newest card without them. */
function newestIsIndexed(db: Db): boolean {
  return db
    .prepare("SELECT 1 FROM cards c WHERE c.id = (SELECT MAX(id) FROM cards) AND NOT (EXISTS (SELECT 1 FROM card_search t WHERE t.card_id = c.id) AND EXISTS (SELECT 1 FROM card_slots k WHERE k.card_id = c.id AND k.v = ?))")
    .get(SLOT_VERSION) === undefined;
}
