// Any other spreadsheet: columns are matched by synonym (see columns.ts), then by partial header.
import type { Importer } from "./types";
import { isMarketHeader, mapColumns } from "./columns";
import { parseRows } from "./engine";

export const generic: Importer = {
  source: "generic",
  label: "Any spreadsheet",
  exportHelp: [
    "From Excel, upload the file as it is (.xlsx). From Google Sheets, choose File, Download, CSV. On an iPhone, open it in Numbers, tap Share, Export, CSV.",
    "TCGplayer, PriceCharting, Dragon Shield, Sorted, TCG Collector, ManaBox, Moxfield and Deckbox files work as they are.",
    "Helpful headings: Name, Set, Card Number, Year, Variant, Condition, Grader, Grade, Cert Number, Quantity.",
    "Only a card name is required. Upload the file here.",
  ],
  // Always loses to a platform match, which needs 0.5 (see detectSource).
  detect: (headers) => (mapColumns(headers).name ? 0.1 : 0),
  // Its market values are for nobody (README, "Collections"), so the check names the column with everything else that is not used.
  parse: (rows, answers) => {
    const read = parseRows(rows, { readTitle: true, answers }), market = Object.keys(rows[0] ?? {}).filter((h) => isMarketHeader(h) && rows.some((r) => r[h]?.trim()));
    return market.length ? { ...read, unused: [...market, ...(read.unused ?? [])] } : read;
  },
};
