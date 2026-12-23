// Card Ladder (cardladder.com)
//
// Two file layouts are handled:
//  1. The official bulk-upload template. Columns named in Card Ladder's help center: Quantity, Player, Year, Set,
//     Variation, Number, Category, Condition, Estimated Value, Ladder ID, Notes, Sold Price.
//     https://cardladder.zendesk.com/hc/en-us/articles/11942281221783
//  2. The collection export. Only "Subject" and "Current Value" are attested, by a third-party importer
//     (https://www.pcvaults.com/features/import). The rest of that layout is a GUESS ("Slab Serial #",
//     "Date Sold"...), so everything falls back to the shared synonyms.
//
// Condition holds the grade ("PSA 10") or a raw condition. Ladder ID names a card, not a copy.
// "Investment" is what the user paid and is never read.
import type { Importer } from "./types";
import { ALIASES } from "./columns";
import { parseRows, scoreHeaders } from "./engine";

export const cardladder: Importer = {
  source: "cardladder",
  label: "Card Ladder",
  exportHelp: [
    "Sign in to Card Ladder on a computer at app.cardladder.com and open your Collection.",
    "Look for the option to export or download the collection as a CSV and save the file.",
    "Can't find it? The spreadsheet you used for Card Ladder's \"Upload CSV\" works here too.",
    "Upload the CSV here.",
  ],
  detect: (headers) => scoreHeaders(headers, {
    "ladder id": 0.9, "slab serial number": 0.4, "slab serial": 0.4, "subject": 0.25, "current value": 0.3,
    "player": 0.2, "variation": 0.2, "investment": 0.2, "estimated value": 0.15, "sold price": 0.1,
  }),
  parse: (rows) => parseRows(rows, {
    aliases: {
      name: ["player", "subject", ...ALIASES.name],
      variant: ["variation", ...ALIASES.variant],
      externalId: ["ladder id", ...ALIASES.externalId],
      market: ["current value", "estimated value", ...ALIASES.market, "price"],
      price: ["asking price", "list price"],
    },
  }),
};
