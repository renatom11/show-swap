# Market values

ShowSwap has no asking prices. Next to each card it shows what the card is going for elsewhere, and who says so.
Pages read stored values (`getQuotes`, `headlineQuote`, `marketLinks`); `refreshPrices` fills them in the background.
Client components may import `./types` only.

| Source | For | Where the figure comes from | Needs |
| --- | --- | --- | --- |
| `tcgplayer` | raw cards of a trading card game | TCGplayer market price, by printing, through TCGdex (English Pokemon) or tcgcsv.com (other games, and the fallback) | nothing |
| `ebay` | any single card | median **asking** price of current fixed-price listings, after throwing out junk; at least 4 must remain | keys, and eBay's approval |
| `alt` | graded cards | nothing: Alt has no API. Search link only | - |
| `import` | cards from a Collectr, Alt, Card Ladder or Rare Candy export | the value in that export | nothing |

Order: raw card `tcgplayer`, `ebay`, `import`; graded or sports card `ebay`, `import`. No value beats a wrong value: if
the set, number, language, edition or printing cannot be matched, there is no quote, only links.
Values typed in by a vendor or read from a generic spreadsheet are never shown as a market value.

## Settings

- `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`: production keys from developer.ebay.com. Without both, eBay is links only.

Outbound hosts (`OUTBOUND_HOSTS` in `http.ts`; nothing else can be called): `api.tcgdex.net`, `tcgcsv.com`, `api.ebay.com`.

## Check against the real services

    npx tsx src/lib/pricing/check.ts "Charizard"
    npx tsx src/lib/pricing/check.ts "Snorlax" --category Pokemon --set Jungle --number 11/64 --variant "Holo Unlimited"

With no arguments it runs every sample card. It does not touch the database. **This has not been run against the live
services yet**: the tests use fixtures. Each file in `fixtures/` says at the top which parts of its shape are confirmed
from documentation and which are assumed.

## Before turning eBay on

- Production use of the Buy APIs needs eBay's approval: https://developer.ebay.com/api-docs/buy/static/buy-requirements.html
- The API licence (https://developer.ebay.com/join/api-license-agreement) forbids using eBay content "to suggest or model
  prices for items listed on eBay Site" (9.5) and mixing it with other content in one display (8.1.b). A median beside
  TCGplayer's figure may fall under either. Describe this exact use in the application and get the answer in writing.
- Content other than listings may be at most 24 hours old, so an eBay value is hidden after 24 hours.
- Sold prices need the Marketplace Insights API (approved partners only). Until then never call the figure "sold".

## Behaviour worth knowing

- A value or a miss is kept 24 hours (eBay 20). An error is retried after 15 minutes and the last good value stays.
- Editing a card's identity hides its old values at once. Copies of the same card share one lookup.
- `refreshPrices` returns `checked` (cards that had something due), `updated` (cards given a value) and `failed` (lookups).
- Limits are per process: request spacing, a daily cap per host, and a five-minute rest after five failures in a row.
- tcgcsv.com is a one-person hobby site that asks for at most one download per set per day. Its set files are cached in
  memory for 23 hours, so frequent restarts download them again.
