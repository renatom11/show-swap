// Rare Candy (rarecandy.com)
//
// UNCONFIRMED: sources disagree on whether Rare Candy has a CSV export at all. https://cardprice.com/import
// describes "Export / Download CSV"; https://binderpage.com/blog/pokemon-binder-planners-csv-import-export says
// there is none. No column list was found, so every name here is a guess backed by the shared synonyms.
// Community scrapers (github.com/shockwavecs/RareCandyExport) write a TCGplayer-style file, which also parses.
// Nothing in the headers identifies the platform, so auto-detection normally lands on "generic".
import type { Importer } from "./types";
import { ALIASES, normalizeHeader } from "./columns";
import { parseRows } from "./engine";

export const rarecandy: Importer = {
  source: "rarecandy",
  label: "Rare Candy",
  exportHelp: [
    "Open your collection in Rare Candy.",
    "Look for an Export or Download CSV option and save the file. Not every version of the app seems to have one.",
    "No export option? Make a sheet with the headings Name, Set, Card Number, Variant, Condition, Grade, Quantity and Market Price, and save it as CSV.",
    "Upload the CSV here.",
  ],
  detect: (headers) => (headers.some((h) => /\brare ?candy\b/.test(normalizeHeader(h))) ? 0.9 : 0),
  parse: (rows) => parseRows(rows, {
    aliases: {
      market: ["rare candy price", "rare candy value", ...ALIASES.market, "price"],
      price: ["asking price", "list price", "listing price"],
      externalId: ["rare candy id", ...ALIASES.externalId],
    },
  }),
};
