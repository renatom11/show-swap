// Alt (alt.xyz)
//
// UNCONFIRMED: no collection export, public API or documented file format was found for Alt (checked December
// 2026). Every column name here is a guess. The adapter exists for files users get another way, such as a sheet
// kept by hand or a file supplied by Alt support, and relies on the shared synonyms. Alt holds mostly graded
// cards, so the cert number is the most useful column.
import type { Importer } from "./types";
import { ALIASES } from "./columns";
import { parseRows, scoreHeaders } from "./engine";

export const alt: Importer = {
  source: "alt",
  label: "Alt",
  exportHelp: [
    "We could not find a collection export in Alt, so this one takes a short spreadsheet.",
    "Sign in to Alt and open your Collection page.",
    "Make a sheet with one row per card and these headings: Name, Year, Set, Card Number, Grader, Grade, Cert Number, Alt Value.",
    "Save it as CSV and upload it here. If Alt support sends you a file of your collection, that works too.",
  ],
  detect: (headers) => scoreHeaders(headers, {
    "alt value": 0.9, "alt id": 0.9, "alt asset id": 0.9, "alt url": 0.6,
  }),
  parse: (rows) => parseRows(rows, {
    readTitle: true,
    aliases: {
      market: ["alt value", ...ALIASES.market, "price"],
      price: ["asking price", "list price", "listing price", "listed price"],
      externalId: ["alt id", "alt asset id", ...ALIASES.externalId],
    },
  }),
};
