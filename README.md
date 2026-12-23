# ShowSwap

A virtual display case for card shows. Shows opt in; vendors import their
collection once (Collectr, Alt, Card Ladder, Rare Candy or any spreadsheet)
and publish, per show, what is on the floor, what is behind the case, what
is not at the show but available, and what is personal collection. Attendees
search "is this card at the show?" and get the vendor and booth, reserve a
card and message the vendor.

There are no asking prices. A vendor cannot set one anywhere, and an asking
or list price in an imported file is ignored: the price is named in person at
the booth, which is the point of a show. Every card instead shows a market
value with the source it comes from (TCGplayer, eBay, Alt, or the value in the
vendor's own collection export), always as a reference and never as the
vendor's price. The card page lists every source's figure under "What it's
going for", with links to check it yourself.

## Run it

```bash
npm install
npm run seed      # demo shows, vendors and cards; prints demo logins
npm run dev       # http://localhost:3000
```

Demo accounts all use the password `showswap`, for example
`fan@showswap.test` (attendee) and `vintage@showswap.test` (vendor).

```bash
npm test          # vitest
npm run typecheck
npm run build
```

To put a shareable demo on Cloudflare, see [DEPLOY.md](DEPLOY.md).

## Layout

- `src/lib/db` SQLite schema and connection (`SHOWSWAP_DB` overrides the file path)
  - Local runs use better-sqlite3. On Cloudflare the server runs in a Durable Object and uses its storage (`durable.ts`,
    `cf-worker.ts`), so SQL must work in both: at most 100 bound values per statement, no custom SQL functions, no long `LIKE` patterns
- `src/lib/demo` demo data, used by `npm run seed` and by the first start on Cloudflare
- `src/lib/data` data layer: accounts, shows, cards, lists, cases, search, reservations, messages
- `src/lib/importers` CSV importers per platform plus a generic fallback
- `src/lib/pricing` market values: sources, stored quotes, refresh (`getQuotes`, `refreshPrices`)
- `src/components` design system
- `src/app` pages and server actions
- `video/` sources and output of the explainer video

## Importing

None of the platforms offers an API for reading a user's collection, so
import is by exported file. Column layouts were assembled from public
descriptions, not from real export files, so header matching is deliberately
loose; verify against a real export before relying on a platform importer.

An import brings in card details and, when the file has one, a market value
(a plain "Price" column counts as market value). Columns for what the vendor
paid and for an asking, list or sale price are never read.

## Market values

Pages read stored quotes in bulk (`marketValues` in `src/lib/data/market.ts`,
one read per page) and never fetch while rendering. Sources are checked in
the background after the response (`refreshPricesLater` in
`src/app/_lib/prices.ts`, built on `after()`): after an import, after cards
go into a case, after a card is added or edited, and when a show, a vendor's
case or a card page is viewed. Vendors also have a "Refresh market values"
button on My cards and on their case. The `cards.price_cents` column is left
in the schema for old databases; the application never reads or writes it.
