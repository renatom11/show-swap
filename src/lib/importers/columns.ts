// Header matching: which spreadsheet column feeds which ShowSwap field.

export type Field =
  | "name" | "category" | "set" | "number" | "year" | "variant" | "condition"
  | "grade" | "grader" | "cert" | "quantity" | "asking" | "market" | "image" | "notes"
  | "externalId" | "intent" | "forSale" | "forTrade" | "pc" | "sold" | "status" | "watchlist";

export type Aliases = Partial<Record<Field, string[]>>;

/** Synonyms in priority order. Written in normalized form (see normalizeHeader). */
export const ALIASES: Record<Field, string[]> = {
  name: ["card name", "name", "player name", "player", "character", "subject", "product name", "item name",
    "product", "item", "title", "card title", "card", "card description", "description"],
  category: ["category", "game", "sport", "tcg", "franchise", "product line"],
  set: ["set name", "set", "card set", "expansion", "series", "product set", "brand"],
  number: ["card number", "card no", "number", "no", "collector number", "num"],
  year: ["year", "card year", "release year", "season"],
  variant: ["variant", "variation", "variance", "parallel", "finish", "printing", "foil", "edition"],
  condition: ["card condition", "condition", "raw condition", "cond"],
  grade: ["grade", "card grade", "numeric grade", "grade value"],
  grader: ["grader", "grading company", "grading co", "grading service", "graded by", "grade company", "company"],
  cert: ["cert number", "cert", "cert no", "certification number", "certification", "certificate number",
    "slab serial", "slab serial number", "slab number", "psa cert"], // not "serial number": usually a print run (10/99),
  quantity: ["quantity", "qty", "count", "copies", "number of copies", "number of cards", "amount owned", "owned"],
  // ShowSwap has no asking price: the price is set in person at the booth. These headings are claimed here only
  // so that a vendor's own asking or list price can never be read as a market value. The engine never reads them.
  asking: ["asking price", "ask price", "ask", "asking", "list price", "listing price", "listed price", "my price",
    "sticker price", "sale price", "selling price", "sell price", "buy it now", "buy it now price", "bin price"],
  // A bare "price" in a collection export is what the card is worth, so it is last in line here.
  market: ["market price", "market value", "current value", "estimated value", "est value", "tcg market price",
    "current price", "value", "fair market value", "fmv", "comp", "comps", "price"],
  image: ["image url", "image", "image link", "photo", "photo url", "picture", "front image", "front image url"],
  notes: ["notes", "note", "comments", "comment"],
  externalId: ["external id", "item id", "card id", "product id", "asset id", "sku", "tcgplayer id"], // not bare "id": often a row number
  intent: ["intent", "availability", "status", "listing status"],
  forSale: ["for sale", "is for sale"],
  forTrade: ["for trade", "is for trade", "tradeable", "trade"],
  pc: ["pc", "personal collection", "nfs", "not for sale"],
  sold: ["sold price", "date sold", "sold date", "sold for", "sold", "sold on"],
  status: ["status", "listing status"],
  watchlist: ["watchlist", "watch list", "wishlist"],
};

/** Each "(" up to the next ")" becomes a space. Scans once: a regex is quadratic on a run of "(". */
function stripParentheses(text: string): string {
  let out = "";
  let from = 0;
  for (;;) {
    const open = text.indexOf("(", from);
    const close = open < 0 ? -1 : text.indexOf(")", open);
    if (close < 0) return out + text.slice(from);
    out += `${text.slice(from, open)} `;
    from = close + 1;
  }
}

/**
 * True when a heading says, anywhere, that the column holds what the vendor paid or earned: "Price (Paid)",
 * "Avg Cost", "Value (P/L, profit)". Reads the whole heading because normalizeHeader drops parentheses.
 * Matches inside words ("PricePaid"): wrongly skipping a column is cheap, publishing a cost is not.
 * "Buy It Now" is an asking price, so it is allowed.
 */
