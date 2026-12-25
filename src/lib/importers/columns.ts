// Header matching: which spreadsheet column feeds which ShowSwap field.

export type Field =
  | "name" | "category" | "set" | "number" | "year" | "variant" | "condition"
  | "grade" | "grader" | "cert" | "quantity" | "market" | "image" | "notes"
  | "externalId" | "language" | "intent" | "forSale" | "forTrade" | "pc" | "sold" | "status" | "watchlist" | "sku" | "place";

export type Aliases = Partial<Record<Field, string[]>>;

/** Synonyms in priority order. Written in normalized form (see normalizeHeader). */
export const ALIASES: Record<Field, string[]> = {
  name: ["card name", "name", "player name", "player", "character", "subject", "product name", "item name",
    "product", "item", "title", "card title", "card", "card description", "description"],
  category: ["category", "game", "sport", "tcg", "franchise", "product line"],
  set: ["set name", "set", "card set", "expansion", "series", "product set", "brand", "console name"],
  number: ["card number", "card no", "number", "no", "collector number", "num"], // never "item number": eBay's listing
  year: ["year", "card year", "release year", "season", "yr", "card yr", "years"],
  variant: ["variant", "variation", "variance", "parallel", "finish", "printing", "foil", "edition"],
  condition: ["card condition", "condition", "raw condition", "cond"],
  grade: ["grade", "card grade", "numeric grade", "grade value", "include string"], // the last is PriceCharting's
  grader: ["grader", "grading company", "grading co", "grading service", "graded by", "grade company", "company"],
  cert: ["cert number", "cert", "cert no", "certification number", "certification", "certificate number",
    "slab serial", "slab serial number", "slab number", "psa cert", "grading cert id"], // not "serial number": usually a print run (10/99),
  quantity: ["quantity", "qty", "count", "copies", "number of copies", "number of cards", "amount owned", "owned"],
  // Only what cannot be the vendor's own figure: see isMarketHeader, which has the last word. An app's own name for its value
  // ("Alt Value") comes with the importer of that app.
  market: ["market price", "market value", "tcg market price", "current market value", "fair market value", "fmv", "market"],
  image: ["image url", "image", "image link", "photo", "photo url", "picture", "front image", "front image url"],
  notes: ["notes", "note", "comments", "comment"],
  externalId: ["external id", "item id", "card id", "product id", "asset id", "sku", "tcgplayer id"], // not bare "id": often a row number
  language: ["language", "card language", "lang"],
  intent: ["intent", "availability", "status", "listing status"],
  forSale: ["for sale", "is for sale"],
  forTrade: ["for trade", "is for trade", "tradeable", "trade"],
  pc: ["pc", "personal collection", "nfs", "not for sale"],
  sold: ["sold price", "date sold", "sold date", "sold for", "sold", "sold on"],
  status: ["status", "listing status"],
  watchlist: ["watchlist", "watch list", "wishlist"],
  // A shop's own marks. Kept for the vendor and their helpers, never shown to visitors (src/lib/data/shop-marks.ts).
  sku: ["sku", "sku number", "stock number", "stock no", "inventory number", "custom label"],
  place: ["loc", "location", "bin", "case", "box", "binder", "shelf", "drawer", "bin number", "bin no", "box number", "box no", "storage location"],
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

const words = (header: string) => header.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "").toLowerCase();

/**
 * True when a heading cannot be anything but a market value: "Market Value", "TCG Market Price", "FMV". ShowSwap shows no price of a
 * vendor's own, and "Price", "Value", "Est." or "Comp" in a file made by hand is most often just that, so none of them counts. Nor do
 * "90% of market", "My market price", "Market price (asking)" and "TCG Marketplace Price", which is what a seller asks on TCGplayer.
 */
export function isMarketHeader(header: string): boolean {
  const text = words(header).replace(/\bas of\b.*/, "");
  return /\b(market|fmv)\b/.test(text) && !isCostHeader(header) && !/[%\d]/.test(text)
    && !/\b(my|our|mine|of|off|under|below|above|over|minus|less|percent|pct|ask|asking|list|listed|listing|sticker|sale|sell|selling|bin|buy|total|low|high|change|trend|date|source|link|url|currency|notes?)\b/.test(text.replace(/[^\p{L}\p{N}]+/gu, " "));
}

