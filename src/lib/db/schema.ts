// The one source of truth for the database schema. Inlined as a string so the app never reads a .sql file at runtime.
// Columns added after the first release also need an entry in MIGRATIONS (src/lib/db/setup.ts) for existing files.
export const SCHEMA = `
-- ShowSwap schema (SQLite). Money is integer cents. Timestamps are ISO-8601 UTC text.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,              -- display / shop name
  password_hash TEXT NOT NULL,              -- scrypt: salt:hash (hex)
  bio           TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

-- A card show. Organizers opt in to ShowSwap by creating the show here.
CREATE TABLE IF NOT EXISTS shows (
  id           INTEGER PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  venue        TEXT NOT NULL DEFAULT '',
  city         TEXT NOT NULL DEFAULT '',
  region       TEXT NOT NULL DEFAULT '',     -- state / province
  starts_on    TEXT NOT NULL,                -- YYYY-MM-DD
  ends_on      TEXT NOT NULL,                -- YYYY-MM-DD
  description  TEXT NOT NULL DEFAULT '',
  timezone     TEXT NOT NULL DEFAULT 'America/New_York',  -- IANA zone of the venue; "today" for the show is computed in it
  organizer_id INTEGER NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- A user's master inventory. Imported once (Collectr / Alt / Card Ladder / Rare Candy / manual), persists across shows.
CREATE TABLE IF NOT EXISTS cards (
  id            INTEGER PRIMARY KEY,
  owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,               -- card / player / character name
  category      TEXT NOT NULL DEFAULT '',    -- e.g. Pokemon, Basketball, Magic
  set_name      TEXT NOT NULL DEFAULT '',
  card_number   TEXT NOT NULL DEFAULT '',
  year          INTEGER,
  variant       TEXT NOT NULL DEFAULT '',    -- parallel / finish, e.g. Holo, Silver Prizm
  condition     TEXT NOT NULL DEFAULT '',    -- raw condition, e.g. NM, LP
  grader        TEXT NOT NULL DEFAULT '',    -- PSA, BGS, CGC, SGC or ''
  grade         TEXT NOT NULL DEFAULT '',    -- '10', '9.5' or ''
  cert_number   TEXT NOT NULL DEFAULT '',
  quantity      INTEGER NOT NULL DEFAULT 1,
  price_cents   INTEGER,                     -- asking price; NULL = ask
  market_cents  INTEGER,                     -- market value reported by source platform
  image_url     TEXT NOT NULL DEFAULT '',
  notes         TEXT NOT NULL DEFAULT '',
  intent        TEXT NOT NULL DEFAULT 'for_sale' CHECK (intent IN ('for_sale','for_trade','sale_or_trade','pc')),
  source        TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','collectr','alt','cardladder','rarecandy','generic')),
  external_id   TEXT NOT NULL DEFAULT '',    -- id from source platform if any
  dedupe_key    TEXT NOT NULL DEFAULT '',    -- stable key so re-importing updates instead of duplicating
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS cards_owner ON cards(owner_id);
CREATE INDEX IF NOT EXISTS cards_dedupe ON cards(owner_id, source, dedupe_key);

-- What a search is matched against: the card's searchable fields in normal form (cardSearchText in src/lib/db/text.ts).
-- Written with every card. Kept out of the cards table so it is not sent to pages with each card.
CREATE TABLE IF NOT EXISTS card_search (
  card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  text    TEXT NOT NULL
);

-- Market references for a card, one per outside source. Never a vendor's price. Written by src/lib/pricing only.
CREATE TABLE IF NOT EXISTS card_prices (
  card_id    INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  source     TEXT NOT NULL CHECK (source IN ('tcgplayer','ebay','alt')),
  cents      INTEGER NOT NULL CHECK (cents > 0),
  basis      TEXT NOT NULL,                  -- how the figure was worked out, shown to people
  url        TEXT NOT NULL DEFAULT '',       -- where a person can check it
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (card_id, source)
);
-- The last time each source was asked about a card, so a miss or an outage is not asked again on every page view.
CREATE TABLE IF NOT EXISTS card_price_checks (
  card_id    INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  source     TEXT NOT NULL,
  outcome    TEXT NOT NULL CHECK (outcome IN ('hit','miss','error')),
  lookup_key TEXT NOT NULL,                  -- what was looked up; if the card is edited the old answer stops counting
  checked_at TEXT NOT NULL,
  PRIMARY KEY (card_id, source)
);
CREATE INDEX IF NOT EXISTS card_price_checks_key ON card_price_checks(lookup_key, source);

-- Reusable loadouts ("everything I bring to shows"). Apply a list to a show in one click.
CREATE TABLE IF NOT EXISTS lists (
  id         INTEGER PRIMARY KEY,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS list_cards (
  list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  PRIMARY KEY (list_id, card_id)
);
CREATE INDEX IF NOT EXISTS list_cards_card ON list_cards(card_id);

-- A vendor's registration for a show.
CREATE TABLE IF NOT EXISTS show_vendors (
  id         INTEGER PRIMARY KEY,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booth      TEXT NOT NULL DEFAULT '',       -- e.g. 'B14'
  blurb      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (show_id, user_id)
);
CREATE INDEX IF NOT EXISTS show_vendors_user ON show_vendors(user_id);

-- A card in a vendor's virtual display case for one show.
-- location: where the card physically is during the show.
--   on_floor    = in the display case at the booth
--   behind_case = at the show but not displayed (ask to see it)
--   off_site    = not at the show; available by arrangement
-- status: available | reserved | sold | traded
CREATE TABLE IF NOT EXISTS show_cards (
  id             INTEGER PRIMARY KEY,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  card_id        INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  location       TEXT NOT NULL DEFAULT 'on_floor' CHECK (location IN ('on_floor','behind_case','off_site')),
  status         TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','reserved','sold','traded')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (show_vendor_id, card_id)
);
CREATE INDEX IF NOT EXISTS show_cards_card ON show_cards(card_id);

-- "Hold this, I'm coming to see it."
CREATE TABLE IF NOT EXISTS reservations (
  id           INTEGER PRIMARY KEY,
  show_card_id INTEGER NOT NULL REFERENCES show_cards(id) ON DELETE CASCADE,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note         TEXT NOT NULL DEFAULT '',
  eta          TEXT NOT NULL DEFAULT '',     -- free text: 'Saturday ~2pm'
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined','cancelled','completed')),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS reservations_show_card ON reservations(show_card_id);
CREATE INDEX IF NOT EXISTS reservations_requester ON reservations(requester_id);

-- Conversations between an attendee and a vendor, optionally about one card at one show.
CREATE TABLE IF NOT EXISTS threads (
  id           INTEGER PRIMARY KEY,
  show_id      INTEGER REFERENCES shows(id) ON DELETE SET NULL,
  show_card_id INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  starter_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- attendee who opened it
  vendor_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS threads_starter ON threads(starter_id);
CREATE INDEX IF NOT EXISTS threads_vendor ON threads(vendor_id);
CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY,
  thread_id  INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  sender_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  read_at    TEXT
);
CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread_id);
`;
