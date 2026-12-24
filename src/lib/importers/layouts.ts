// Apps whose files are read as a spreadsheet, told by their headings. Only layouts seen in a real file or in several independent
// descriptions of one: see FORMATS.md for where, and how sure we are.
import { normalizeHeader } from "./columns";

interface Layout { app: string; has: string[]; /** An app for one game only. */ category?: string }
const LAYOUTS: Layout[] = [
  { app: "TCGplayer", has: ["simple name", "product id", "price each"] },
  { app: "TCGplayer", has: ["tcgplayer id", "product line", "product name"] },
  { app: "PriceCharting", has: ["console name", "product name", "include string"] },
  { app: "Dragon Shield", has: ["folder name", "trade quantity", "card name"] },
  { app: "Sorted", has: ["list type", "list name", "card name", "price bought"] },
  { app: "TCG Collector", has: ["tcg region", "expansion", "card name"] },
  { app: "ManaBox", has: ["manabox id", "name"], category: "Magic" },
  { app: "Moxfield", has: ["tradelist count", "edition", "proxy"], category: "Magic" },
  { app: "Deckbox", has: ["tradelist count", "edition", "artist proof"], category: "Magic" },
  { app: "eBay", has: ["item number", "title", "available quantity"] },
];
export function layoutOf(headers: string[]): Layout | undefined {
  const names = new Set(headers.map(normalizeHeader));
  return LAYOUTS.find((l) => l.has.every((h) => names.has(h)));
}

/** PriceCharting: "Charizard [1st Edition] #4" in "Pokemon Base Set", "Bob Stanley #37" in "Baseball Cards 1989 Topps". */
export function readPriceCharting(name: string, set: string) {
  const m = /^(.*?)\s*(?:\[([^\]]*)\])?\s*(?:#(\S+))?$/.exec(name);
  const s = /^(Pokemon|Magic|YuGiOh|One Piece|(\w+) Cards)\s+(.+)$/i.exec(set);
  return { name: m?.[1] || name, variant: m?.[2] ?? "", number: m?.[3] ?? "", category: s ? s[2] ?? s[1] : "", set: s ? s[3] : set };
}
