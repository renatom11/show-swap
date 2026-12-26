// eBay asking prices through the Browse API. Active listings only: sold prices sit behind the Marketplace
// Insights API, which eBay opens to approved partners. Read README.md on eBay's terms before adding keys.
import { baseName, finishOf, gameOf, isGraded, isSealed, languageOf, norm, setKey, tokens, wornNote } from "../cardtext";
import { HttpError, requestJson } from "../http";
import { askedBasis, soldOnEbay, type PriceableCard, type PriceProvider } from "../types";

const TOKEN_URL = "https://api.ebay.com/identity/v1/oauth2/token";
const SEARCH_URL = "https://api.ebay.com/buy/browse/v1/item_summary/search";
const SCOPE = "https://api.ebay.com/oauth/api_scope";
/** Fewer matching listings than this is one seller's hope, not a market. */
export const MIN_SAMPLE = 4;
const MAX_QUERY = 100; // eBay cuts longer keyword strings off

export interface ItemSummary {
  itemId: string;
  title: string;
  price?: { value: string; currency: string };
  buyingOptions?: string[];
}

// ---- What the card is, in title words ----

const NAME_SUFFIX = /^(jr|sr|ii|iii|iv)$/;
const isSports = (c: PriceableCard) => gameOf(c) === null;
const words = (s: string) => ` ${norm(s)} `;

/** Things that make a different, differently priced card. A title and the card must agree on every one. */
const EITHER_WAY: RegExp[] = [
  /\b(1st|first) ed(ition)?\b/, /\bshadowless\b/, /\b(reverse|rev)\b/, /\bstaff\b/, /\bpre ?release\b/, /\bstamp(ed)?\b/,
  /\bmaster ?ball\b/, /\bpoke ?ball\b/, /\b(jumbo|oversized?)\b/, /\b(error|misprint|miscut)\b/, /\bgold star\b/, /\bmanga\b/,
  /\bbase set 2\b/, /\bcelebrations?\b|\bclassic collection\b/, // later reprints that keep the old name and number
  /\b(auto|autos|autograph|autographed|autographs|signed|signature|signatures|rpa)\b/,
];
/** Sports parallels and inserts. For card games these words are usually just part of a name. */
const SPORTS_ONLY: RegExp[] = [
  ...["silver", "gold", "red", "blue", "green", "purple", "orange", "pink", "black", "white", "bronze", "teal", "aqua",
    "neon", "holo", "wave", "mojo", "hyper", "shimmer", "ice", "disco", "scope", "camo", "velocity", "pulsar", "checkerboard",
    "snakeskin", "tiger", "zebra", "elephant", "sepia", "negative", "sapphire", "speckle", "sparkle", "lava", "laser",
    "variation", "sticker", "tiffany", "concourse", "premier", "courtside"].map((w) => new RegExp(`\\b${w}\\b`)),
  /\b(refractor|refractors)\b/, /\bx ?fractor\b/, /\btie ?dye\b/, /\b(patch|relic|jersey|rpa)\b/, /\bs?sp\b/, /\bmini\b/, /\bdraft\b/, /\bupdate\b/, /\bmonopoly\b/,
];
/** Team names that contain a colour. */
const TEAMS = /\b(red sox|white sox|blue jays|red wings|green bay|blue devils|red raiders|orange bowl|blue jackets|trail blazers|all black)\b/g;

const JUNK: RegExp[] = [
  /\b(lot|lots|bundle|bulk|set of|complete set|playset|you pick|u pick|pick your|pick a|choose|choice)\b/,
  /\b(reprint|reprints|rp|replica|proxy|proxies|fake|facsimile|custom|customs|orica|fan art|fanart|novelty|unofficial|tribute|aceo|art card)\b/,
  /\b(digital|online code|code card|ptcgo|ptcgl|tcg pocket|topps now digital|nft|download)\b/,
  /\b(empty|case only|slab only|label only|no card|display case|holder|stand|sleeve|sleeves|toploader|magnet|poster|print|keychain|pin|coin|metal|gold plated|24k)\b/,
  /\b(booster|box|pack|packs|repack|mystery|break|breaks|razz|sealed|blaster)\b/,
  /\b(read desc|read description|please read)\b/,
];
const NOT_ENGLISH = /\b(japanese|japan|jpn|jp|korean|chinese|thai|indonesian|german|french|italian|spanish|portuguese|russian|dutch|polish)\b/;

