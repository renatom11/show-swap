# ShowSwap

A virtual display case for card shows. Shows opt in; vendors import their
collection once (Collectr, Alt, Card Ladder, Rare Candy or any spreadsheet)
and publish, per show, what is on the floor, what is behind the case, what
is not at the show but available, and what is personal collection. Attendees
search "is this card at the show?" and get the vendor and booth, reserve a
card and message the vendor.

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

## Layout

- `src/lib/db` SQLite schema and connection (`SHOWSWAP_DB` overrides the file path)
- `src/lib/data` data layer: accounts, shows, cards, lists, cases, search, reservations, messages
- `src/lib/importers` CSV importers per platform plus a generic fallback
- `src/components` design system
- `src/app` pages and server actions
- `video/` sources and output of the explainer video

## Importing

None of the platforms offers an API for reading a user's collection, so
import is by exported file. Column layouts were assembled from public
descriptions, not from real export files, so header matching is deliberately
loose; verify against a real export before relying on a platform importer.