export function isCostHeader(header: string): boolean {
  const text = header.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "").toLowerCase();
  return /paid|cost|cogs|purchas|bought|invest|acqui|spent|spend|expense|profit|margin|markup/.test(text)
    || /\b(basis|pay|payed|roi|gain|gains|loss)\b|\bbuy(ing)?\b(?!\s?(it\s?)?now\b)/.test(text.replace(/[^\p{L}\p{N}]+/gu, " "));
}

/**
 * True when a heading says, anywhere, that the column is the vendor's own asking or list price: "Price (asking)",
 * "Price (Buy It Now)", "List Price USD". Reads the whole heading because normalizeHeader drops parentheses.
 * Such a column is never a market value.
 */
export function isAskingHeader(header: string): boolean {
  const text = header.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
  return /\b(ask|asking|list|listed|listing|sticker|sale|sell|selling|bin|buy (it )?now)\b/.test(text);
}

/** "Market Price (As of 2026-12-01)" -> "market price"; "Card #" -> "card number". */
export function normalizeHeader(header: string): string {
  return stripParentheses(header).replace(/#/g, " number ").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\bnumber number\b/g, "number");
}

// Partial matches must never pick up what a vendor paid, sale history, totals or bookkeeping columns.
const NEVER_PARTIAL =
  /\b(cost|paid|purchase|purchased|bought|buy|acquired|invested|investment|sold|date|profit|loss|gain|roi|change|tax|fee|fees|shipping|total|pop|population|id|currency|email|team|file|store|portfolio|user|owner|seller|buyer|binder|folder|list|location|high|low|average|avg|last|code)\b/;
const PARTIAL_FIELDS: Field[] = ["name", "category", "set", "number", "year", "variant", "condition", "grade",
  "grader", "cert", "quantity", "asking", "market", "image", "notes"];

export type ColumnMap = Partial<Record<Field, string[]>>;

/**
 * For each field, the matching columns in priority order. Exact (normalized) synonyms win; leftover
 * columns are then matched when they contain a synonym as a whole phrase, longest synonym first.
 * Columns about what the vendor paid are never mapped, whatever the importer asks for, and a column that is the
 * vendor's asking price is never the market value.
 */
export function mapColumns(headers: string[], overrides: Aliases = {}): ColumnMap {
  const aliases = { ...ALIASES, ...overrides };
  const normalized = headers.filter((h) => !isCostHeader(h)).map((h) => [h, normalizeHeader(h)] as const);
  const map: ColumnMap = {};
  const claimed = new Set<string>();
  for (const field of Object.keys(aliases) as Field[]) {
    for (const alias of aliases[field] ?? []) {
      for (const [header, norm] of normalized) {
        if (norm !== alias || map[field]?.includes(header)) continue;
        (map[field] ??= []).push(header);
        claimed.add(header);
      }
    }
  }
  for (const [header, norm] of normalized) {
    if (claimed.has(header) || NEVER_PARTIAL.test(norm)) continue;
    let best: { field: Field; length: number } | null = null;
    for (const field of PARTIAL_FIELDS) {
      for (const alias of aliases[field] ?? []) {
        if (` ${norm} `.includes(` ${alias} `) && alias.length > (best?.length ?? 0)) best = { field, length: alias.length };
      }
    }
    if (best) (map[best.field] ??= []).push(header);
  }

  if (map.market) {
    map.market = map.market.filter((h) => !isAskingHeader(h));
    if (!map.market.length) delete map.market;
  }

  // Next to a real name column ("Player / Character"), a "Product" column means the set, not the card.
  const isProduct = (h: string) => normalizeHeader(h) === "product";
  const isNameLike = (h: string) => /\b(player|character|subject|name)\b/.test(normalizeHeader(h));
  if (map.name?.some(isNameLike) && map.name.some(isProduct)) {
    map.set = [...(map.set ?? []), ...map.name.filter(isProduct)];
    map.name = map.name.filter((h) => !isProduct(h));
  }
  return map;
}
