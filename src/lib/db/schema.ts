// The one source of truth for the database schema. Inlined as a string so the app never reads a .sql file at runtime.
// Columns added after the first release also need an entry in MIGRATIONS (src/lib/db/setup.ts) for existing files.
// (The tables come first; SCHEMA itself is at the end, with the triggers.)
const TABLES = `
-- ShowSwap schema (SQLite). Money is integer cents. Timestamps are ISO-8601 UTC text.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,              -- display / shop name
  password_hash TEXT NOT NULL,              -- scrypt: salt:hash (hex)
  bio           TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  notes_seen    INTEGER NOT NULL DEFAULT 0, -- 1: they know which notes from their files buyers can read
  channel       TEXT NOT NULL DEFAULT '',   -- the one link on their case, to a site of src/lib/channel.ts
  sales_said    TEXT NOT NULL DEFAULT '',   -- are the sales at the table in their file already: '' not sure, 'yes' or 'no' (src/lib/data/import-counts.ts)
  first_from    TEXT NOT NULL DEFAULT ''    -- who can write to them first (src/lib/data/strangers.ts): '' anybody, 'known' people they deal with, or a moment: those people until then
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  via        TEXT NOT NULL DEFAULT ''        -- how it began: '' with the password, 'phone', 'key' or 'link' (src/lib/data/ways-in.ts)
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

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
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  removed_at   TEXT NOT NULL DEFAULT '',     -- taken down by the site's owner: on no page. '' = as usual
  table_count  INTEGER NOT NULL DEFAULT 0,   -- how many tables the hall has, as the organizer said. 0 = they did not
  address      TEXT NOT NULL DEFAULT '',     -- street and number, for whoever drives there
  entry        TEXT NOT NULL DEFAULT '',     -- what the door costs, in the organizer's words: '$5'. Never the price of a card
  entry_child  TEXT NOT NULL DEFAULT '',     -- the same for children: 'free under 12'
  parking      TEXT NOT NULL DEFAULT '',     -- where to park and what it costs, in the organizer's words: 'Free, enter by the north gate'. '' = they did not say
  help_desk    TEXT NOT NULL DEFAULT '',     -- where the help desk is, in the organizer's words: 'Beside the entrance'. '' = they did not say
  from_show    INTEGER,                      -- the organizer's own show this one was made from ("same show, next date"); its vendors can be asked again
  called_off   TEXT NOT NULL DEFAULT '',     -- since when its organizer says that it does not take place (src/lib/data/end-show.ts). '' = it does
  back_on      TEXT NOT NULL DEFAULT ''      -- since when it takes place after all: the organizer's picture to post says so until they take the usual one. '' = it need not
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
  market_from   TEXT NOT NULL DEFAULT '',    -- whose figure market_cents is: 'collectr 2026-12-20', 'collectr' when the file has no date, '' = nobody can tell (src/lib/importers/whose.ts)
  image_url     TEXT NOT NULL DEFAULT '',
  notes         TEXT NOT NULL DEFAULT '',
  intent        TEXT NOT NULL DEFAULT 'for_sale' CHECK (intent IN ('for_sale','for_trade','sale_or_trade','pc')),
  source        TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','collectr','alt','cardladder','rarecandy','generic')),
  external_id   TEXT NOT NULL DEFAULT '',    -- id from source platform if any
  cert_at       TEXT NOT NULL DEFAULT '',    -- when grader or cert number last changed on a card that was there already. '' = as it was added
  mine_at       TEXT NOT NULL DEFAULT '',    -- when the owner last said they have it (again): ends what a finished trade says about it
  dedupe_key    TEXT NOT NULL DEFAULT '',    -- stable key so re-importing updates instead of duplicating
  copy_of       INTEGER REFERENCES cards(id) ON DELETE CASCADE, -- one of several copies, sold: the card it was one of (src/lib/data/copies.ts)
  copy_filed    INTEGER NOT NULL DEFAULT 0,  -- 1: an import has counted that copy out since
  gone_qty      INTEGER NOT NULL DEFAULT 0,  -- how many there were (src/lib/data/gone.ts)
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS cards_owner ON cards(owner_id);
CREATE INDEX IF NOT EXISTS cards_dedupe ON cards(owner_id, source, dedupe_key);

-- What the note in an imported file says about a card, for its owner only (src/lib/data/file-notes.ts). Never a column of cards: that
-- row is read for visitors. cards.notes is what buyers read, and only the vendor puts something there.
CREATE TABLE IF NOT EXISTS file_notes (
  card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  note    TEXT NOT NULL
);
-- src/lib/data/file-lists.ts. cards: JSON {card id: words}
CREATE TABLE IF NOT EXISTS file_lists (
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source   TEXT NOT NULL,
  kind     TEXT NOT NULL CHECK (kind IN ('missing','look','fine')),
  cards    TEXT NOT NULL,
  PRIMARY KEY (owner_id, source, kind)
);
-- What a shop's own file calls a card (SKU) and where it keeps it ("Case A"), for its owner and who helps at the table (src/lib/data/shop-marks.ts).
-- Never a column of cards, for the same reason. Only cards from a file that says so have a row.
CREATE TABLE IF NOT EXISTS shop_marks (
  card_id  INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sku      TEXT NOT NULL DEFAULT '',
  place    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS shop_marks_owner ON shop_marks(owner_id);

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
  shown_from TEXT NOT NULL DEFAULT '',       -- '' = at once. Until then pages go on showing "was", so a figure does not change under somebody who looks at it
  was        TEXT NOT NULL DEFAULT '',       -- the figure before this one, as JSON; '' = none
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
  removed_at TEXT NOT NULL DEFAULT '',       -- the case is on no public page: taken down by the site's owner, or 'organizer:…' off their show by its organizer (src/lib/data/organizer.ts). '' = as usual
  partial    INTEGER NOT NULL DEFAULT 0,     -- 1 = there is more at the table than the case lists, 2 = the table sells no cards (src/lib/tables/none.ts); every page says so
  kids       TEXT NOT NULL DEFAULT '',       -- what the table says to families, '-' to be left out of their hunts, '' = nothing (src/lib/data/kids.ts)
  covers     TEXT NOT NULL DEFAULT '',       -- slabs whose label is covered for "Guess the grade", JSON (src/lib/data/guess.ts), '' = none ever
  hush       INTEGER NOT NULL DEFAULT 0,     -- 1 = no notes of this show's organizer to all vendors, please
  show_copies INTEGER NOT NULL DEFAULT 0,    -- 1 = visitors read how many copies of a card there are, not only "More than one" (src/lib/data/copies-shown.ts)
  UNIQUE (show_id, user_id)
);
CREATE INDEX IF NOT EXISTS show_vendors_user ON show_vendors(user_id);

-- The last time the organizer corrected a booth number (src/lib/data/organizer.ts). The vendor can put the old one back.
CREATE TABLE IF NOT EXISTS booth_fixes (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  was   TEXT NOT NULL,                       -- the number just before
  now   TEXT NOT NULL,
  day   TEXT NOT NULL,                       -- YYYY-MM-DD where the show is
  at    TEXT NOT NULL,
  times INTEGER NOT NULL DEFAULT 1,          -- on that day
  said  TEXT NOT NULL DEFAULT '' CHECK (said IN ('','ok','back'))  -- the vendor's answer
);
-- Where a table was before, on a day of the show or the day before it: whoever changed the number (src/lib/data/moved.ts). For "was B10". A few days.
CREATE TABLE IF NOT EXISTS booth_moves (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  day   TEXT NOT NULL,                       -- YYYY-MM-DD where the show is
  first TEXT NOT NULL,                       -- the number of that morning
  last  TEXT NOT NULL,                       -- the one before the one it has now
  at    TEXT NOT NULL                        -- since when it has that
);
-- The name and the number of a table that the organizer took off: closed at that show until they free them (src/lib/data/stops.ts).
CREATE TABLE IF NOT EXISTS table_stops (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  show_id        INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  show_vendor_id INTEGER NOT NULL,             -- no reference: it stays when that account is deleted
  name           TEXT NOT NULL,                -- for the organizer's page. '' = the account was deleted
  name_hash      TEXT NOT NULL,                -- of the name as it looks (vendorKey in src/lib/look-alike.ts)
  booth          TEXT NOT NULL,                -- '' = none
  at             TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS table_stops_show ON table_stops(show_id);
-- A short word of the organizer: to every vendor of the show, in their alerts, or to everybody there, as a line on the pages of the show (src/lib/data/word.ts).
CREATE TABLE IF NOT EXISTS organizer_notes (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,
  text    TEXT NOT NULL,
  at      TEXT NOT NULL,
  until   TEXT NOT NULL DEFAULT '',            -- to everybody, until then. '' = to the vendors
  off     TEXT NOT NULL DEFAULT '',            -- since when it is on no page any more: taken back by the organizer, or "down <when>": taken down
  fixes   INTEGER NOT NULL DEFAULT 0,          -- the word that this one corrects. 0 = none
  gone    INTEGER NOT NULL DEFAULT -1          -- the word that took its place. 0 = none, it stands until its time is over. -1 = written before two could stand together: any newer one did
);
CREATE INDEX IF NOT EXISTS organizer_notes_show ON organizer_notes(show_id, day);
-- The organizer's own list of tables, for their eyes only (src/lib/data/paper-list.ts). Never read for a page somebody else can open.
CREATE TABLE IF NOT EXISTS paper_lists (
  show_id INTEGER PRIMARY KEY REFERENCES shows(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lines   TEXT NOT NULL,                     -- JSON: [[booth, name], ...]
  at      TEXT NOT NULL
);

-- "Your table in three minutes": which card came of which line on the phone, so that a line sent twice is one card (src/lib/data/quick.ts).
-- One row per table and not per card: ten cards are ten updates of it, and no index to write.
CREATE TABLE IF NOT EXISTS quick_tables (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  lines          TEXT NOT NULL DEFAULT '{}'    -- JSON: the phone's key of a line -> cards.id, 0 when it was taken out again
);

-- Of the cards that were typed as a line before lines were read as they are now, by vendor, until they answered (src/lib/data/read-again.ts).
-- Written once, when a database is first opened by the code that reads them better (src/lib/db/read-again.ts).
CREATE TABLE IF NOT EXISTS read_again (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  moved   TEXT NOT NULL,                      -- JSON: cards.id[], went to Non-sport by themselves
  cards   TEXT NOT NULL                       -- JSON: cards.id[], the name could be read better
);

-- Cards that a vendor has twice, because a list was pasted again after lines were read better (src/lib/data/twice.ts). Until they answered, and
-- then until they have seen it. Written once per database (src/lib/db/read-again.ts).
CREATE TABLE IF NOT EXISTS card_twins (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pairs   TEXT NOT NULL,                      -- JSON: [cards.id of the older one, cards.id of the one from the list][]
  undo    TEXT NOT NULL DEFAULT '[]'          -- JSON: Done[], what each pair was before
);

-- Which card came of which line of a pasted list, by its words without how many and without a price: the same list again adds nothing twice
-- (src/lib/data/list-lines.ts). For the owner alone.
CREATE TABLE IF NOT EXISTS list_lines (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  words   TEXT NOT NULL,
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, words)
);
CREATE INDEX IF NOT EXISTS list_lines_card ON list_lines(card_id);

-- Cards a vendor took out of a case: when each had been put in, so that one that is put back is not new (src/lib/fresh/rule.ts). One row per case.
CREATE TABLE IF NOT EXISTS case_out (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  cards          TEXT NOT NULL DEFAULT '[]',   -- JSON: [cards.id, show_cards.added_at, location, at_table, show_cards.id, cards.created_at][]. Older ones end sooner
  top            INTEGER NOT NULL DEFAULT 0    -- the highest show_cards.id in there: a new entry gets a higher one, so that this card can have its own again
);
-- The highest number a row of a table ever had that is gone now: the next one gets a higher one. Without it a sold card got the number of another
-- one of the same table, on people's walks and in links, when its vendor had left the show and come back (nextEntry in src/lib/data/case-out.ts).
-- A new card got the place of a deleted one on a sell list (src/lib/db/numbers.ts).
CREATE TABLE IF NOT EXISTS numbers_used (
  what TEXT PRIMARY KEY,                       -- 'show_cards', 'cards': NUMBERED below
  top  INTEGER NOT NULL
);
-- What was about such a card and went with its entry, until it is put back: other people's walks, conversations and lists. LINKS in case-out.ts.
CREATE TABLE IF NOT EXISTS out_links (
  show_card_id INTEGER NOT NULL,               -- no reference: there is no entry at the moment
  what         TEXT NOT NULL,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref          INTEGER NOT NULL DEFAULT 0,     -- the row it was in, when that has a number
  had          TEXT NOT NULL DEFAULT '',       -- JSON: what was in it
  PRIMARY KEY (show_card_id, what, user_id, ref)
);
CREATE INDEX IF NOT EXISTS out_links_user ON out_links(user_id);
CREATE INDEX IF NOT EXISTS out_links_word ON out_links(what) WHERE what = 'word';

-- Cards typed for this show and saved, but not put in the case yet, until the vendor says so or that they stay out (src/lib/data/waiting.ts).
CREATE TABLE IF NOT EXISTS case_waiting (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  cards          TEXT NOT NULL                 -- JSON: cards.id[]
);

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
  added_at       TEXT NOT NULL DEFAULT '',   -- '' = before this was written down
  moved_at       TEXT NOT NULL DEFAULT '',   -- when the vendor last said that it is somewhere else. '' = never, or before this was written down
  lent           INTEGER NOT NULL DEFAULT 0, -- a row of lent_cards: the card is not the vendor's. For as long as the entry is there
  at_table       TEXT NOT NULL DEFAULT '',   -- one of the tables show_vendors.booth names. '' = not said, and always for a vendor with one table
  held           INTEGER NOT NULL DEFAULT 0, -- several copies: how many the vendor put aside by hand (src/lib/data/copies.ts). Of one that went: 1 = it was put aside. A single card is just 'reserved'
  gone_at        TEXT NOT NULL DEFAULT '',   -- when it was marked sold or traded in this case. '' = it is there, it was marked in another case, or before this was written down
  gone_by        INTEGER REFERENCES users(id) ON DELETE SET NULL, -- the helper who marked it. NULL = the vendor
  gone_with      INTEGER NOT NULL DEFAULT 0, -- several copies in one sale: the entry that stands for all of them (src/lib/data/playset.ts). 0 = it went alone, or it is that entry
  part           INTEGER NOT NULL DEFAULT 0, -- several copies: how many of them are in this case, the rest being at another show that day (src/lib/data/same-day.ts). 0 = all. Of one that went: 1 = it was one of so many
  away           INTEGER NOT NULL DEFAULT 0, -- 1 = 'reserved' because the last free copy is held at another show that day. Goes with that hold
  UNIQUE (show_vendor_id, card_id)
);
CREATE INDEX IF NOT EXISTS show_cards_card ON show_cards(card_id);
-- What went is a small part of all: whether a card did (MARKED_GONE in src/lib/data/handed.ts) is asked of 40,000 at once, and what went at a table for all shows.
CREATE INDEX IF NOT EXISTS show_cards_gone ON show_cards(card_id) WHERE status IN ('sold','traded');
CREATE INDEX IF NOT EXISTS show_cards_went ON show_cards(show_vendor_id) WHERE status IN ('sold','traded');
-- "Case A is at E01": what a vendor with several tables said about a place in their file (shop_marks.place), for the cards that come next.
CREATE TABLE IF NOT EXISTS case_places (
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  place          TEXT NOT NULL,
  at_table       TEXT NOT NULL,
  PRIMARY KEY (show_vendor_id, place)
);

-- That a card was sold or traded is its entry's status. The entry went, because its vendor left the show, took the card out, or the show was
-- deleted: this says it from then on (src/lib/data/kept-sales.ts). Joining the show again puts the entry back.
CREATE TABLE IF NOT EXISTS sales_kept (
  card_id  INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  show_id  INTEGER REFERENCES shows(id) ON DELETE SET NULL,
  status   TEXT NOT NULL CHECK (status IN ('sold','traded')),
  at       TEXT NOT NULL,
  marked   INTEGER NOT NULL DEFAULT 1, -- 0: it was marked in another case, and here with it
  by_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  booth    TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL,
  added_at TEXT NOT NULL,
  held     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sales_kept_show ON sales_kept(show_id);

-- "Clemente out, Koufax in": which card came for one that was traded at the table (src/lib/data/took-in.ts). Only its owner sees that.
CREATE TABLE IF NOT EXISTS took_in (
  card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE, -- the one that went
  came_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS took_in_came ON took_in(came_id);

-- "Hold this, I'm coming to see it."
CREATE TABLE IF NOT EXISTS reservations (
  id           INTEGER PRIMARY KEY,
  show_card_id INTEGER NOT NULL REFERENCES show_cards(id) ON DELETE CASCADE,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note         TEXT NOT NULL DEFAULT '',
  eta          TEXT NOT NULL DEFAULT '',     -- free text: 'Saturday ~2pm'
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined','cancelled','completed')),
  outcome      TEXT NOT NULL DEFAULT '',     -- completed: 'sold'/'traded' to this person, or 'available' (they came, no sale). '' = the vendor did not say
  was          TEXT NOT NULL DEFAULT '',     -- a sale ended it: 'pending' or 'confirmed' before that, for "Undo" (src/lib/data/hold-news.ts)
  asked_with   INTEGER NOT NULL DEFAULT 0,   -- several cards in one request: the id of its first hold, on every one of them. 0 = asked for alone
  not_me       TEXT NOT NULL DEFAULT '',     -- "That wasn't me": the outcome the vendor had said, or 'trade' when it is trades.says. The hold is 'cancelled' then, and counts for nobody
  asks         INTEGER NOT NULL DEFAULT 1,   -- how many copies they asked for
  copies       INTEGER NOT NULL DEFAULT 1,   -- how many it is about now: asked for while it waits, kept once the vendor said yes, taken once it is completed
  kept         INTEGER NOT NULL DEFAULT 0,   -- how many were kept before a sale took some or all of them, for "Undo"
  want_id      INTEGER NOT NULL DEFAULT 0,   -- the want of theirs that needs several of it. For its owner's list alone, no vendor reads it
  want_took    INTEGER NOT NULL DEFAULT 0,   -- how many the sale took off that want
  want_also    TEXT NOT NULL DEFAULT '',     -- and off the other wants this card answers, as JSON: src/lib/data/want-also.ts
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
  asks         INTEGER,                      -- the starter's message that the vendor has not answered. 0 = none, or "No answer needed". NULL = from before this column, see OPEN_QUESTION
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

-- What a collector is hunting for. query is free text, matched like a card search (src/lib/data/want-match.ts).
CREATE TABLE IF NOT EXISTS wants (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query      TEXT NOT NULL,
  form       TEXT NOT NULL DEFAULT 'any' CHECK (form IN ('any','graded','raw')),
  min_grade  REAL,                              -- lowest grade that counts; NULL = no minimum. Only with form 'graded'
  show_id    INTEGER REFERENCES shows(id) ON DELETE CASCADE,  -- NULL = any show
  paused     INTEGER NOT NULL DEFAULT 0,        -- 1 = kept on the list, but no alerts and not counted for vendors. 2 = bought: the same, and off the list
  note       TEXT NOT NULL DEFAULT '',          -- "For Tom": for its owner alone, no vendor and no friend sees it
  copies     INTEGER NOT NULL DEFAULT 1,        -- how many of them they still need
  game       TEXT NOT NULL DEFAULT '',          -- 'magic': pasted with a deck of that game, and only its cards count (src/lib/wants/deck.ts)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS wants_user ON wants(user_id);
CREATE INDEX IF NOT EXISTS wants_show ON wants(show_id);
-- "I bought it", from the one who bought. For their eyes alone, and without an amount. The columns: src/lib/data/bought.ts.
CREATE TABLE IF NOT EXISTS bought (
  id             INTEGER PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tap            TEXT NOT NULL,
  show_id        INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  show_card_id   INTEGER NOT NULL,
  want_id        INTEGER REFERENCES wants(id) ON DELETE SET NULL,
  took           TEXT NOT NULL DEFAULT '',
  name           TEXT NOT NULL,
  line           TEXT NOT NULL DEFAULT '',
  label          TEXT NOT NULL DEFAULT '',
  show_vendor_id INTEGER NOT NULL DEFAULT 0,
  vendor         TEXT NOT NULL DEFAULT '',
  booth          TEXT NOT NULL DEFAULT '',
  whom           TEXT NOT NULL DEFAULT '',
  at             TEXT NOT NULL,
  hold           TEXT NOT NULL DEFAULT '',   -- their hold on it that ended with this: '12 pending'
  ticked         TEXT NOT NULL DEFAULT '',   -- the numbers of their sets it ticked off: '4 9,7 9' is #9 in the sets 4 and 7
  walk           TEXT NOT NULL DEFAULT '',   -- their place and first stop before and after it, for "Undo": '[["A08",12],["A08",30]]'
  copies         INTEGER NOT NULL DEFAULT 1, -- how many they bought
  card_id        INTEGER REFERENCES cards(id) ON DELETE SET NULL,  -- "Add to my cards": where it is in My cards
  facts          TEXT NOT NULL DEFAULT '',   -- what is printed on it, as JSON, because it can leave the case. No cert number: only its seller can say whose slab it is
  UNIQUE (user_id, tap)
);
CREATE INDEX IF NOT EXISTS bought_show ON bought(user_id, show_id);

-- Things to tell one person, shown on /alerts. Any feature may add rows: only through notify() (src/lib/data/notifications.ts).
CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,                     -- which feature it came from, e.g. 'want'
  text       TEXT NOT NULL,
  href       TEXT NOT NULL DEFAULT '',          -- path on this site, or ''
  dedupe_key TEXT,                              -- at most one row per user and key; NULL = never a repeat
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  read_at    TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe ON notifications(user_id, dedupe_key);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS notifications_unread ON notifications(user_id) WHERE read_at IS NULL;

-- Trade proposals. One row per version: a counter-offer is a new row whose parent_id is the version it answers and whose
-- root_id is the first one. attendee_id gives cards from their own collection, vendor_id gives cards from their case.
-- There is no money here on purpose: any difference is settled at the table.
CREATE TABLE IF NOT EXISTS trades (
  id          INTEGER PRIMARY KEY,
  thread_id   INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  show_id     INTEGER REFERENCES shows(id) ON DELETE SET NULL,
  attendee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vendor_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  proposer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- who sent this version; the other side answers
  root_id     INTEGER REFERENCES trades(id) ON DELETE CASCADE,          -- NULL on the first version
  parent_id   INTEGER REFERENCES trades(id) ON DELETE CASCADE,
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','accepted','declined','withdrawn','countered','cancelled','completed')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  says        TEXT NOT NULL DEFAULT '',        -- attendee_id, after the vendor's "Trade done": 'yes', or 'no' (the trade is 'cancelled' then, and counts for nobody). 'yes' while it is 'accepted': they said it first, and the vendor has not answered
  has_by      INTEGER NOT NULL DEFAULT 0,     -- whoever says, after the other side stopped it, that the other one has their card. 0: nobody, or they have it again
  has_at      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS trades_thread ON trades(thread_id);
CREATE INDEX IF NOT EXISTS trades_attendee ON trades(attendee_id);
CREATE INDEX IF NOT EXISTS trades_vendor ON trades(vendor_id);
-- The cards in one version. The details are copied when it is sent, so a proposal keeps saying what was offered after a
-- card is edited or deleted, and the vendor sees nothing of the attendee's collection but these rows.
CREATE TABLE IF NOT EXISTS trade_cards (
  id             INTEGER PRIMARY KEY,
  trade_id       INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
  side           TEXT NOT NULL CHECK (side IN ('attendee','vendor')),   -- who gives the card
  card_id        INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  show_card_id   INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,  -- vendor side only
  reservation_id INTEGER REFERENCES reservations(id) ON DELETE SET NULL, -- the hold, once accepted
  made_hold      INTEGER NOT NULL DEFAULT 0,  -- 1: accepting the trade confirmed that hold, so calling the trade off ends it
  cert_number    TEXT NOT NULL DEFAULT '',    -- copied when both agreed. Before that nobody is shown one
  name           TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT '',
  set_name       TEXT NOT NULL DEFAULT '',
  card_number    TEXT NOT NULL DEFAULT '',
  year           INTEGER,
  variant        TEXT NOT NULL DEFAULT '',
  condition      TEXT NOT NULL DEFAULT '',
  grader         TEXT NOT NULL DEFAULT '',
  grade          TEXT NOT NULL DEFAULT '',
  image_url      TEXT NOT NULL DEFAULT '',
  back_at        TEXT NOT NULL DEFAULT '',    -- since when whoever got it says that they gave it back (src/lib/data/given-back.ts)
  back_ok        TEXT NOT NULL DEFAULT ''     -- 'yes': it is with its owner again, by the owner's own yes
);
CREATE INDEX IF NOT EXISTS trade_cards_trade ON trade_cards(trade_id);
CREATE INDEX IF NOT EXISTS trade_cards_card ON trade_cards(card_id);
CREATE INDEX IF NOT EXISTS trade_cards_show_card ON trade_cards(show_card_id);
-- Every step of a trade is also a message in its thread (so unread counts and previews need nothing new). This says which
-- step a message stands for, so the thread can draw a card or a line instead of a bubble.
CREATE TABLE IF NOT EXISTS trade_messages (
  message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  trade_id   INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
  event      TEXT NOT NULL                    -- proposed, or the status the trade changed to
);
CREATE INDEX IF NOT EXISTS trade_messages_trade ON trade_messages(trade_id);

-- The hall layout of a show, drawn by its organizer. Shows without one have no row.
CREATE TABLE IF NOT EXISTS show_maps (
  show_id    INTEGER PRIMARY KEY REFERENCES shows(id) ON DELETE CASCADE,
  layout     TEXT NOT NULL,                  -- JSON, see FloorMap in src/lib/floormap
  updated_at TEXT NOT NULL
);

-- "Bring it, I'll come see it": a light promise from an attendee about a card that is not at the show (src/lib/data/bring.ts).
-- status: waiting = the vendor has not decided; coming / staying = what they were last told; gone = sold or traded;
-- closed = the vendor packed up after the show.
CREATE TABLE IF NOT EXISTS bring_requests (
  id           INTEGER PRIMARY KEY,
  show_card_id INTEGER NOT NULL REFERENCES show_cards(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visit_day    TEXT NOT NULL DEFAULT '',     -- YYYY-MM-DD, a day of the show, or '' = any day
  visit_time   TEXT NOT NULL DEFAULT '',     -- HH:MM on the show's clock, or '' = any time
  status       TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','coming','staying','gone','closed')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (show_card_id, user_id)
);
CREATE INDEX IF NOT EXISTS bring_requests_user ON bring_requests(user_id);
-- The vendor's ticks on the packing list. No row = not decided yet. show_cards.location stays the truth about where a card
-- is: a tick that no longer agrees with it stops counting (src/lib/data/pack.ts).
CREATE TABLE IF NOT EXISTS pack_marks (
  show_card_id  INTEGER PRIMARY KEY REFERENCES show_cards(id) ON DELETE CASCADE,
  decision      TEXT NOT NULL DEFAULT '' CHECK (decision IN ('','packed','home')),
  back_day      TEXT NOT NULL DEFAULT '',    -- packing up: the show's date when it went back in the box, '' = not yet
  prev_location TEXT NOT NULL DEFAULT '',    -- where it was before the first tick, for undo
  marked_at     TEXT NOT NULL,               -- when it was tapped (not when it arrived: a phone may be offline)
  device        TEXT NOT NULL DEFAULT '',    -- which browser tapped, and its own clock: orders taps from one phone exactly
  device_clock  INTEGER NOT NULL DEFAULT 0
);

-- The ask log: what people searched for at a show, one row per person and question. See src/lib/data/asks.ts.
-- asker is a one-way hash of a random visit cookie and the show id, never an account. Deleted 60 days after the show.
CREATE TABLE IF NOT EXISTS show_asks (
  show_id  INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  key      TEXT NOT NULL,                    -- the words in one normal form and order, so every wording groups together
  asker    TEXT NOT NULL,
  words    TEXT NOT NULL,                    -- the same words in the order they were typed
  category TEXT NOT NULL DEFAULT '',
  found    INTEGER NOT NULL DEFAULT 0,       -- 1: a card at the show matched when they last asked
  asked_at TEXT NOT NULL,
  PRIMARY KEY (show_id, key, asker)
);
CREATE INDEX IF NOT EXISTS show_asks_asker ON show_asks(show_id, asker);

-- "Walk my list" (src/lib/data/walk.ts). Stops are worked out on every request; only what the person did is kept.
-- One row per person and show: the booth they are at ('' = they have not said, '@' = the entrance) and the vendor they are walking to. Both count
-- only on that day.
CREATE TABLE IF NOT EXISTS walks (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id     INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  here        TEXT NOT NULL DEFAULT '',      -- a label on the show's map
  next_vendor INTEGER,                       -- show_vendors.id
  day         TEXT NOT NULL DEFAULT '',      -- YYYY-MM-DD where the show is
  updated_at  TEXT NOT NULL,
  dug         TEXT NOT NULL DEFAULT '',      -- show_vendors.id of the tables whose boxes they have been through: "12,40"
  chosen      TEXT NOT NULL DEFAULT '',      -- "Go here first": the stops they put before the shortest way, in that order. Also before the show, and whatever the day
  PRIMARY KEY (user_id, show_id)
);
-- Cards somebody added to their walk by hand (saved_at) and cards they have been to see (done_at).
CREATE TABLE IF NOT EXISTS walk_cards (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_card_id INTEGER NOT NULL REFERENCES show_cards(id) ON DELETE CASCADE,
  saved_at     TEXT,
  done_at      TEXT,
  for_show     INTEGER,                      -- added by a vendor to buy for this later show (src/lib/data/shopping.ts)
  hole         INTEGER NOT NULL DEFAULT 0,   -- 1: it was a number missing from a set of theirs when they added it (src/lib/data/have-now.ts)
  PRIMARY KEY (user_id, show_card_id)
);
CREATE INDEX IF NOT EXISTS walk_cards_show_card ON walk_cards(show_card_id);
-- Taps that have done what they were for, so that one sent again after a lost signal does nothing (src/lib/data/once.ts). Two days.
CREATE TABLE IF NOT EXISTS taps (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id      TEXT NOT NULL,
  at      TEXT NOT NULL,
  answer  TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
-- Vendors put off with "Skip for now".
CREATE TABLE IF NOT EXISTS walk_skips (
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  skipped_at     TEXT NOT NULL,
  stops          TEXT NOT NULL DEFAULT '',   -- which stops of a shop with several tables (stopAt in src/lib/booths.ts): "4294967301,8589934597". '' = all
  PRIMARY KEY (user_id, show_vendor_id)
);
CREATE INDEX IF NOT EXISTS walk_skips_vendor ON walk_skips(show_vendor_id);
-- What their route has shown them, in words, to say so when a card sells or leaves its case. No foreign key on the card:
-- the row has to outlive it.
CREATE TABLE IF NOT EXISTS walk_seen (
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id        INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  show_card_id   INTEGER NOT NULL,
  show_vendor_id INTEGER NOT NULL,
  title          TEXT NOT NULL,
  vendor         TEXT NOT NULL,
  booth          TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id, show_card_id)
);

-- The PC trail (src/lib/data/trail.ts, stamps.ts): personal collection cards as exhibits, and stamps for seeing them.
-- The owner's few words for a card's placard. Public. '' = they were asked and said no, so do not ask again.
CREATE TABLE IF NOT EXISTS card_stories (
  card_id    INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  story      TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
-- Somebody stood in front of the card. Details are copied, so the log outlives the case, the card and the vendor.
-- One per person, card and show. Private to the person: everybody else only ever gets a count.
CREATE TABLE IF NOT EXISTS stamps (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id     INTEGER REFERENCES shows(id) ON DELETE SET NULL,
  card_id     INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  vendor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  seen_at     TEXT NOT NULL,
  show_name   TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  booth       TEXT NOT NULL DEFAULT '',
  name        TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT '',
  set_name    TEXT NOT NULL DEFAULT '',
  card_number TEXT NOT NULL DEFAULT '',
  year        INTEGER,
  variant     TEXT NOT NULL DEFAULT '',
  condition   TEXT NOT NULL DEFAULT '',
  grader      TEXT NOT NULL DEFAULT '',
  grade       TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS stamps_once ON stamps(user_id, show_id, card_id);
CREATE INDEX IF NOT EXISTS stamps_card ON stamps(card_id);
CREATE INDEX IF NOT EXISTS stamps_show ON stamps(show_id);
CREATE INDEX IF NOT EXISTS stamps_vendor ON stamps(vendor_id);
-- Wrong stamp codes, counted per person (or per card or show for somebody signed out) over a few minutes.
CREATE TABLE IF NOT EXISTS stamp_tries (
  bucket TEXT PRIMARY KEY,
  since  INTEGER NOT NULL,                   -- ms since 1970
  wrong  INTEGER NOT NULL
);
-- Wrong passwords and new accounts, counted for ten minutes (src/lib/data/sign-in-limit.ts). bucket is a keyed hash: no emails or
-- network addresses are kept.
CREATE TABLE IF NOT EXISTS sign_in_tries (
  bucket TEXT PRIMARY KEY,
  since  INTEGER NOT NULL,                   -- ms since 1970
  wrong  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sign_in_tries_since ON sign_in_tries(since);
-- Random keys made on first use. Never sent anywhere.
CREATE TABLE IF NOT EXISTS app_secrets (
  name  TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Trade loops (src/lib/data/loops.ts): A gives to B, B gives to C, C gives to A. Loops are worked out from want lists and
-- cards on every request; a row exists only from the moment somebody says yes to one.
-- Cards an attendee would trade at one show. This is their opt-in: no rows, no part in any loop.
CREATE TABLE IF NOT EXISTS loop_offers (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  card_id    INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id, card_id)
);
CREATE INDEX IF NOT EXISTS loop_offers_show ON loop_offers(show_id);
CREATE INDEX IF NOT EXISTS loop_offers_card ON loop_offers(card_id);
-- Vendors take part with their public case. A row here is one who does not want to at this show.
CREATE TABLE IF NOT EXISTS loop_optouts (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, show_id)
);
-- "Not for me": this person is not asked again at this show to give this card for that one, whoever else is in it.
CREATE TABLE IF NOT EXISTS loop_passes (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id      INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  give_card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  get_card_id  INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, show_id, give_card_id, get_card_id)
);
CREATE INDEX IF NOT EXISTS loop_passes_show ON loop_passes(show_id);
CREATE INDEX IF NOT EXISTS loop_passes_give ON loop_passes(give_card_id);
CREATE INDEX IF NOT EXISTS loop_passes_get ON loop_passes(get_card_id);
-- status: open = somebody has not answered; agreed = everyone said yes and the cards are held; done = swapped; off = see ended.
CREATE TABLE IF NOT EXISTS loops (
  id             INTEGER PRIMARY KEY,
  show_id        INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  key            TEXT NOT NULL,               -- the card ids in giving order, smallest first: names the loop
  size           INTEGER NOT NULL,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','agreed','done','off')),
  ended          TEXT NOT NULL DEFAULT '',    -- declined, expired, card, cancelled
  ended_text     TEXT NOT NULL DEFAULT '',    -- what everyone in it is told; never who said no
  host_vendor_id INTEGER REFERENCES show_vendors(id) ON DELETE SET NULL,  -- the booth to meet at
  meet_day       TEXT NOT NULL DEFAULT '',    -- YYYY-MM-DD on the show's calendar, once agreed
  meet_minute    INTEGER,                     -- minutes after midnight there
  expires_at     TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
-- Two people who say yes to the same loop at the same moment end up in one loop.
CREATE UNIQUE INDEX IF NOT EXISTS loops_live_key ON loops(show_id, key) WHERE status IN ('open','agreed');
CREATE INDEX IF NOT EXISTS loops_show ON loops(show_id, status);
-- One row per person: the card they give, to whom, and their answer.
CREATE TABLE IF NOT EXISTS loop_legs (
  loop_id        INTEGER NOT NULL REFERENCES loops(id) ON DELETE CASCADE,
  pos            INTEGER NOT NULL,
  giver_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id        INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  from_case      INTEGER NOT NULL,            -- 1: from a vendor's case. 0: an attendee's own card
  show_card_id   INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  reservation_id INTEGER REFERENCES reservations(id) ON DELETE SET NULL,
  made_hold      INTEGER NOT NULL DEFAULT 0,  -- 1: the loop made that hold, so ending the loop ends it
  title          TEXT NOT NULL,               -- kept, so an ended loop still says what it was
  answer         TEXT NOT NULL DEFAULT '' CHECK (answer IN ('','yes','no')),
  says           TEXT NOT NULL DEFAULT '',    -- 'yes': the giver says that the cards went round. Only then does theirs count as traded. 'back': they said so and took it back, after somebody else's no. 'has': it was stopped, and whoever was to get the card has it. 'got': they have it again
  said_at        TEXT NOT NULL DEFAULT '',    -- when they said that, or that you did not swap
  grader         TEXT NOT NULL DEFAULT '',    -- with the number: as they were when everybody was in. Before that nobody is shown one
  cert_number    TEXT NOT NULL DEFAULT '',
  wrong_at       TEXT NOT NULL DEFAULT '',    -- since when the receiver says that it is not the card you agreed on. '': they do not say so, or it is settled
  wrong_says     TEXT NOT NULL DEFAULT '',    -- what the giver answers to that: 'yes' or 'no'
  wrong_says_at  TEXT NOT NULL DEFAULT '',
  back_at        TEXT NOT NULL DEFAULT '',    -- when the receiver said that they gave the card back (src/lib/data/given-back.ts)
  back_says      TEXT NOT NULL DEFAULT '',    -- what the giver answers to that: 'yes' (only then it is theirs again) or 'no'
  back_says_at   TEXT NOT NULL DEFAULT '',
  got            TEXT NOT NULL DEFAULT '',    -- what the receiver answers to 'has': 'yes' or 'no'
  got_at         TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (loop_id, pos)
);
CREATE INDEX IF NOT EXISTS loop_legs_giver ON loop_legs(giver_id);
CREATE INDEX IF NOT EXISTS loop_legs_receiver ON loop_legs(receiver_id);
CREATE INDEX IF NOT EXISTS loop_legs_card ON loop_legs(card_id);
CREATE INDEX IF NOT EXISTS loop_legs_show_card ON loop_legs(show_card_id);
CREATE INDEX IF NOT EXISTS loop_legs_reservation ON loop_legs(reservation_id);

-- "Finish my set" (src/lib/data/sets.ts). Which set a card is from and which pocket it fills there, read from its set name
-- and number (src/lib/sets/identify.ts) and written with every card, like card_search. '' = it does not say.
CREATE TABLE IF NOT EXISTS card_slots (
  card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  set_key TEXT NOT NULL DEFAULT '',          -- e.g. 'pokemon:base set'
  slot    TEXT NOT NULL DEFAULT '',          -- e.g. '4' for 4/102, 'tg12' for TG12/TG30
  total   INTEGER,                           -- 102 in 4/102
  v       INTEGER NOT NULL                   -- which version of the rules worked it out
);
CREATE INDEX IF NOT EXISTS card_slots_set ON card_slots(set_key, slot);
-- The sets a person is building. status 'off': they said not this one, or stopped; it is not suggested again.
CREATE TABLE IF NOT EXISTS set_chases (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  set_key    TEXT NOT NULL,
  name       TEXT NOT NULL,
  total      INTEGER,                        -- the count on the cards; NULL = the cards do not say
  checklist  TEXT NOT NULL DEFAULT '',       -- numbers they typed, short form ('1-44, 46-132'); wins over total
  printing   TEXT NOT NULL DEFAULT 'any' CHECK (printing IN ('any','first','unlimited','reverse')),
  secrets    INTEGER NOT NULL DEFAULT 0,     -- 1: cards numbered above the count are part of it too
  status     TEXT NOT NULL DEFAULT 'on' CHECK (status IN ('on','off')),
  note       TEXT NOT NULL DEFAULT '',       -- like wants.note
  created_at TEXT NOT NULL,
  UNIQUE (user_id, set_key)
);
CREATE INDEX IF NOT EXISTS set_chases_key ON set_chases(set_key);
-- Pockets ticked off by hand ("I have it"), for a card that is not in their collection here.
CREATE TABLE IF NOT EXISTS set_ticks (
  chase_id INTEGER NOT NULL REFERENCES set_chases(id) ON DELETE CASCADE,
  slot     TEXT NOT NULL,
  at       TEXT NOT NULL,
  PRIMARY KEY (chase_id, slot)
);
-- Card names of a set from TCGdex, kept so the network is asked rarely and never waited for.
CREATE TABLE IF NOT EXISTS set_lists (
  set_key    TEXT PRIMARY KEY,
  outcome    TEXT NOT NULL CHECK (outcome IN ('hit','miss','error')),
  name       TEXT NOT NULL DEFAULT '',
  official   INTEGER,                        -- the count printed on its cards
  cards      TEXT NOT NULL DEFAULT '{}',     -- JSON: slot -> name
  checked_at TEXT NOT NULL
);

-- The handshake (src/lib/data/handshake.ts): a visitor shows one vendor the cards the two of them should talk about.
-- A row exists only while they are showing it. Ending it, or its time running out, deletes everything but a count per card. One per visitor: they
-- stand at one table at a time. AUTOINCREMENT, so an id left on a screen never means the next visitor's list.
CREATE TABLE IF NOT EXISTS handshakes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  visitor_id     INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  started_at     TEXT NOT NULL,
  expires_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS handshakes_vendor ON handshakes(show_vendor_id);
-- The cards the visitor left ticked, and nothing that turned up later. show_card_id NULL = one of the visitor's own cards.
CREATE TABLE IF NOT EXISTS handshake_cards (
  handshake_id INTEGER NOT NULL REFERENCES handshakes(id) ON DELETE CASCADE,
  card_id      INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  show_card_id INTEGER REFERENCES show_cards(id) ON DELETE CASCADE,
  reason       TEXT NOT NULL,                -- why it is on the list, as the visitor was told the vendor would read it
  outcome      TEXT NOT NULL DEFAULT '',     -- 'sold': the vendor sold it to this visitor from the list
  PRIMARY KEY (handshake_id, card_id)
);
CREATE INDEX IF NOT EXISTS handshake_cards_card ON handshake_cards(card_id);
CREATE INDEX IF NOT EXISTS handshake_cards_show_card ON handshake_cards(show_card_id);
-- How many lists a card of a case has been on at the table, for the vendor's own look back (src/lib/data/recap.ts). A number:
-- whose lists they were is gone with the handshake.
CREATE TABLE IF NOT EXISTS handshake_counts (
  show_card_id INTEGER PRIMARY KEY REFERENCES show_cards(id) ON DELETE CASCADE,
  lists        INTEGER NOT NULL
);
-- Vendors who do not want visitors told which of the visitor's own cards they are looking for.
CREATE TABLE IF NOT EXISTS handshake_quiet (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE
);

-- The card passport (src/lib/data/handover.ts, passport.ts). A handover is one copy of a card on its way from one person to
-- another. The giver's own row in cards stays behind as the record of the sale; the receiver gets a new one. This row is also
-- what keeps a card that was handed over from coming back with the giver's next import (from_source, from_key).
CREATE TABLE IF NOT EXISTS handovers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  card_id      INTEGER REFERENCES cards(id) ON DELETE SET NULL,       -- the giver's
  new_card_id  INTEGER REFERENCES cards(id) ON DELETE SET NULL,       -- the receiver's
  show_card_id INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  show_id      INTEGER REFERENCES shows(id) ON DELETE SET NULL,
  deal         TEXT NOT NULL DEFAULT '',     -- 'r:<reservation>', 't:<trade card>', 'l:<loop>:<pos>', 'b:<two binders>:<card>'; '' = by code
  -- open: a code is showing; held: scanned by somebody who has yet to sign in; done; back: undone since; off: never picked up
  status       TEXT NOT NULL CHECK (status IN ('open','held','done','back','off')),
  code         TEXT NOT NULL DEFAULT '',
  old_code     TEXT NOT NULL DEFAULT '',     -- the one before, to tell a late scan from a wrong one
  code_until   TEXT NOT NULL DEFAULT '',
  hold_key     TEXT NOT NULL DEFAULT '',
  hold_until   TEXT NOT NULL DEFAULT '',
  whole        INTEGER NOT NULL DEFAULT 1,   -- 1: it was the giver's only copy
  had          INTEGER NOT NULL DEFAULT 1,   -- how many copies the giver had before
  filed        INTEGER NOT NULL DEFAULT 0,   -- 1: the giver's own app has counted it out since
  from_source  TEXT NOT NULL DEFAULT '',
  from_key     TEXT NOT NULL DEFAULT '',
  title        TEXT NOT NULL DEFAULT '',
  show_name    TEXT NOT NULL DEFAULT '',
  booth        TEXT NOT NULL DEFAULT '',
  from_name    TEXT NOT NULL DEFAULT '',     -- the vendor's public name at that show; '' = a private owner
  to_name      TEXT NOT NULL DEFAULT '',     -- the same for a vendor who got it at their own booth
  sold_at      TEXT NOT NULL,
  done_at      TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL,
  desk_id      INTEGER REFERENCES users(id) ON DELETE SET NULL  -- a card that was in somebody else's case (lent_cards): whose. from_id is its owner
);
CREATE UNIQUE INDEX IF NOT EXISTS handovers_deal ON handovers(deal) WHERE deal <> '';
CREATE UNIQUE INDEX IF NOT EXISTS handovers_code ON handovers(code) WHERE code <> '';
CREATE UNIQUE INDEX IF NOT EXISTS handovers_waiting ON handovers(show_card_id) WHERE status IN ('open','held');
CREATE INDEX IF NOT EXISTS handovers_old ON handovers(old_code) WHERE old_code <> '';
CREATE INDEX IF NOT EXISTS handovers_card ON handovers(card_id);
CREATE INDEX IF NOT EXISTS handovers_new ON handovers(new_card_id);
CREATE INDEX IF NOT EXISTS handovers_to ON handovers(to_id);
CREATE INDEX IF NOT EXISTS handovers_from ON handovers(from_id, from_source, from_key);
CREATE INDEX IF NOT EXISTS handovers_show_card ON handovers(show_card_id);
CREATE INDEX IF NOT EXISTS handovers_show ON handovers(show_id);
-- What a card brought along from its earlier owners. Written once, when it arrives. What happens with its present owner is
-- read from their cases. Names are only ever those of a vendor at a public booth; anyone else is an id, named if they ask to be.
CREATE TABLE IF NOT EXISTS passport_pages (
  id        INTEGER PRIMARY KEY,
  card_id   INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL CHECK (kind IN ('show','move')),
  at        TEXT NOT NULL,                   -- a date for a show, a time for a move
  show_id   INTEGER REFERENCES shows(id) ON DELETE SET NULL,
  show_name TEXT NOT NULL DEFAULT '',
  timezone  TEXT NOT NULL DEFAULT '',
  booth     TEXT NOT NULL DEFAULT '',
  from_name TEXT NOT NULL DEFAULT '',        -- for a show: whose booth
  to_name   TEXT NOT NULL DEFAULT '',
  from_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  to_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  people    INTEGER NOT NULL DEFAULT 0,      -- who came to see it there
  vendors   INTEGER NOT NULL DEFAULT -1,     -- how many had a case there, for when the show itself is gone; -1 = not written down
  disputed  INTEGER NOT NULL DEFAULT 0       -- 1: a move that the giver says never happened
);
CREATE INDEX IF NOT EXISTS passport_pages_card ON passport_pages(card_id);
CREATE INDEX IF NOT EXISTS passport_pages_show ON passport_pages(show_id);
-- How many vendors had a case at a show that is over, from before somebody took theirs away (src/lib/data/show-size.ts). No row: count.
CREATE TABLE IF NOT EXISTS show_sizes (
  show_id INTEGER PRIMARY KEY REFERENCES shows(id) ON DELETE CASCADE,
  vendors INTEGER NOT NULL
);
-- Who stood in front of it before it arrived. Private: only ever read as a number, so nobody is counted twice.
CREATE TABLE IF NOT EXISTS passport_visitors (
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, user_id)
);
CREATE INDEX IF NOT EXISTS passport_visitors_user ON passport_visitors(user_id);
-- People who chose to be named in passports. Everybody else is "a collector".
CREATE TABLE IF NOT EXISTS passport_names (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
);

-- The shared demo only (src/lib/demo/seed.ts): which pieces of example content this database has been given ("trades"), and which
-- accounts were added with one ("user:12"). A piece listed here never runs again.
CREATE TABLE IF NOT EXISTS demo_pieces (
  key TEXT PRIMARY KEY,
  at  TEXT NOT NULL
);

-- When the doors open and close (src/lib/data/hours.ts), minutes after midnight where the show is. By day of the show (0 = the
-- first), so the times move along when its dates do. No row, or NULL: the organizer has not said.
CREATE TABLE IF NOT EXISTS show_hours (
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  day_no  INTEGER NOT NULL,
  opens   INTEGER,
  closes  INTEGER,
  demo    INTEGER NOT NULL DEFAULT 0,        -- 1: the demo show, whose doors are always about an hour from closing. 2: see before-state.ts
  PRIMARY KEY (show_id, day_no)
);
-- Last call (src/lib/data/called.ts, last-call.ts): cards a vendor would rather talk about than carry home. It counts on that
-- day only, until the doors close; nothing has to clear it. There is no amount here on purpose: it means "come and talk".
CREATE TABLE IF NOT EXISTS last_calls (
  show_card_id INTEGER PRIMARY KEY REFERENCES show_cards(id) ON DELETE CASCADE,
  day          TEXT NOT NULL,                -- YYYY-MM-DD where the show is
  called_at    TEXT NOT NULL
);
-- When the people with a match were last looked up, so page visits do it once and not every time.
CREATE TABLE IF NOT EXISTS last_call_sweeps (
  show_id  INTEGER PRIMARY KEY REFERENCES shows(id) ON DELETE CASCADE,
  day      TEXT NOT NULL,
  swept_at TEXT NOT NULL
);
-- Cards a signed-in person opened. Private: read back to them ("You had a look at it"), and to its vendor only as "nobody has
-- asked about it yet". Deleted 60 days after the show.
CREATE TABLE IF NOT EXISTS card_looks (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_card_id INTEGER NOT NULL REFERENCES show_cards(id) ON DELETE CASCADE,
  looked_at    TEXT NOT NULL,
  PRIMARY KEY (user_id, show_card_id)
);
CREATE INDEX IF NOT EXISTS card_looks_card ON card_looks(show_card_id);

-- "Be my eyes" (src/lib/data/eyes.ts): somebody asks for a second pair of eyes on a card in a case there.
-- status: open; answered = a looker has said what they saw; cancelled = by the asker; declined = by the vendor; gone = the card
-- (see ended: sold, traded, home, out); closed = the doors did; hidden = the question was reported. The card's name is copied, so an
-- answer still says what it was about. AUTOINCREMENT, so an address in an old alert never means a later request.
CREATE TABLE IF NOT EXISTS eyes_requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  show_id      INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  show_card_id INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  vendor_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asker_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  title        TEXT NOT NULL,
  items        TEXT NOT NULL DEFAULT '',     -- up to three keys of ITEMS in src/lib/eyes/items.ts, comma-separated
  question     TEXT NOT NULL DEFAULT '',
  day          TEXT NOT NULL,                -- YYYY-MM-DD where the show is; it ends when the doors close that day
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','cancelled','declined','gone','closed','hidden')),
  ended        TEXT NOT NULL DEFAULT '',
  looker_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- who said "I'll look", or did
  taken_at     TEXT,                         -- it goes back to everybody LOOK_MINUTES after this
  after_it     INTEGER NOT NULL DEFAULT 0,   -- 1: the looker has the card on their own walk; the asker is told
  passing      INTEGER,                      -- 1: somebody who offered to look has the booth on their way. Worked out now and then
  passing_at   TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  reported_by  INTEGER                       -- who reported the question, so that one person cannot stop somebody from asking
);
CREATE INDEX IF NOT EXISTS eyes_requests_show ON eyes_requests(show_id, status);
CREATE INDEX IF NOT EXISTS eyes_requests_open ON eyes_requests(status) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS eyes_requests_card ON eyes_requests(show_card_id);
CREATE INDEX IF NOT EXISTS eyes_requests_asker ON eyes_requests(asker_id);
CREATE INDEX IF NOT EXISTS eyes_requests_looker ON eyes_requests(looker_id);
CREATE INDEX IF NOT EXISTS eyes_requests_vendor ON eyes_requests(vendor_id);
-- What was seen. At most one from somebody at the show and one from the vendor.
CREATE TABLE IF NOT EXISTS eyes_answers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES eyes_requests(id) ON DELETE CASCADE,
  by_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('looker','vendor')),
  verdicts   TEXT NOT NULL DEFAULT '',       -- 'corners:good,cert:unsure'
  note       TEXT NOT NULL DEFAULT '',
  photos     INTEGER NOT NULL DEFAULT 0,     -- how many came with it; the pictures themselves go after 14 days
  thanked_at TEXT,
  hidden_by  INTEGER,                        -- who reported it: nobody sees it from then on. The card's own vendor: its words and pictures only (READABLE in eyes-settle.ts)
  created_at TEXT NOT NULL,
  UNIQUE (request_id, role)
);
CREATE INDEX IF NOT EXISTS eyes_answers_by ON eyes_answers(by_id);
-- Pictures, re-encoded on the phone and cut down to the picture alone here (src/lib/eyes/photo.ts). base64, well under 300 KB a row.
CREATE TABLE IF NOT EXISTS eyes_photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  answer_id  INTEGER NOT NULL REFERENCES eyes_answers(id) ON DELETE CASCADE,
  by_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('image/jpeg','image/webp')),
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  data       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS eyes_photos_answer ON eyes_photos(answer_id);
CREATE INDEX IF NOT EXISTS eyes_photos_by ON eyes_photos(by_id);
CREATE INDEX IF NOT EXISTS eyes_photos_show ON eyes_photos(show_id);
CREATE INDEX IF NOT EXISTS eyes_photos_age ON eyes_photos(created_at);
-- "I'll look at a card for someone if I'm passing", per show. No row: never asked.
CREATE TABLE IF NOT EXISTS eyes_lookers (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,                     -- the show's date when they said so
  PRIMARY KEY (user_id, show_id)
);
CREATE INDEX IF NOT EXISTS eyes_lookers_show ON eyes_lookers(show_id);
-- "Not this time", or gave it back.
CREATE TABLE IF NOT EXISTS eyes_passes (
  request_id INTEGER NOT NULL REFERENCES eyes_requests(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (request_id, user_id)
);
CREATE INDEX IF NOT EXISTS eyes_passes_user ON eyes_passes(user_id);
-- Vendors who would rather not have cards looked at for people who are not there: one card, or the whole case.
CREATE TABLE IF NOT EXISTS eyes_off_cards (
  show_card_id INTEGER PRIMARY KEY REFERENCES show_cards(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS eyes_off_cases (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE
);

-- The warm-up (src/lib/data/taste.ts): what one person said when shown a card, "Would you cross the hall for this?". Private to
-- them: nothing made for vendors, organizers or other visitors may read this table. The card is copied, so that an answer still
-- means something once the card has left its case; show_card_id is only a number then.
CREATE TABLE IF NOT EXISTS taste_answers (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_card_id INTEGER NOT NULL,
  show_id      INTEGER REFERENCES shows(id) ON DELETE SET NULL,
  liked        INTEGER NOT NULL,             -- 1 = yes
  card         TEXT NOT NULL,                -- JSON, see TasteCard in src/lib/taste/traits.ts
  at           TEXT NOT NULL,
  UNIQUE (user_id, show_card_id)
);
CREATE INDEX IF NOT EXISTS taste_answers_show ON taste_answers(show_id);
-- Split the lot (src/lib/data/lots.ts). Cards of one case that go together. While it is 'standing' none of them is held or sold alone.
CREATE TABLE IF NOT EXISTS lots (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  note           TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'standing' CHECK (status IN ('standing','sold','off')),
  looked_at      TEXT NOT NULL DEFAULT '',   -- when a group was last looked for
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lots_case ON lots(show_vendor_id, status);
CREATE TABLE IF NOT EXISTS lot_cards (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  lot_id       INTEGER NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
  show_card_id INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  title        TEXT NOT NULL DEFAULT '',     -- for a sold lot whose card has left the case since
  UNIQUE (lot_id, show_card_id)
);
CREATE INDEX IF NOT EXISTS lot_cards_card ON lot_cards(show_card_id);
-- A group for a lot. asking: not everybody has answered. agreed: all said yes. held: the vendor holds the lot for them.
CREATE TABLE IF NOT EXISTS lot_splits (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  lot_id      INTEGER NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
  size        INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'asking' CHECK (status IN ('asking','agreed','held','done','off')),
  ended       TEXT NOT NULL DEFAULT '',      -- who or what ended it: 'person','vendor','lot','expired'
  ended_text  TEXT NOT NULL DEFAULT '',
  meet_day    TEXT NOT NULL DEFAULT '',
  meet_minute INTEGER,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lot_splits_lot ON lot_splits(lot_id);
CREATE UNIQUE INDEX IF NOT EXISTS lot_splits_one ON lot_splits(lot_id) WHERE status IN ('asking','agreed','held');
CREATE TABLE IF NOT EXISTS lot_split_people (
  split_id INTEGER NOT NULL REFERENCES lot_splits(id) ON DELETE CASCADE,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wanted   TEXT NOT NULL DEFAULT '[]',       -- lot_cards ids they were matched for, as JSON
  answer   TEXT NOT NULL DEFAULT '' CHECK (answer IN ('','yes','no')),
  PRIMARY KEY (split_id, user_id)
);
CREATE INDEX IF NOT EXISTS lot_split_people_user ON lot_split_people(user_id);
-- Who gets which card. No user: nobody has claimed it.
CREATE TABLE IF NOT EXISTS lot_split_cards (
  split_id       INTEGER NOT NULL REFERENCES lot_splits(id) ON DELETE CASCADE,
  lot_card_id    INTEGER NOT NULL REFERENCES lot_cards(id) ON DELETE CASCADE,
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reservation_id INTEGER REFERENCES reservations(id) ON DELETE SET NULL,
  PRIMARY KEY (split_id, lot_card_id)
);
CREATE INDEX IF NOT EXISTS lot_split_cards_card ON lot_split_cards(lot_card_id);
CREATE INDEX IF NOT EXISTS lot_split_cards_user ON lot_split_cards(user_id);
CREATE INDEX IF NOT EXISTS lot_split_cards_hold ON lot_split_cards(reservation_id);
-- Every hold a split ever made, so that lists of holds can show the lot once.
CREATE TABLE IF NOT EXISTS lot_holds (
  reservation_id INTEGER PRIMARY KEY REFERENCES reservations(id) ON DELETE CASCADE,
  split_id       INTEGER NOT NULL REFERENCES lot_splits(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lot_holds_split ON lot_holds(split_id);
-- "My X for your Y", inside a group. One offer per person at a time.
CREATE TABLE IF NOT EXISTS lot_swaps (
  split_id INTEGER NOT NULL REFERENCES lot_splits(id) ON DELETE CASCADE,
  from_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  give     INTEGER NOT NULL REFERENCES lot_cards(id) ON DELETE CASCADE,
  get      INTEGER NOT NULL REFERENCES lot_cards(id) ON DELETE CASCADE,
  PRIMARY KEY (split_id, from_id)
);
CREATE INDEX IF NOT EXISTS lot_swaps_to ON lot_swaps(to_id);
CREATE INDEX IF NOT EXISTS lot_swaps_give ON lot_swaps(give);
CREATE INDEX IF NOT EXISTS lot_swaps_get ON lot_swaps(get);
CREATE INDEX IF NOT EXISTS lot_swaps_from ON lot_swaps(from_id);
-- "I'd take these, find me someone for the rest."
CREATE TABLE IF NOT EXISTS lot_seekers (
  lot_id     INTEGER NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (lot_id, user_id)
);
CREATE INDEX IF NOT EXISTS lot_seekers_user ON lot_seekers(user_id);
CREATE TABLE IF NOT EXISTS lot_seeker_cards (
  lot_card_id INTEGER NOT NULL REFERENCES lot_cards(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (lot_card_id, user_id)
);
CREATE INDEX IF NOT EXISTS lot_seeker_cards_user ON lot_seeker_cards(user_id);
-- "Back in ten" (src/lib/data/away.ts). A vendor has left the table. The time running out ends it too, whether or not ended_at has been written yet.
CREATE TABLE IF NOT EXISTS booth_breaks (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  day            TEXT NOT NULL,                -- YYYY-MM-DD where the show is
  started_at     TEXT NOT NULL,
  back_at        TEXT NOT NULL,
  ended_at       TEXT,
  ended_by       TEXT NOT NULL DEFAULT '' CHECK (ended_by IN ('','tap','table','time')),  -- table: something happened at the table
  stand_in       TEXT NOT NULL DEFAULT '',     -- who watches the table, in the vendor's words
  last_tap       TEXT NOT NULL DEFAULT '',     -- a phone without signal sends the same tap again
  read_at        TEXT,                         -- "While you were away" has been read
  demo           INTEGER NOT NULL DEFAULT 0,   -- 1: worked out from the clock, for the demo show
  by_organizer   INTEGER NOT NULL DEFAULT 0    -- 1: "not here today", said by the show's organizer (src/lib/data/organizer.ts). 2: and taken back by them. 3: "done for today", said by the vendor
);
CREATE INDEX IF NOT EXISTS booth_breaks_vendor ON booth_breaks(show_vendor_id, day);
CREATE UNIQUE INDEX IF NOT EXISTS booth_breaks_open ON booth_breaks(show_vendor_id) WHERE ended_at IS NULL;
-- People an absence matters to: who stood at the table, who wants to hear when the vendor is back, what somebody expected answered.
CREATE TABLE IF NOT EXISTS booth_break_people (
  break_id  INTEGER NOT NULL REFERENCES booth_breaks(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  came_at   TEXT,
  came_for  TEXT NOT NULL DEFAULT '[]',        -- names of cards, as JSON
  remind_at TEXT,                              -- tell them when the vendor is back, at the latest then. NULL: not asked, or told
  answer    TEXT NOT NULL DEFAULT '' CHECK (answer IN ('','wait','later')),
  PRIMARY KEY (break_id, user_id)
);
CREATE INDEX IF NOT EXISTS booth_break_people_user ON booth_break_people(user_id);
-- About when each person's walk gets to each booth, written down whenever they take a step, so a vendor can be told how many are coming.
CREATE TABLE IF NOT EXISTS walk_dues (
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  left_at        TEXT NOT NULL,                -- when they set off on the walk this was worked out for. 'demo': always a few minutes away
  due_at         TEXT NOT NULL,
  PRIMARY KEY (user_id, show_vendor_id)
);
CREATE INDEX IF NOT EXISTS walk_dues_vendor ON walk_dues(show_vendor_id, due_at);
-- For src/lib/data/crowd.ts, all it needs: who has set off in the last two hours, without going through everybody who was there today.
CREATE INDEX IF NOT EXISTS walk_dues_left ON walk_dues(show_vendor_id, left_at, user_id, due_at);
-- Traffic for the aisles (src/lib/data/crowd.ts) reads who is walking at a show. It stores nothing about anybody.
CREATE INDEX IF NOT EXISTS walks_show ON walks(show_id, day);
-- Made-up walkers of the demo show: nobody's account. Each walks a round of these booths, over and over, by the clock.
CREATE TABLE IF NOT EXISTS demo_walkers (
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  n       INTEGER NOT NULL,
  stops   TEXT NOT NULL,                       -- JSON: show_vendors.id, in order
  ahead   INTEGER NOT NULL,                    -- minutes they are ahead of the clock, so they are not all at the same stop
  PRIMARY KEY (show_id, n)
);
-- "What now?" (src/lib/data/what-now.ts): what somebody said "Not now" to, and how pressing it was then (0 to 2). Kept for an hour.
CREATE TABLE IF NOT EXISTS what_now_passed (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id   INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  key       TEXT NOT NULL,
  level     INTEGER NOT NULL DEFAULT 0,
  passed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id, key)
);
CREATE INDEX IF NOT EXISTS what_now_passed_show ON what_now_passed(show_id);
-- The owner's desk (src/lib/data/desk.ts, reports.ts, standing.ts). Accounts that cannot write what others would see: paused by an
-- owner, or gone because the person deleted it (the users row then only holds other people's records together).
CREATE TABLE IF NOT EXISTS accounts_off (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  why     TEXT NOT NULL CHECK (why IN ('paused','gone')),
  note    TEXT NOT NULL DEFAULT '',          -- to the person, in the owner's words
  at      TEXT NOT NULL
);
-- "I don't want to deal with this person." Works both ways. The other one is never told.
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at         TEXT NOT NULL,
  called     TEXT NOT NULL DEFAULT '',         -- blocked at a trade night: the name used there, because the account's was never told
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks(blocked_id);
-- Something somebody found wrong. One per person and thing. target_id is a row of the table that kind is about, and may be gone.
CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  kind        TEXT NOT NULL,                 -- see REPORT_KINDS in src/lib/data/reports.ts
  target_id   INTEGER NOT NULL,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  about_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- whose it is
  words       TEXT NOT NULL DEFAULT '',
  shown       TEXT NOT NULL DEFAULT '{}',    -- JSON: the thing as it was when it was reported, and nothing more
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','left','removed')),
  created_at  TEXT NOT NULL,
  decided_at  TEXT NOT NULL DEFAULT '',
  for_show    INTEGER,                       -- the show whose organizer reads it too, because the reporter chose that. NULL = only the desk
  UNIQUE (reporter_id, kind, target_id)
);
CREATE INDEX IF NOT EXISTS reports_open ON reports(created_at) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS reports_target ON reports(kind, target_id);
CREATE INDEX IF NOT EXISTS reports_about ON reports(about_id);
-- What an owner took down, with the words or the address that were there, so that it can be put back.
CREATE TABLE IF NOT EXISTS taken_down (
  kind      TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  about_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original  TEXT NOT NULL DEFAULT '{}',      -- JSON
  at        TEXT NOT NULL,
  PRIMARY KEY (kind, target_id)
);
CREATE INDEX IF NOT EXISTS taken_down_about ON taken_down(about_id, kind);
-- Everything an owner did, in order. Never what a report or a message said.
CREATE TABLE IF NOT EXISTS desk_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  owner_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action    TEXT NOT NULL,
  kind      TEXT NOT NULL DEFAULT '',
  target_id INTEGER NOT NULL DEFAULT 0,
  about_id  INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS desk_log_owner ON desk_log(owner_id);
CREATE INDEX IF NOT EXISTS desk_log_about ON desk_log(about_id);
-- Accounts that typed the owner's key (SHOWSWAP_OWNERS) once. proof is a keyed hash: it stops counting when the setting changes.
CREATE TABLE IF NOT EXISTS desk_owners (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  proof   TEXT NOT NULL,
  at      TEXT NOT NULL
);
-- "Your day at the show" with a link switched on (src/lib/data/day-share.ts). Off is no row at all.
CREATE TABLE IF NOT EXISTS day_shares (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  token      TEXT NOT NULL UNIQUE,           -- 128 random bits: the address of the public page
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  side       TEXT NOT NULL CHECK (side IN ('walk','table')),
  day        TEXT NOT NULL DEFAULT '',       -- YYYY-MM-DD where the show is; '' = the whole show
  doc        TEXT NOT NULL,                  -- JSON: what they left ticked, as it was then, and nothing else
  named      TEXT NOT NULL DEFAULT '{}',     -- JSON: name of a vendor in doc -> users.id, to stop showing it when their table is not public any more
  choices    TEXT NOT NULL DEFAULT '{}',     -- JSON: their ticks, for them to come back to
  picture    TEXT NOT NULL DEFAULT '',       -- the link preview, a JPEG of 1200 x 630 in base64, drawn on their phone. '' = none
  removed_at TEXT NOT NULL DEFAULT '',       -- taken down by the site's owner
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, show_id, side, day)
);
CREATE INDEX IF NOT EXISTS day_shares_show ON day_shares(show_id);
-- "I'm going" and "too far" on the list of shows (src/lib/data/worth.ts). Private: 'going' only ever counts towards who is coming.
CREATE TABLE IF NOT EXISTS show_plans (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  plan    TEXT NOT NULL CHECK (plan IN ('going','far')),
  at      TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id)
);
CREATE INDEX IF NOT EXISTS show_plans_show ON show_plans(show_id, plan);
-- What a show to come held for somebody, to say what of it is gone (src/lib/data/worth.ts). Private. The lists are JSON: [show_cards.id, what it is for, which card, its name][].
CREATE TABLE IF NOT EXISTS show_looks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  seen    TEXT NOT NULL,                      -- when they looked at their want list last, or were told
  had     TEXT NOT NULL DEFAULT '[]',         -- the same before the day of that look: their list says what is gone since
  now     TEXT NOT NULL,                      -- when we looked last
  looked  TEXT NOT NULL DEFAULT '',           -- the day they looked, at the show
  told    TEXT NOT NULL DEFAULT '',           -- the day of the last alert that there is less. '': none
  said    INTEGER NOT NULL DEFAULT -1,        -- not used any more
  less    TEXT NOT NULL DEFAULT '[]',         -- what that alert counted from: the page it leads to names what of this is gone
  back    INTEGER NOT NULL DEFAULT 0,         -- not used any more
  rang    TEXT NOT NULL DEFAULT '{}',         -- when that alert was New, and what it said then (Rang in worth.ts): how often it may be New again
  gone    TEXT NOT NULL DEFAULT '',           -- the cards that alerts have said are gone, without those that are there again. '': from before this was kept
  PRIMARY KEY (user_id, show_id)
);
CREATE INDEX IF NOT EXISTS show_looks_show ON show_looks(show_id);
-- Somebody was told that this card is gone from a show, so they hear of it when it is there again (src/lib/data/told-gone.ts). Private.
CREATE TABLE IF NOT EXISTS told_gone (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  card    TEXT NOT NULL,                      -- which card it is, whoever has it (sameCardKey)
  at      TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id, card)
);
CREATE INDEX IF NOT EXISTS told_gone_show ON told_gone(show_id);
-- "Bring one like the card you showed in Novi" (src/lib/data/sightings.ts). The vendor is never told who asks.
CREATE TABLE IF NOT EXISTS sighting_asks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  want_id    INTEGER NOT NULL REFERENCES wants(id) ON DELETE CASCADE,
  vendor_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,  -- where to bring it
  card_id    INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,  -- the vendor's card that was seen
  seen_in    TEXT NOT NULL,                                            -- where it was seen: a town, or a show's name
  created_at TEXT NOT NULL,
  UNIQUE (want_id, vendor_id, show_id)
);
CREATE INDEX IF NOT EXISTS sighting_asks_vendor ON sighting_asks(vendor_id, show_id);
CREATE INDEX IF NOT EXISTS sighting_asks_show ON sighting_asks(show_id);
CREATE INDEX IF NOT EXISTS sighting_asks_user ON sighting_asks(user_id);
CREATE INDEX IF NOT EXISTS sighting_asks_card ON sighting_asks(card_id);
-- A vendor who had not got a card showed somebody the way to another booth (src/lib/data/sent.ts). Nothing about who that was.
CREATE TABLE IF NOT EXISTS sent_over (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  key          TEXT NOT NULL,                 -- made by the phone, so that a tap that arrives twice counts once
  show_id      INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  from_vendor  INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  to_vendor    INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  show_card_id INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  card_name    TEXT NOT NULL,
  day          TEXT NOT NULL,                 -- the day at the show. 'demo' = always today, sent_at minutes ago
  sent_at      TEXT NOT NULL,
  came_at      TEXT NOT NULL DEFAULT '',      -- when the vendor they were sent to said that they came. '' = nobody said
  UNIQUE (from_vendor, key)
);
CREATE INDEX IF NOT EXISTS sent_over_to ON sent_over(to_vendor, day);
CREATE INDEX IF NOT EXISTS sent_over_show ON sent_over(show_id, day);
CREATE INDEX IF NOT EXISTS sent_over_card ON sent_over(show_card_id);
-- "This slab went missing" (src/lib/data/missing.ts). Never says where it is or who has it. The words others read are made from
-- title, place and last_on; police and the photo are the owner's alone. Ended rows go after 90 days.
CREATE TABLE IF NOT EXISTS missing_slabs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id    INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  grader     TEXT NOT NULL,                 -- in one normal form, like cert (slabKey in src/lib/scan/missing.ts)
  cert       TEXT NOT NULL,
  title      TEXT NOT NULL,
  show_id    INTEGER REFERENCES shows(id) ON DELETE SET NULL,   -- where they last had it. NULL: not at a show
  place      TEXT NOT NULL DEFAULT '',      -- that show's town
  last_on    TEXT NOT NULL,                 -- YYYY-MM-DD
  police     TEXT NOT NULL DEFAULT '',      -- a report number, for the owner alone
  tell       INTEGER NOT NULL DEFAULT 1,    -- vendors at that show and nearby may be told
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','paused','found','ended','expired','removed')),
  until      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ended_at   TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS missing_slabs_one ON missing_slabs(cert, grader) WHERE status IN ('open','paused');
CREATE INDEX IF NOT EXISTS missing_slabs_owner ON missing_slabs(owner_id);
CREATE INDEX IF NOT EXISTS missing_slabs_card ON missing_slabs(card_id);
CREATE INDEX IF NOT EXISTS missing_slabs_show ON missing_slabs(show_id);
-- Who has to hear when it is over. Nobody can read this list: not the owner, not the desk.
CREATE TABLE IF NOT EXISTS missing_told (
  missing_id INTEGER NOT NULL REFERENCES missing_slabs(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alert_at   TEXT NOT NULL DEFAULT '',      -- a vendor who got an alert
  seen_at    TEXT NOT NULL DEFAULT '',      -- the notice was on their screen, because they had that cert number in front of them
  PRIMARY KEY (missing_id, user_id)
);
CREATE INDEX IF NOT EXISTS missing_told_user ON missing_told(user_id, alert_at);
CREATE TABLE IF NOT EXISTS missing_photos (
  missing_id INTEGER PRIMARY KEY REFERENCES missing_slabs(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('image/jpeg','image/webp')),
  data       TEXT NOT NULL                  -- base64
);
-- Slabs somebody marked sold or traded, and then took out of the case, deleted or put back. A sold card cannot be called missing
-- afterwards, and this is what is left of the sale once its row is gone.
CREATE TABLE IF NOT EXISTS slabs_let_go (
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grader   TEXT NOT NULL,
  cert     TEXT NOT NULL,
  at       TEXT NOT NULL,
  PRIMARY KEY (owner_id, cert, grader)
);
-- Trade night (src/lib/data/trade-night*.ts): one evening of a show, in rounds. Which round it is comes from the clock and is written
-- down by whoever asks first; nothing runs on a timer.
CREATE TABLE IF NOT EXISTS trade_nights (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  show_id    INTEGER NOT NULL UNIQUE REFERENCES shows(id) ON DELETE CASCADE,
  day_no     INTEGER NOT NULL DEFAULT 0,       -- day of the show, so that it moves along with the show's dates
  starts     INTEGER NOT NULL,                 -- minutes after midnight where the show is
  ends       INTEGER NOT NULL,                 -- the same; over 1440 is after midnight
  place      TEXT NOT NULL DEFAULT '',
  tables     INTEGER NOT NULL,
  seats      INTEGER NOT NULL,                 -- chairs at each
  extra      INTEGER NOT NULL DEFAULT 0,       -- rounds the organizer added
  round      INTEGER NOT NULL DEFAULT 0,       -- 0 = not begun
  round_ends TEXT NOT NULL DEFAULT '',
  paused_at  TEXT NOT NULL DEFAULT '',
  ended_at   TEXT NOT NULL DEFAULT '',
  v          INTEGER NOT NULL DEFAULT 1,       -- goes up with every change, for the screens that watch
  demo       INTEGER NOT NULL DEFAULT 0,       -- 1: the demo's, which is in its second to sixth round whenever somebody looks
  cycle      INTEGER NOT NULL DEFAULT 0,       -- demo: which of its evenings this is
  created_at TEXT NOT NULL
);
-- Who is in. Everything about one evening goes a day after it.
CREATE TABLE IF NOT EXISTS trade_night_people (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  night_id  INTEGER NOT NULL REFERENCES trade_nights(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,                     -- as they want to be called tonight; the account's name is told to nobody
  code      TEXT NOT NULL,                     -- lets a friend sit with them
  party     INTEGER NOT NULL DEFAULT 0,        -- the same number = the same table
  guests    INTEGER NOT NULL DEFAULT 0,        -- friends with them who are not in the app
  status    TEXT NOT NULL CHECK (status IN ('coming','here','away','left','removed')),  -- away: somebody at the table said the chair is empty
  on_screen INTEGER NOT NULL DEFAULT 0,        -- 1: their name may be on the big screen
  keep      INTEGER NOT NULL DEFAULT 0,        -- 1: "I'll keep this seat"
  rev       INTEGER NOT NULL DEFAULT 1,        -- goes up when what their table sees of them changes
  stays     INTEGER NOT NULL DEFAULT 0,        -- 1: an example person of the demo
  joined_at TEXT NOT NULL,
  UNIQUE (night_id, user_id)
);
CREATE INDEX IF NOT EXISTS trade_night_people_user ON trade_night_people(user_id);
CREATE TABLE IF NOT EXISTS trade_night_cards (
  person_id INTEGER NOT NULL REFERENCES trade_night_people(id) ON DELETE CASCADE,
  card_id   INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  PRIMARY KEY (person_id, card_id)
);
CREATE INDEX IF NOT EXISTS trade_night_cards_card ON trade_night_cards(card_id);
CREATE TABLE IF NOT EXISTS trade_night_seats (
  night_id  INTEGER NOT NULL REFERENCES trade_nights(id) ON DELETE CASCADE,
  round     INTEGER NOT NULL,
  person_id INTEGER NOT NULL REFERENCES trade_night_people(id) ON DELETE CASCADE,
  table_no  INTEGER NOT NULL,                  -- 0 = no chair this round
  sits      INTEGER NOT NULL DEFAULT 1,        -- 0: sat there first, and moved to another table in the same round
  good      INTEGER NOT NULL DEFAULT 0,        -- the best reason there was at the table, 0 to 3 (Level in src/lib/trade-night/reasons.ts)
  PRIMARY KEY (night_id, round, person_id, table_no)
);
CREATE INDEX IF NOT EXISTS trade_night_seats_person ON trade_night_seats(person_id);
-- "Nobody is on that chair", said by somebody at the same table.
CREATE TABLE IF NOT EXISTS trade_night_empty (
  person_id INTEGER NOT NULL REFERENCES trade_night_people(id) ON DELETE CASCADE,
  round     INTEGER NOT NULL,
  by_id     INTEGER NOT NULL REFERENCES trade_night_people(id) ON DELETE CASCADE,
  PRIMARY KEY (person_id, round, by_id)
);
-- The night-before picture (src/lib/data/post.ts): which cards were in one, so that its link can say what has gone since. The picture
-- itself is drawn and kept on the vendor's phone. The same choice of cards is the same row.
CREATE TABLE IF NOT EXISTS post_pictures (
  id             INTEGER PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,         -- in the link, /p/<code>
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  picked         TEXT NOT NULL,                -- the show card ids, in the picture's order
  cards          TEXT NOT NULL,                -- JSON: what was printed on them, for when one has left the case
  shared         INTEGER NOT NULL DEFAULT 0,   -- 1: the link or the picture went out. Only then is it kept for good
  created_at     TEXT NOT NULL,
  UNIQUE (show_vendor_id, picked)
);
-- What links show in messages, drawn by the server (src/lib/data/preview.ts). Can be deleted at any time: the next request draws it again.
CREATE TABLE IF NOT EXISTS link_pictures (
  key            TEXT PRIMARY KEY,             -- show:1, case:1, card:1
  show_id        INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  show_vendor_id INTEGER REFERENCES show_vendors(id) ON DELETE CASCADE,
  show_card_id   INTEGER REFERENCES show_cards(id) ON DELETE CASCADE,
  facts          TEXT NOT NULL,                -- hash of everything that is on it
  png            TEXT NOT NULL,                -- base64
  at             TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS link_pictures_show ON link_pictures(show_id);
CREATE INDEX IF NOT EXISTS link_pictures_vendor ON link_pictures(show_vendor_id);
CREATE INDEX IF NOT EXISTS link_pictures_card ON link_pictures(show_card_id);
CREATE INDEX IF NOT EXISTS link_pictures_at ON link_pictures(at);
-- What a start has already seen to in this database (setUpDb), so that the next one does not go through every card again.
CREATE TABLE IF NOT EXISTS db_state (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- How a vendor's boxes, rows and binders are sorted (src/lib/data/boxes.ts). One row for each vendor who has said so; where a card lies
-- is worked out from it and never stored.
CREATE TABLE IF NOT EXISTS box_plans (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  boxes      TEXT NOT NULL,                    -- JSON: Box[] in src/lib/boxes/types.ts
  updated_at TEXT NOT NULL
);
-- Answers of queries that read much, so that a server that has just started need not ask them again (src/lib/db/kept.ts). Nothing is
-- lost when these are emptied.
CREATE TABLE IF NOT EXISTS kept_answers (
  key   TEXT NOT NULL,
  part  INTEGER NOT NULL,                      -- a long one lies in several rows
  at    TEXT NOT NULL,                         -- where the marks of what it was made from stood
  made  INTEGER NOT NULL,                      -- ms since 1970
  value TEXT NOT NULL,                         -- JSON
  PRIMARY KEY (key, part)
);
-- One for each table, or part of one, that a stored answer was made from. Moved by the triggers below with the first write after somebody
-- has looked (seen = 1), so that marking 700 cards sold moves it once and not 700 times. Never delete a row: n would start over.
CREATE TABLE IF NOT EXISTS write_marks (
  name TEXT PRIMARY KEY,
  n    INTEGER NOT NULL DEFAULT 0,
  seen INTEGER NOT NULL DEFAULT 0
);
-- What somebody saw when they held the copies of a card at a show (src/lib/data/best.ts). One row for a person and a show. Theirs alone.
CREATE TABLE IF NOT EXISTS copy_looks (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  looks      TEXT NOT NULL,                    -- JSON: show card id -> Look in src/lib/best/look.ts
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id)
);
CREATE INDEX IF NOT EXISTS copy_looks_show ON copy_looks(show_id);
-- What a vendor says they buy, once, kept from show to show (src/lib/data/buying.ts). Public. No price, share or budget, ever.
CREATE TABLE IF NOT EXISTS buying_lines (
  user_id   INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  says      TEXT NOT NULL,                     -- JSON: Buying in src/lib/sell/kinds.ts
  full_show INTEGER NOT NULL DEFAULT 0,        -- "not today, I am full": at this show ...
  full_on   TEXT NOT NULL DEFAULT '',          -- ... on this day
  counts    INTEGER NOT NULL DEFAULT 0,        -- 1: they asked to see how many people came to sell what
  updated_at TEXT NOT NULL
);
-- What somebody brings to a show to sell (src/lib/data/selling.ts). Theirs alone: nobody else reads a row of this. Gone after the show.
CREATE TABLE IF NOT EXISTS selling_lists (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  list       TEXT NOT NULL,                    -- JSON: SellList in src/lib/data/selling.ts
  kinds      TEXT NOT NULL DEFAULT '',         -- '|football|pokemon:new|': the kinds among what is left, for a count of three people or more
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id)
);
CREATE INDEX IF NOT EXISTS selling_lists_show ON selling_lists(show_id);
-- "Shall I bring these over?": sent by the seller to one table, and the only way a vendor ever learns what somebody has with them.
CREATE TABLE IF NOT EXISTS sell_asks (
  id             INTEGER PRIMARY KEY,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  things         TEXT NOT NULL,                -- JSON: keys on their list. What has left the list since is not shown any more
  status         TEXT NOT NULL DEFAULT 'asked' CHECK (status IN ('asked','yes','no')),
  created_at     TEXT NOT NULL,
  UNIQUE (show_vendor_id, user_id)
);
CREATE INDEX IF NOT EXISTS sell_asks_user ON sell_asks(user_id);
-- "Hunt together": friends who walk one show and share the tables (src/lib/data/hunt.ts). All of it goes after the show.
CREATE TABLE IF NOT EXISTS hunt_groups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  code       TEXT NOT NULL UNIQUE,             -- in the link that lets a friend in
  open       INTEGER NOT NULL DEFAULT 1,       -- 0: "that is everybody", the link does nothing
  meet_where TEXT NOT NULL DEFAULT '',         -- the kind of a landmark on the map, or 'booth' ...
  meet_at    INTEGER,                          -- ... in minutes after midnight ...
  meet_day   TEXT NOT NULL DEFAULT '',         -- ... on this day
  meet_booth TEXT NOT NULL DEFAULT '',         -- the number that was said. It stays when that table moves
  meet_now   INTEGER NOT NULL DEFAULT 0,       -- 1: right away, and meet_at is when that was said
  plan       TEXT NOT NULL DEFAULT '{}',       -- JSON: HuntPlan in src/lib/data/hunt-share.ts
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hunt_groups_show ON hunt_groups(show_id);
CREATE TABLE IF NOT EXISTS hunt_people (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id   INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  group_id  INTEGER NOT NULL REFERENCES hunt_groups(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,                     -- what the others call them
  wants     TEXT NOT NULL DEFAULT '[]',        -- JSON: the wants the others may see. One that is not in here is private
  sets      TEXT NOT NULL DEFAULT '{}',        -- JSON: set_chases.id -> the missing numbers the others may see. The same goes for those
  fixed     TEXT NOT NULL DEFAULT '[]',        -- JSON: tables they go to themselves whatever the group does. Below 0: only while a card of theirs is left to see there. Never shown to the others
  self      TEXT NOT NULL DEFAULT '[]',        -- JSON: tables where they said "I'll go myself"
  been      TEXT NOT NULL DEFAULT '[]',        -- JSON: tables they are done with
  quiet     TEXT NOT NULL DEFAULT '[]',        -- JSON: friends' cards at those that they were to look for and said nothing about
  replies   TEXT NOT NULL DEFAULT '{}',        -- JSON: what they said to a friend's answer about a card
  solo      INTEGER NOT NULL DEFAULT 0,        -- 1: they walk their own list again
  meet_says TEXT NOT NULL DEFAULT '',          -- about the meeting that is set: 'asks' (they set it), 'way', 'later', or no answer yet
  meet_said TEXT NOT NULL DEFAULT '',          -- when they said so
  joined_at TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id)
);
CREATE INDEX IF NOT EXISTS hunt_people_group ON hunt_people(group_id);
-- What one of them found at a table for the others: one answer for each card, the latest.
CREATE TABLE IF NOT EXISTS hunt_looks (
  group_id     INTEGER NOT NULL REFERENCES hunt_groups(id) ON DELETE CASCADE,
  show_card_id INTEGER NOT NULL REFERENCES show_cards(id) ON DELETE CASCADE,
  by_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  says         TEXT NOT NULL CHECK (says IN ('good','poor','gone')),
  at           TEXT NOT NULL,
  PRIMARY KEY (group_id, show_card_id)
);
CREATE INDEX IF NOT EXISTS hunt_looks_by ON hunt_looks(by_id);
CREATE INDEX IF NOT EXISTS hunt_looks_card ON hunt_looks(show_card_id);
-- "Trade up": the card somebody dreams of at a show and the way there (src/lib/data/trade-up.ts). Theirs alone. Gone after the show.
CREATE TABLE IF NOT EXISTS trade_ups (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  plan       TEXT NOT NULL,                    -- JSON: Plan in src/lib/data/trade-up.ts
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, show_id)
);
CREATE INDEX IF NOT EXISTS trade_ups_show ON trade_ups(show_id);
-- "Before the doors" (src/lib/data/before.ts): whether a table wants other dealers to come by while they all set up, and which tables
-- its own people have been to. Dealers at this show see the first two, nobody else does.
CREATE TABLE IF NOT EXISTS dealer_doors (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  welcome        INTEGER NOT NULL DEFAULT 0 CHECK (welcome IN (-1,0,1)),  -- -1: not before the doors. 0: has not said
  line           TEXT NOT NULL DEFAULT '',     -- "Deal on lots until 9". Never a price
  been           TEXT NOT NULL DEFAULT '[]',   -- JSON: show_vendors ids ...
  been_on        TEXT NOT NULL DEFAULT ''      -- ... on this day of the show
);
-- "Kids' hunt" (src/lib/data/kids.ts): how many hunts led past each table that welcomes kids. One row for a show, and nothing else about anybody.
CREATE TABLE IF NOT EXISTS kids_hunts (
  show_id INTEGER PRIMARY KEY REFERENCES shows(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,                       -- the first day of the show it counts for
  led     TEXT NOT NULL DEFAULT '{}'           -- JSON: show_vendors id -> how many
);
-- "What this hall is missing" (src/lib/data/hall-gaps.ts): what the organizer reads, counted at most once a day. By kind of card and in
-- steps, never a name, a search or a want.
CREATE TABLE IF NOT EXISTS hall_gaps (
  show_id INTEGER PRIMARY KEY REFERENCES shows(id) ON DELETE CASCADE,
  made_at TEXT NOT NULL,
  final   INTEGER NOT NULL DEFAULT 0,          -- 1: counted after the show, and never again
  gaps    TEXT NOT NULL                        -- JSON: Counted in src/lib/data/hall-gaps.ts
);
-- An organizer asks a vendor to come (src/lib/data/invites.ts). One for each show and vendor, whatever became of it.
CREATE TABLE IF NOT EXISTS show_invites (
  show_id      INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  vendor_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organizer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  why          TEXT NOT NULL,                  -- JSON: Why in src/lib/hall-gaps/words.ts
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','no','joined','ended')),  -- ended: a block, or no invitations at all. The organizer is not told
  made_at      TEXT NOT NULL,
  answered_at  TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (show_id, vendor_id)
);
CREATE INDEX IF NOT EXISTS show_invites_vendor ON show_invites(vendor_id, made_at);
CREATE INDEX IF NOT EXISTS show_invites_organizer ON show_invites(organizer_id, made_at);
-- Vendors who want no invitations from anybody.
CREATE TABLE IF NOT EXISTS invite_optouts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  at      TEXT NOT NULL
);
-- "Two binders" (src/lib/data/binders.ts): two people who sit together and let their phones look through both collections. A row is gone
-- three hours after its last step, whatever became of it. What stays is an ordinary handover for each card (deal 'b:<id>:<card>'), so an id
-- must never come back.
CREATE TABLE IF NOT EXISTS binder_swaps (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  show_id   INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  host_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- whose phone showed the code
  guest_id  INTEGER REFERENCES users(id) ON DELETE CASCADE,           -- who typed or scanned it
  -- code: showing. asked: the guest has said yes, the host has not. open: both have. ended: nothing changed hands
  status    TEXT NOT NULL CHECK (status IN ('code','asked','open','done','ended')),
  code      TEXT NOT NULL DEFAULT '',          -- '' from the moment somebody has used it
  pin       TEXT NOT NULL DEFAULT '',          -- the number on both phones
  until     INTEGER NOT NULL,                  -- ms since 1970: when this step runs out
  cards     TEXT NOT NULL DEFAULT '[]',        -- JSON: Kept[] in src/lib/data/binders.ts. Empty again when it is over
  rev       INTEGER NOT NULL DEFAULT 1,        -- moves with every card tapped in or out: a yes is to one of these
  host_ok   INTEGER NOT NULL DEFAULT 0,
  guest_ok  INTEGER NOT NULL DEFAULT 0,
  v         INTEGER NOT NULL DEFAULT 1,        -- moves with everything: what the phones ask for
  opened_at INTEGER NOT NULL DEFAULT 0         -- ms since 1970: when both had said yes
);
CREATE UNIQUE INDEX IF NOT EXISTS binder_swaps_code ON binder_swaps(code) WHERE code <> '';
CREATE INDEX IF NOT EXISTS binder_swaps_host ON binder_swaps(host_id, until);
CREATE INDEX IF NOT EXISTS binder_swaps_guest ON binder_swaps(guest_id, until);
CREATE INDEX IF NOT EXISTS binder_swaps_until ON binder_swaps(until);
-- The one somebody is in, however many are over: asked for by both phones every few seconds.
CREATE INDEX IF NOT EXISTS binder_swaps_host_on ON binder_swaps(host_id) WHERE status IN ('code','asked','open');
CREATE INDEX IF NOT EXISTS binder_swaps_guest_on ON binder_swaps(guest_id) WHERE status IN ('code','asked','open');
-- "Give my cards to a vendor for the day" (src/lib/data/lent.ts). What somebody holds out to a vendor until both have said yes: one at a time, gone after.
CREATE TABLE IF NOT EXISTS lent_offers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id       INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  show_id        INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  cards          TEXT NOT NULL,                    -- JSON: ids of the owner's cards
  code           TEXT NOT NULL DEFAULT '',         -- '' from the moment a vendor has used it
  until          INTEGER NOT NULL,                 -- ms since 1970: when this step runs out
  show_vendor_id INTEGER REFERENCES show_vendors(id) ON DELETE CASCADE,
  got            TEXT NOT NULL DEFAULT '[]',       -- JSON: the ids the vendor ticked, with their yes
  v              INTEGER NOT NULL DEFAULT 1        -- moves with every step: what the phones ask for, and what a yes is to
);
CREATE UNIQUE INDEX IF NOT EXISTS lent_offers_code ON lent_offers(code) WHERE code <> '';
CREATE INDEX IF NOT EXISTS lent_offers_table ON lent_offers(show_vendor_id) WHERE show_vendor_id IS NOT NULL;
-- One card that was put in somebody else's case: the record both of them have. Numbers never come back: show_cards.lent names them.
CREATE TABLE IF NOT EXISTS lent_cards (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  show_id      INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vendor_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id      INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  show_card_id INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  title        TEXT NOT NULL,
  booth        TEXT NOT NULL DEFAULT '',
  state        TEXT NOT NULL DEFAULT 'in' CHECK (state IN ('in','sold','traded','back')),
  at           TEXT NOT NULL,                      -- when both had said yes
  asked_at     TEXT NOT NULL DEFAULT '',           -- the owner would like it back
  owner_at     TEXT NOT NULL DEFAULT '',           -- "it is back with me"
  vendor_at    TEXT NOT NULL DEFAULT '',           -- "I gave it back"
  moved_at     TEXT NOT NULL DEFAULT '',           -- when the state last changed
  no_at        TEXT NOT NULL DEFAULT ''            -- "No, I don't": the one of the two who had not said it is back says that it is not
);
CREATE UNIQUE INDEX IF NOT EXISTS lent_cards_in ON lent_cards(card_id) WHERE state = 'in' AND card_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lent_cards_owner ON lent_cards(owner_id, show_id);
CREATE INDEX IF NOT EXISTS lent_cards_vendor ON lent_cards(vendor_id, show_id);
CREATE INDEX IF NOT EXISTS lent_cards_card ON lent_cards(card_id) WHERE card_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lent_cards_entry ON lent_cards(show_card_id) WHERE show_card_id IS NOT NULL;
-- "Send your list along" (src/lib/data/along.ts). Neither number may come back: a tap without signal can arrive late.
CREATE TABLE IF NOT EXISTS along_lists (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  show_id    INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  from_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
  code       TEXT NOT NULL,
  from_name  TEXT NOT NULL,
  to_name    TEXT NOT NULL DEFAULT '',
  wants      TEXT NOT NULL,  -- JSON: ids
  quit       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS along_lists_code ON along_lists(code);
CREATE INDEX IF NOT EXISTS along_lists_from ON along_lists(from_id, show_id);
CREATE INDEX IF NOT EXISTS along_lists_to ON along_lists(to_id, show_id);
CREATE TABLE IF NOT EXISTS along_cards (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id      INTEGER NOT NULL REFERENCES along_lists(id) ON DELETE CASCADE,
  show_card_id INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  want_id      INTEGER,
  title        TEXT NOT NULL,
  says         TEXT NOT NULL CHECK (says IN ('ask','no','got')),
  reply        TEXT NOT NULL DEFAULT '' CHECK (reply IN ('','yes','no','call','done','keep')),
  asked_at     TEXT NOT NULL DEFAULT '',
  said_at      TEXT NOT NULL,
  replied_at   TEXT NOT NULL DEFAULT '',
  UNIQUE (list_id, show_card_id)
);
CREATE INDEX IF NOT EXISTS along_cards_card ON along_cards(show_card_id);

-- "Two behind the table" (src/lib/data/helping.ts). helper_id NULL: a code is showing, until code_until. last_day: the show's last day when the
-- helper said yes, so that a show that moves takes nobody along. number: never used again, because a phone without signal still has it.
CREATE TABLE IF NOT EXISTS table_helpers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  helper_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
  code           TEXT NOT NULL DEFAULT '',
  code_until     TEXT NOT NULL DEFAULT '',
  last_day       TEXT NOT NULL DEFAULT '',
  since          TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS table_helpers_code ON table_helpers(code) WHERE code <> '';
CREATE UNIQUE INDEX IF NOT EXISTS table_helpers_table ON table_helpers(show_vendor_id, helper_id);
CREATE INDEX IF NOT EXISTS table_helpers_helper ON table_helpers(helper_id);
-- What a helper did, and what they asked the vendor. at: when it was tapped. saved_at: when it arrived.
CREATE TABLE IF NOT EXISTS table_helped (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  by_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_card_id   INTEGER REFERENCES show_cards(id) ON DELETE SET NULL,
  title          TEXT NOT NULL DEFAULT '',
  did            TEXT NOT NULL CHECK (did IN ('sold','traded','back','yes','no','floor','behind','away','here','ask')),
  ask            TEXT NOT NULL DEFAULT '' CHECK (ask IN ('','trade','promised','out','call')),
  reply          TEXT NOT NULL DEFAULT '' CHECK (reply IN ('','yes','no','coming')),
  at             TEXT NOT NULL,
  saved_at       TEXT NOT NULL,
  replied_at     TEXT NOT NULL DEFAULT '',
  tap            TEXT NOT NULL DEFAULT ''    -- names the tap that sold one of several copies: sent twice it is still one
);
CREATE INDEX IF NOT EXISTS table_helped_table ON table_helped(show_vendor_id);
CREATE INDEX IF NOT EXISTS table_helped_card ON table_helped(show_card_id);

-- "For whom?", beside a card that is put aside by hand (src/lib/data/aside.ts): for the vendor and whoever helps that day, and for nobody else. A row goes with
-- its card (the trigger aside_over) and when the doors close (until). What is aside stands in show_cards.
CREATE TABLE IF NOT EXISTS aside_words (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  show_card_id INTEGER NOT NULL REFERENCES show_cards(id) ON DELETE CASCADE,
  word         TEXT NOT NULL,                  -- '': a helper put it aside and said nothing
  back         TEXT NOT NULL DEFAULT '',       -- a minute of that day, or 'close'
  by_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at           TEXT NOT NULL,
  until        TEXT NOT NULL,
  tap          TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS aside_words_card ON aside_words(show_card_id);
CREATE INDEX IF NOT EXISTS aside_words_by ON aside_words(by_id);

-- "Boxes nobody lists" (src/lib/data/dig.ts): what a vendor says is on the dividers of boxes whose cards they do not list. Public, kept from
-- show to show, one row for each vendor. box_plans, about the same boxes, is private and stays so.
CREATE TABLE IF NOT EXISTS dig_boxes (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  boxes      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- "Photo of your case" (src/lib/data/case-photo.ts): up to four for each table at a show. The bytes are in a table of their own, so that no
-- page reads them. dots: [[show_card_id, card_id, x, y], ...] with x and y in ten thousandths, one row to write for each tap.
CREATE TABLE IF NOT EXISTS case_photos (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  v              TEXT NOT NULL,                  -- another one for every picture: part of its address
  width          INTEGER NOT NULL,
  height         INTEGER NOT NULL,
  dots           TEXT NOT NULL DEFAULT '[]',
  to_check       INTEGER NOT NULL DEFAULT 0,     -- 1 = a new picture under the old dots, and the vendor has not said that they fit
  removed_at     TEXT NOT NULL DEFAULT '',       -- taken down by the site's owner
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS case_photos_vendor ON case_photos(show_vendor_id);
CREATE TABLE IF NOT EXISTS case_photo_bytes (
  photo_id INTEGER PRIMARY KEY REFERENCES case_photos(id) ON DELETE CASCADE,
  type     TEXT NOT NULL,
  data     TEXT NOT NULL                         -- base64
);
-- "What is this?" about a place without a dot. One row for a place, however many ask.
CREATE TABLE IF NOT EXISTS case_spots (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  photo_id       INTEGER NOT NULL REFERENCES case_photos(id) ON DELETE CASCADE,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  x              INTEGER NOT NULL,
  y              INTEGER NOT NULL,
  status         TEXT NOT NULL DEFAULT 'open',   -- open, card (it has a dot now), nfs (not for sale), come (come and look)
  show_card_id   INTEGER,                        -- for card
  created_at     TEXT NOT NULL,
  answered_at    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS case_spots_vendor ON case_spots(show_vendor_id);
CREATE INDEX IF NOT EXISTS case_spots_photo ON case_spots(photo_id);
-- Who asked. Only for the answer and the limits: no page says it, not even to the vendor.
CREATE TABLE IF NOT EXISTS case_spot_asks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spot_id INTEGER NOT NULL REFERENCES case_spots(id) ON DELETE CASCADE,
  at      TEXT NOT NULL,
  PRIMARY KEY (user_id, spot_id)
);
CREATE INDEX IF NOT EXISTS case_spot_asks_spot ON case_spot_asks(spot_id);

-- "Lay out my case" (src/lib/data/case-plan.ts): what a vendor puts in which place under the glass, one row for each table at a show. Only
-- they ever see it. JSON: {cases: rows of each case, at: [show_card_id, card_id, pinned] or 0 place by place, not: [show_card_id], laid: as at}.
CREATE TABLE IF NOT EXISTS case_plans (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  plan           TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

-- "Guess the grade" (src/lib/data/guess.ts). Which slabs are covered is in show_vendors.covers, which every page about a case has read anyway.
-- How many people picked which grade: one row for each table at a show, so that a guess is one update. Nobody is named, and it goes a week after the show.
CREATE TABLE IF NOT EXISTS guess_tables (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  said           TEXT NOT NULL                   -- JSON: {key of the covered slab: {grade: people}}
);
-- What one person guessed and what the label said, for "your eye". Only they ever see it. Somebody signed out has the same in a cookie.
CREATE TABLE IF NOT EXISTS grade_eyes (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  guesses TEXT NOT NULL                          -- src/lib/guess/kept.ts
);

-- "Take a number" (src/lib/data/line.ts). One row for a table where somebody has taken one today, or that wants none: a page about any other table reads nothing here.
CREATE TABLE IF NOT EXISTS table_lines (
  show_vendor_id INTEGER PRIMARY KEY REFERENCES show_vendors(id) ON DELETE CASCADE,
  day      TEXT NOT NULL,
  v        INTEGER NOT NULL DEFAULT 0,     -- goes up with every change
  last     INTEGER NOT NULL DEFAULT 0,     -- the last number given today
  waiting  INTEGER NOT NULL DEFAULT 0,
  called   INTEGER NOT NULL DEFAULT 0,     -- called, and their place is still kept
  calls    INTEGER NOT NULL DEFAULT 0,     -- today
  gap      INTEGER NOT NULL DEFAULT 0,     -- seconds from one call to the next, roughly
  since    TEXT NOT NULL DEFAULT '',       -- the last call, or when the first of them began to wait
  free_at  TEXT NOT NULL DEFAULT '',       -- when somebody at the table last said that they are free
  due_at   TEXT NOT NULL DEFAULT '',       -- the next moment something ends by itself, '' = nothing does
  missed   TEXT NOT NULL DEFAULT '',       -- the number that was called last and did not come: '7:passed', '7:left'
  off      TEXT NOT NULL DEFAULT '',       -- no numbers today: vendor (they said so), last (no new ones, whoever has one is still called), quiet (nobody was called for too long), lapsed (that, after last)
  off_at   TEXT NOT NULL DEFAULT '',       -- after last, '' = "Done for today?" has been answered
  last_tap TEXT NOT NULL DEFAULT '',
  demo     TEXT NOT NULL DEFAULT '',       -- the demo's line: the people in it, JSON. Everybody else has ''
  by_hand  INTEGER NOT NULL DEFAULT 0,     -- demo: somebody at the table calls, so the clock does not
  feet     TEXT NOT NULL DEFAULT ''        -- numbers given at the table to people without a phone, JSON (Foot in data/line.ts): a number and nothing about anybody. '' = none given today
);
-- One number of one person. Nobody else ever learns whose it is. It goes two days after the show.
CREATE TABLE IF NOT EXISTS line_places (
  id             INTEGER PRIMARY KEY,
  show_vendor_id INTEGER NOT NULL REFERENCES show_vendors(id) ON DELETE CASCADE,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day            TEXT NOT NULL,
  number         INTEGER NOT NULL,
  pos            REAL NOT NULL,            -- the order: the number, or behind somebody else after coming back
  state          TEXT NOT NULL,            -- waiting, called, served, passed (did not come), left, or ended by the table: off, quiet, closed, gone
  taken_at       TEXT NOT NULL,
  called_at      TEXT NOT NULL DEFAULT '',
  keep_until     TEXT NOT NULL DEFAULT '',
  coming         INTEGER NOT NULL DEFAULT 0,
  again          INTEGER NOT NULL DEFAULT 0, -- they were passed over once and got back in
  show_card_id   INTEGER,                  -- what they came for, if they said so
  unheard        INTEGER NOT NULL DEFAULT 0, -- "I can’t hear you call". Only while the number is waiting or called: whatever ends it sets this to 0
  ended_at       TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS line_places_order ON line_places(show_vendor_id, state, pos);
CREATE INDEX IF NOT EXISTS line_places_user ON line_places(user_id);

-- "Ring my phone" (src/lib/data/ring.ts). One browser that said yes: it goes with the session it belongs to, so signing out ends it.
CREATE TABLE IF NOT EXISTS push_devices (
  session    TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   TEXT NOT NULL UNIQUE,        -- where its push service takes messages for it. Personal, like the two keys: never on a page
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  mark       TEXT NOT NULL,               -- a random word the phone knows as well: a message with another one is for somebody before
  site       TEXT NOT NULL,               -- this site's own address, which the push service is told
  until      TEXT NOT NULL DEFAULT '',    -- the demo's accounts are everybody's, so there it ends after an hour
  day        TEXT NOT NULL DEFAULT '',    -- how often it rang on this day
  rung       INTEGER NOT NULL DEFAULT 0,
  fails      INTEGER NOT NULL DEFAULT 0,  -- in a row
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  words      INTEGER NOT NULL DEFAULT 0,  -- 1: also when the organizer writes to everybody. Only they themselves tick that (src/lib/data/word-ring.ts)
  word_seen  INTEGER NOT NULL DEFAULT 0   -- the newest organizer_notes.id that was there when they ticked it or last had Alerts open
);
CREATE INDEX IF NOT EXISTS push_devices_user ON push_devices(user_id);
-- What such a phone may have to ring for. Only that something moved: how it is and what is said is read when it is sent.
CREATE TABLE IF NOT EXISTS rings (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key     TEXT NOT NULL,                  -- what a newer one replaces: 'line:7', 'msg:3'
  kind    TEXT NOT NULL,                  -- src/lib/ring/words.ts
  about   INTEGER NOT NULL DEFAULT 0,     -- the place in line, the hold, the conversation, the show
  hint    TEXT NOT NULL DEFAULT '',
  ref     TEXT NOT NULL DEFAULT '',       -- the last thing it rang for, which it does not ring for again
  due_at  TEXT NOT NULL DEFAULT '',       -- '': nothing to do
  rang_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, key)
);
CREATE INDEX IF NOT EXISTS rings_due ON rings(due_at) WHERE due_at <> '';
-- The other ways into an account (src/lib/data/ways-in.ts). Keyed hashes: what was shown once can't be read from here.
CREATE TABLE IF NOT EXISTS account_keys (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind    TEXT NOT NULL CHECK (kind IN ('spare','link','offered')), -- their spare key; a link the owner of the site made; that a spare key was offered once, with 'no' as its hash once they said "Not now"
  hash    TEXT NOT NULL DEFAULT '',
  until   INTEGER NOT NULL DEFAULT 0,        -- a link: ms since 1970
  by_id   INTEGER REFERENCES users(id) ON DELETE CASCADE, -- a link: which owner made it
  at      TEXT NOT NULL,
  PRIMARY KEY (user_id, kind)
);
CREATE INDEX IF NOT EXISTS account_keys_hash ON account_keys(hash) WHERE kind = 'link';
-- "Use another phone": one code for each device that shows one. It goes with the session of that device.
CREATE TABLE IF NOT EXISTS phone_codes (
  session TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code    TEXT NOT NULL,                     -- keyed hash
  claim   TEXT NOT NULL DEFAULT '',          -- keyed hash of a word that only the phone that used the code knows
  number  TEXT NOT NULL DEFAULT '',          -- on the screen of that phone, to be typed on the first
  state   TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','asked','yes','done')),
  until   INTEGER NOT NULL                   -- ms since 1970
);
CREATE INDEX IF NOT EXISTS phone_codes_code ON phone_codes(code);
CREATE INDEX IF NOT EXISTS phone_codes_claim ON phone_codes(claim) WHERE claim <> '';
CREATE INDEX IF NOT EXISTS phone_codes_user ON phone_codes(user_id);
`;