const COMPANY = "(?:psa|bgs|beckett|bvg|bccg|cgc|sgc|csg|hga|gma|tag|ace|ars|ags|ksa|mnt|pcg|isa)";
const GRADE_WORDS = "(?:gem|mt|mint|nm|near|ex|exmt|vg|good|pristine|perfect|graded|grade|black|label|gold|authentic|auto)";
const ANY_GRADE = new RegExp(`\\b${COMPANY}(?: ${GRADE_WORDS})* (\\d{1,2}(?:\\.5)?)(?![\\d.])`, "g");
const HOPEFUL = /\b(psa|bgs|cgc|sgc) (ready|candidate|worthy|potential|bound)\b|\b(ready|candidate|potential|possible|crossover|cross over|regrade|resub)\b/;

const graderKey = (g: string) => (norm(g) === "beckett" ? "bgs" : norm(g));

/** Does this title's slab match? Every grade the title mentions must be the card's own. */
function gradeMatches(title: string, card: PriceableCard): boolean {
  const grader = graderKey(card.grader), grade = norm(card.grade);
  const t = title.replace(/\bbeckett\b/g, "bgs");
  if (grade === "authentic") return new RegExp(`\\b${grader} (?:\\w+ )?(?:authentic|auth|altered)\\b`).test(t);
  const seen = [...t.matchAll(ANY_GRADE)].map((m) => ({ grader: m[0].split(" ")[0], grade: m[1] }));
  if (!seen.length || seen.some((s) => s.grader !== grader || s.grade !== grade)) return false;
  // A BGS Black Label 10 or a CGC Pristine 10 is a tier of its own.
  return [/\bblack label\b/, /\bpristine\b/].every((re) => re.test(t) === re.test(words(`${card.grade} ${card.variant}`)));
}