/** A column about money that is neither a market value nor what was paid: what the vendor asks, or thinks that a card is worth. */
export const isPriceHeader = (header: string) =>
  /price|\$|\b(value|worth|ask|asking|sticker|comps?|est|estimated?|buy it now|market|fmv)\b/.test(words(header).replace(/[_-]/g, " ")) && !/\bgrade|currency|location/.test(words(header));

/** How many fields a row names word for word, when a name is among them. A heading row in the middle of a file is told by it. */
export function exactHeadings(cells: string[]): number {
  const found = new Set<Field>();
  for (const cell of cells) {
    const norm = cell.length > 60 ? "" : normalizeHeader(cell);
    if (norm) for (const f of Object.keys(ALIASES) as Field[]) if (ALIASES[f].includes(norm)) found.add(f);
  }
  return found.has("name") ? found.size : 0;
}

/** The heading once more, in the middle of a list: every cell that says something says what stands above it. Costs were taken out of it before it was sent. */
export function repeats(cells: string[], headings: string[]): boolean {
  let said = 0;
  for (const [i, cell] of cells.entries()) if (cell.trim()) { if (normalizeHeader(cell) !== normalizeHeader(headings[i] ?? "")) return false; said++; }
  return said > 1;
}

/** "Market Price (As of 2026-12-01)" -> "market price"; "Card #" -> "card number". */
export function normalizeHeader(header: string): string {
  return stripParentheses(header).replace(/#/g, " number ").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\bnumber number\b/g, "number");
}

// Partial matches must never pick up what a vendor paid, sale history, totals or bookkeeping columns.
const NEVER_PARTIAL =
  /\b(cost|paid|purchase|purchased|bought|buy|acquired|invested|investment|sold|date|profit|loss|gain|roi|change|tax|fee|fees|shipping|total|pop|population|id|currency|email|team|file|store|portfolio|user|owner|seller|buyer|binder|folder|list|location|high|low|average|avg|last|code|region|sorting|tradelist|trade)\b|^item number$/;
const PARTIAL_FIELDS: Field[] = ["name", "category", "set", "number", "year", "variant", "condition", "grade",
  "grader", "cert", "quantity", "image", "notes"];

export type ColumnMap = Partial<Record<Field, string[]>>;

/**
 * For each field, the matching columns in priority order. Exact (normalized) synonyms win; leftover
 * columns are then matched when they contain a synonym as a whole phrase, longest synonym first.
 * Columns about what the vendor paid are never mapped, whatever the importer asks for. A market value comes from an
 * unmistakable heading (isMarketHeader) or from `appValue`, the names an app itself gives its value.
 */
export function mapColumns(headers: string[], overrides: Aliases = {}, appValue: readonly string[] = []): ColumnMap {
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
    if (claimed.has(header) || NEVER_PARTIAL.test(norm) || isPriceHeader(header)) continue; // "Card price" is no name
    let best: { field: Field; length: number } | null = null;
    for (const field of PARTIAL_FIELDS) {
      for (const alias of aliases[field] ?? []) {
        if (` ${norm} `.includes(` ${alias} `) && alias.length > (best?.length ?? 0)) best = { field, length: alias.length };
      }
    }
    if (best) (map[best.field] ??= []).push(header);
  }

  const values = [...appValue.flatMap((a) => normalized.filter(([, norm]) => norm === a).map(([h]) => h)),
    ...[...(map.market ?? []), ...headers].filter(isMarketHeader)];
  if (values.length) map.market = [...new Set(values)];
  else delete map.market;

  // Magic apps call the set "Edition". Beside a real set column it is "1st Edition".
  const edition = map.variant?.filter((h) => normalizeHeader(h) === "edition") ?? [];
  if (!map.set && edition.length && headers.some((h) => /^(foil|tradelist count)$/.test(normalizeHeader(h)))) {
    map.set = edition;
    map.variant = map.variant!.filter((h) => !edition.includes(h));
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