/** The tables whose writes are marked. An answer made from another one is only kept in memory. */
export const MARKED_TABLES = [
  "users", "shows", "show_vendors", "show_cards", "cards", "card_search", "card_slots", "card_prices", "card_price_checks", "reservations", "walk_cards", "bring_requests",
  "show_maps", "wants", "set_chases", "lots", "lot_cards",
] as const;

/** Tables where a new row never gets the number of one that is gone (./numbers.ts). */
export const NUMBERED = ["show_cards", "cards", "show_vendors", "wants", "set_chases"] as const;

/**
 * CREATE TRIGGER IF NOT EXISTS leaves one that is there as it is: give a trigger that changes another name, and drop the old one here.
 * changes() and last_insert_rowid() of the statement itself do not see what a trigger does.
 */
const trigger = (name: string, when: string, marks: string) => `
CREATE TRIGGER IF NOT EXISTS mark_${name} AFTER ${when} BEGIN
  UPDATE write_marks SET n = n + 1, seen = 0 WHERE seen = 1 AND name IN (${marks});
END;`;
const IN_CASES = (mark: string, card: string) => `SELECT '${mark} ' || sc.show_vendor_id FROM show_cards sc WHERE sc.card_id = ${card}`;
const TRIGGERS = [
  ...MARKED_TABLES.filter((t) => t !== "show_cards").flatMap((t) => [
    trigger(`${t}_in`, `INSERT ON ${t}`, `'${t}'`), trigger(`${t}_out`, `DELETE ON ${t}`, `'${t}', '${t}~'`), trigger(`${t}_on`, `UPDATE ON ${t}`, `'${t}'`),
  ]),
  // Which cards are in which case, and how they are.
  trigger("show_cards_in", "INSERT ON show_cards", "'show_cards', 'show_cards+', 'case ' || NEW.show_vendor_id, 'print ' || NEW.show_vendor_id"),
  trigger("show_cards_out", "DELETE ON show_cards", "'show_cards', 'show_cards+', 'case ' || OLD.show_vendor_id, 'print ' || OLD.show_vendor_id"),
  trigger("show_cards_on", "UPDATE ON show_cards", "'show_cards', 'case ' || NEW.show_vendor_id"),
  trigger("show_cards_over", "UPDATE OF id, card_id, show_vendor_id ON show_cards", "'show_cards+', 'case ' || OLD.show_vendor_id, 'case ' || NEW.show_vendor_id, 'print ' || OLD.show_vendor_id, 'print ' || NEW.show_vendor_id"),
  // What is printed on a card, and what of it is in a case's list (src/lib/data/sheets.ts).
  trigger("cards_print", "UPDATE OF name, category, set_name, card_number, year, variant, condition, grader, grade, cert_number, image_url, intent, owner_id ON cards", "'cards~'"),
  trigger("cards_case", "UPDATE OF name, category, set_name, card_number, variant, grader, grade, intent ON cards", IN_CASES("case", "NEW.id")),
  trigger("card_slots_case_in", "INSERT ON card_slots", IN_CASES("case", "NEW.card_id")),
  trigger("card_slots_case_out", "DELETE ON card_slots", IN_CASES("case", "OLD.card_id")),
  trigger("card_slots_case_on", "UPDATE ON card_slots", IN_CASES("case", "NEW.card_id")),
  // Everything about the cards of a case, and their quotes.
  trigger("cards_all", "UPDATE ON cards", IN_CASES("print", "NEW.id")),
  ...["card_prices", "card_price_checks"].flatMap((t) => [["in", "INSERT", "NEW"], ["out", "DELETE", "OLD"], ["on", "UPDATE", "NEW"]].filter(([n]) => n !== "on" || t === "card_prices").map(([n, when, row]) => trigger(`${t}_case_${n}`, `${when} ON ${t}`, IN_CASES("prices", `${row}.card_id`)))),
  // That a source was asked again, or did not answer, changes no quote. Only for which card it was asked does.
  "\nDROP TRIGGER IF EXISTS mark_card_price_checks_case_on;",
  trigger("card_price_checks_case_key", "UPDATE ON card_price_checks WHEN NEW.lookup_key IS NOT OLD.lookup_key OR NEW.source <> OLD.source OR NEW.card_id <> OLD.card_id", IN_CASES("prices", "NEW.card_id")),
  // What people ask for in a case, and its vendor's own ticks (src/lib/data/case-desk.ts). When a card leaves the case, the mark of the case moves.
  ...[["asks", "reservations"], ["asks", "bring_requests"], ["ticks", "pack_marks"], ["ticks", "last_calls"]].flatMap(([mark, t]) => [["in", "INSERT", "NEW"], ["out", "DELETE", "OLD"], ["on", "UPDATE", "NEW"]].map(([n, when, row]) =>
    trigger(`${t}_case_${n}`, `${when} ON ${t}`, `SELECT '${mark} ' || sc.show_vendor_id FROM show_cards sc WHERE sc.id = ${row}.show_card_id`))),
  // Sold or let go, by whatever way: the words for whom it was go too (src/lib/data/aside.ts).
  `
CREATE TRIGGER IF NOT EXISTS aside_over AFTER UPDATE OF status, held ON show_cards BEGIN
  DELETE FROM aside_words WHERE show_card_id = NEW.id AND id NOT IN (SELECT id FROM aside_words WHERE show_card_id = NEW.id ORDER BY word <> '' DESC, id DESC
    LIMIT CASE WHEN NEW.status IN ('sold','traded') THEN 0 WHEN NEW.status = 'reserved' THEN MAX(NEW.held, 1) ELSE NEW.held END);
END;`,
  // By whatever way a row goes, also with what it hangs on. Only the last of the highest is written: of 500 cards that go at once, one at most.
  "\nDROP TRIGGER IF EXISTS entry_number_used;",
  ...NUMBERED.map((t) => `
CREATE TRIGGER IF NOT EXISTS number_used_${t} AFTER DELETE ON ${t} WHEN OLD.id > COALESCE((SELECT MAX(id) FROM ${t}), 0) BEGIN
  INSERT INTO numbers_used (what, top) VALUES ('${t}', OLD.id) ON CONFLICT (what) DO UPDATE SET top = excluded.top WHERE excluded.top > numbers_used.top;
END;`),
  trigger("users_print", "UPDATE OF name, bio ON users", "'users~'"),
].join("");

export const SCHEMA = TABLES + TRIGGERS + "\n";
