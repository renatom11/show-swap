// Collectr (getcollectr.com)
//
// The columns are those of two real exports (2025 and 2026, see FORMATS.md): the newer one has Price Override and Notes as well.
// "Price Override" is a figure the user typed over Collectr's, so it is not read: only "Market Price" is Collectr's.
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
  parse: (rows, answers) => {
    const portfolio = Object.keys(rows[0] ?? {}).find((h) => normalizeHeader(h) === "portfolio name");
    return parseRows(rows, {
      answers,
      alsoRead: portfolio ? [portfolio] : [],
      aliases: {
        name: ["product name", ...ALIASES.name],
        variant: ["variance", ...ALIASES.variant],
      },
      refine(card, row) {
        // Someone who keeps a portfolio called "PC" or "For trade" has already told us the intent.
        const intent = portfolio && parseIntent(row[portfolio]);
        if (intent && !card.intent) card.intent = intent;
      },
    });
  },
};