/** "4/102" -> matches 4, #4, 004 or 4/102 in a title, but not 14 or 4.5. */
function hasNumber(rawTitle: string, cardNumber: string): boolean {
  const n = cardNumber.toLowerCase().replace(/[#\s]/g, "").split("/")[0].replace(/^0+(?=\d)/, "");
  if (!n) return true;
  const escaped = n.replace(/[^a-z0-9]/g, "\\$&");
  return new RegExp(`(?<![a-z0-9/])(?<!\\d\\.)0*${escaped}(?![a-z0-9]|\\.\\d)`).test(rawTitle);
}

/** Is this listing the card itself, in this grade, sold on its own? Pure, so it can be tested title by title. */
export function titleMatches(title: string, card: PriceableCard): boolean {
  const own = words(`${card.name} ${card.set_name} ${card.variant}`).replace(TEAMS, " ");
  const t = words(title).replace(TEAMS, " ");
  const has = new Set(t.trim().split(" "));

  if (!tokens(baseName(card.name)).filter((w) => !NAME_SUFFIX.test(w)).every((w) => has.has(w))) return false;
  if (JUNK.some((re) => re.test(t) && !re.test(own))) return false;
  if (HOPEFUL.test(t) || /\b(?:10|9)\s*\?/.test(title)) return false;

  if (isGraded(card)) {
    if (!gradeMatches(t, card)) return false;
  } else if (new RegExp(`\\b${COMPANY.replace("|tag|ace", "")}\\b|\\b(graded|slab|slabbed)\\b`).test(t)) {
    return false;
  }
  // The grade is out of the way before looking for the card number, so "PSA 10" is not card number 10.
  const withoutGrade = title.toLowerCase().replace(
    new RegExp(`\\b${COMPANY}[\\s:#-]*(?:${GRADE_WORDS}[\\s/-]*)*\\d{1,2}(?:\\.\\d)?`, "g"), " ");
  if (!hasNumber(withoutGrade, card.card_number)) return false;

  const language = languageOf(card);
  if (language === "english" ? NOT_ENGLISH.test(t) : language === "japanese" && !/\b(japanese|japan|jpn|jp)\b/.test(t)) return false;

  // Sellers grade raw cards by eye, but one they call played is no guide to a near-mint copy.
  if (!isGraded(card) && !wornNote(card) && /\b(lp|mp|hp|dmg|damaged?|played|poor|creased?|filler)\b/.test(t)) return false;

  const sports = isSports(card);
  for (const re of sports ? [...EITHER_WAY, ...SPORTS_ONLY] : EITHER_WAY) if (re.test(t) !== re.test(own)) return false;
  if (sports) {
    if (card.year && !new RegExp(`(?<!\\d)${card.year}(?!\\d)`).test(title)) return false;
    // Print runs: "/25" on one side only is a different card.
    const run = (s: string) => /(?:^|[^\d])\/\s?(\d{1,4})\b/.exec(s)?.[1] ?? /\b\d{1,4}\/(\d{1,4})\b/.exec(s)?.[1] ?? "";
    if (run(title.replace(/\b(19|20)\d\d\/\d\d\b/g, " ")) !== run(card.variant)) return false;
    const generic = /^(the|panini|topps|basketball|football|baseball|hockey|soccer|update|trading|cards?|nba|nfl|mlb|\d{4}|\d\d)$/;
    if (!tokens(card.set_name).filter((w) => !generic.test(w)).every((w) => has.has(w))) return false;
  } else {
    // "4/102" settles the set by itself; "4/130" rules it out. With neither, the title has to name the set.
    const own = /\/\s*[a-z]*0*(\d+)/i.exec(card.card_number)?.[1];
    const totals = [...withoutGrade.matchAll(/\d\s?\/\s?[a-z]*0*(\d+)/g)].map((m) => m[1]);
    if (own && totals.length) return totals.includes(own);
    return tokens(setKey(card.set_name)).every((w) => has.has(w));
  }
  return true;
}

// ---- The search ----

/** A hyphen in front of a word would tell eBay to leave out everything with that word: "Premium Booster -The Best-". */
const plain = (s: string) => s.replace(/(?<![^\s])-+|-+(?![^\s])/g, " ").replace(/\b([A-Za-z])\.\s?(?=[A-Za-z]\.)/g, "$1").replace(/[()#,.:/*"]+/g, " ").replace(/\s+/g, " ").trim();

/** Variant words worth searching for. Rarity names and "Unlimited" are left out: most sellers do not write them. */
function variantWords(card: PriceableCard): string {
  const v = words(card.variant);
  const found = [...EITHER_WAY.slice(1), ...(isSports(card) ? SPORTS_ONLY : [])].flatMap((re) => re.exec(v)?.[0] ?? []);
  return [...(finishOf(card).first ? ["1st"] : []), ...new Set(found)].join(" ");
}

/** Keywords for this card, most identifying parts kept when eBay's length limit bites. */
export function ebayQuery(card: PriceableCard): string {
  const parts = {
    year: isSports(card) && card.year && !card.set_name.includes(String(card.year)) ? String(card.year) : "",
    set: plain(card.set_name.replace(/^\s*[A-Za-z0-9.-]{1,7}:\s*/, "")),
    name: plain(baseName(card.name)),
    number: card.card_number.replace(/[#\s]/g, "").split("/")[0],
    variant: variantWords(card),
    language: languageOf(card) === "japanese" && !/japan/i.test(card.name + card.set_name) ? "japanese" : "",
    grade: plain(card.grader) + (card.grade ? ` ${card.grade.trim()}` : ""),
  };
  const text = () => Object.values(parts).map((s) => s.trim()).filter(Boolean).join(" ");
  for (const key of ["variant", "set", "year"] as const) if (text().length > MAX_QUERY) parts[key] = "";
  return text().slice(0, MAX_QUERY).trim();
}

/** For somebody who looks through them. In One Piece the other picture has the number of the plain card, and every seller has another word for it: any of these will do. */
export function soldWords(card: PriceableCard): string {
  const q = ebayQuery(card), other = /\bone piece\b/i.test(card.category) && /\b(parallel|alternate art|alt art)\b/i.test(card.variant) ? " (alt,alternate,parallel)" : "";
  return q.length + other.length > MAX_QUERY ? q : q + other;
}

const siteSearch = (card: PriceableCard) => `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: ebayQuery(card) })}`;

/** The middle price of the listings that really are this card, or null when there are too few. */
export function medianOfListings(items: readonly ItemSummary[], card: PriceableCard): { cents: number; count: number } | null {
  const seen = new Set<string>();
  const cents: number[] = [];
  for (const item of items) {
    if (seen.has(item.itemId)) continue;
    seen.add(item.itemId);
    const amount = Number(item.price?.value);
    if (item.price?.currency !== "USD" || !Number.isFinite(amount) || amount <= 0) continue;
    if (item.buyingOptions && !item.buyingOptions.includes("FIXED_PRICE")) continue; // a running bid is not a price yet
    if (titleMatches(item.title ?? "", card)) cents.push(Math.round(amount * 100));
  }
  if (cents.length < MIN_SAMPLE) return null;
  cents.sort((a, b) => a - b);
  const mid = cents.length >> 1;
  return { cents: cents.length % 2 ? cents[mid] : Math.round((cents[mid - 1] + cents[mid]) / 2), count: cents.length };
}

// ---- Access token ----

let token: { value: Promise<string>; expiresAt: number } | null = null;
export const clearEbayToken = () => { token = null; };

function accessToken(): Promise<string> {
  if (token && Date.now() < token.expiresAt) return token.value;
  const id = process.env.EBAY_CLIENT_ID ?? "", secret = process.env.EBAY_CLIENT_SECRET ?? "";
  const mine = { value: Promise.resolve(""), expiresAt: Date.now() + 60_000 };
  mine.value = (async () => {
    const res = await requestJson<{ access_token?: string; expires_in?: number }>(TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: SCOPE }).toString(),
    });
    if (!res?.access_token) throw new Error("eBay gave no access token");
    mine.expiresAt = Date.now() + Math.max(60, (res.expires_in ?? 7200) - 300) * 1000;
    return res.access_token;
  })();
  token = mine;
  mine.value.catch(() => { if (token === mine) token = null; });
  return mine.value;
}

function categoryOf(card: PriceableCard): string {
  if (gameOf(card)) return "183454"; // CCG Individual Cards
  return /basketball|football|baseball|hockey|soccer|golf|tennis|racing|wrestling|boxing|mma|ufc|sport/i.test(card.category)
    ? "261328" // Sports Trading Card Singles
    : ""; // unknown: search everywhere, the title check still applies
}

async function search(card: PriceableCard): Promise<ItemSummary[]> {
  const params = new URLSearchParams({ q: ebayQuery(card), limit: "100" });
  const category = categoryOf(card);
  if (category) {
    params.set("category_ids", category);
    params.set("filter", `conditionIds:{${isGraded(card) ? "2750" : "4000"}}`); // for cards: graded / ungraded
  }
  for (let attempt = 0; ; attempt++) {
    const bearer = await accessToken();
    try {
      const res = await requestJson<{ itemSummaries?: ItemSummary[] }>(`${SEARCH_URL}?${params}`, {
        headers: { Authorization: `Bearer ${bearer}`, "X-EBAY-C-MARKETPLACE-ID": "EBAY_US" },
      });
      return res?.itemSummaries ?? [];
    } catch (err) {
      if (attempt > 0 || !(err instanceof HttpError) || err.status !== 401) throw err;
      token = null; // revoked early: get one new token and try once more
    }
  }
}

export const ebay: PriceProvider = {
  source: "ebay",
  enabled: () => Boolean(process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET),
  relevant: () => true,
  async quote(card) {
    // A half-known slab ("PSA", no grade) could be any price, and a sealed box is not a single.
    if (isSealed(card) || !card.name.trim() || (isGraded(card) && !(card.grader.trim() && card.grade.trim()))) return null;
    if (!card.card_number.trim() && !card.set_name.trim()) return null;
    const median = medianOfListings(await search(card), card);
    return median && { cents: median.cents, basis: `${askedBasis(median.count)}${wornNote(card)}`, url: siteSearch(card) };
  },
  link: (card) => ({ source: "ebay", label: "What it sold for on eBay", url: soldOnEbay(soldWords(card)) }),
};
