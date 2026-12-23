// Any other spreadsheet: columns are matched by synonym (see columns.ts), then by partial header.
import type { Importer } from "./types";
import { mapColumns } from "./columns";
import { parseRows } from "./engine";

export const generic: Importer = {
  source: "generic",
  label: "Any spreadsheet",
  exportHelp: [
    "Export your list as CSV from the app you use, or choose File > Download > CSV in Google Sheets or Excel.",
    "Make sure the first row has column headings. Only a card name is required.",
    "Helpful headings: Name, Set, Card Number, Year, Variant, Condition, Grader, Grade, Cert Number, Quantity, Market Value.",
    "Upload the CSV here.",
  ],
  // Always loses to a platform match, which needs 0.5 (see detectSource).
  detect: (headers) => (mapColumns(headers).name ? 0.1 : 0),
  parse: (rows) => parseRows(rows, { readTitle: true }),
};
