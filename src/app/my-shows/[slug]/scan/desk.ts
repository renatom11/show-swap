// What the scanner knows, on its way to the browser: see src/lib/rows.ts.
import type { NoCert, ScanCard, ScanDesk } from "@/lib/data";
import { packRows, unpackRows, type PackedRows } from "@/lib/rows";

export type PackedDesk = Omit<ScanDesk, "cards" | "noCert"> & { cards: PackedRows<ScanCard>; noCert: PackedRows<NoCert> };
export const packDesk = ({ cards, noCert, ...rest }: ScanDesk): PackedDesk => ({ ...rest, cards: packRows(cards), noCert: packRows(noCert) });
export const unpackDesk = ({ cards, noCert, ...rest }: PackedDesk): ScanDesk => ({ ...rest, cards: unpackRows(cards), noCert: unpackRows(noCert) });
