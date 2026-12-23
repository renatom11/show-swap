// Collectr (getcollectr.com)
//
// Column names: no official list or sample file could be read, but independent third-party importers agree on:
//   Portfolio Name, Category, Set, Product Name, Card Number (newer exports only), Rarity, Variance, Grade,
//   Card Condition, Average Cost Paid, Quantity, Market Price (As of <date>), Price Override, Watchlist,
//   Date Added, Notes.
//   https://cardcurrent.app/collectr-csv-export/  https://docs.restock.gg/features/cards/import-cards
// Order and exact capitalisation are NOT confirmed, so lookup is case-insensitive with synonyms as fallback.
//
// "Average Cost Paid" is deliberately never read: it is what the vendor paid and must not reach a public case.
import type { Importer } from "./types";
import { ALIASES, normalizeHeader } from "./columns";
import { parseRows, scoreHeaders } from "./engine";
import { parseIntent } from "./normalize";

export const collectr: Importer = {
  source: "collectr",
  label: "Collectr",
  exportHelp: [
    "Exporting needs a Collectr PRO membership.",
    "In the Collectr app, open the Portfolio screen.",
    "Tap the three dots at the top right and choose Export.",
    "Enter your email address. Collectr emails you the file.",
    "Save the CSV from that email and upload it here.",
  ],
  detect: (headers) => scoreHeaders(headers, {
    "portfolio name": 0.35, "variance": 0.35, "average cost paid": 0.35, "product name": 0.2,
    "card condition": 0.1, "price override": 0.2, "watchlist": 0.1,
  }),
  parse: (rows) => {
    const portfolio = Object.keys(rows[0] ?? {}).find((h) => normalizeHeader(h) === "portfolio name");
    return parseRows(rows, {
      aliases: {
        name: ["product name", ...ALIASES.name],
        variant: ["variance", ...ALIASES.variant],
        // Collectr tracks values, not asking prices. An override is the user's own figure for that value.
        market: ["price override", "market price", ...ALIASES.market, "price"],
        price: ["asking price", "list price"],
      },
      refine(card, row) {
        // Someone who keeps a portfolio called "PC" or "For trade" has already told us the intent.
        const intent = portfolio && parseIntent(row[portfolio]);
        if (intent && !card.intent) card.intent = intent;
      },
    });
  },
};
