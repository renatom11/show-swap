// TCGplayer market price for raw cards. TCGplayer gives out no new API keys, so the figure comes from two free
// services that carry it: TCGdex first for English Pokemon, tcgcsv.com for everything else and as the fallback.
import { baseName, gameOf, isGraded, isSealed, languageOf, norm, POKEMON, printingLabel, setKey, finishOf, SPECIAL_PRINTINGS, wornNote } from "../cardtext";
import type { PriceableCard, PriceProvider } from "../types";
import { tcgcsvPrice } from "./tcgcsv";
import { tcgdexPrice } from "./tcgdex";

export interface TcgPrice { dollars: number; printing: string; url: string }

function searchUrl(card: PriceableCard): string {
  const slug = gameOf(card)?.slug ?? "all";
  const q = new URLSearchParams();
  if (slug !== "all") q.set("productLineName", slug);
  q.set("q", [baseName(card.name), card.set_name].map((s) => s.trim()).filter(Boolean).join(" "));
  q.set("view", "grid");
  return `https://www.tcgplayer.com/search/${slug}/product?${q}`;
}

/** TCGdex does not tell stamped, patterned or shadowless copies apart reliably; tcgcsv.com lists them separately. */
function needsProductList(card: PriceableCard): boolean {
  const text = norm(`${card.name} ${card.set_name} ${card.variant}`);
  return SPECIAL_PRINTINGS.some((re) => re.test(text)) || (finishOf(card).first && setKey(card.set_name) === "base set");
}

export const tcgplayer: PriceProvider = {
  source: "tcgplayer",
  enabled: () => true,
  relevant: (card) => !isGraded(card) && gameOf(card) !== null,
  async quote(card) {
    const game = gameOf(card);
    if (!game || isSealed(card)) return null;
    const useTcgdex = game.categoryId === POKEMON && languageOf(card) === "english" && !needsProductList(card);
    let price: TcgPrice | null = null;
    let problem: unknown;
    if (useTcgdex) {
      try { price = await tcgdexPrice(card); } catch (err) { problem = err; }
    }
    price ??= await tcgcsvPrice(card, game.categoryId);
    if (!price) {
      if (problem) throw problem; // half the answer is missing, so this is not a trustworthy "no price"
      return null;
    }
    return {
      cents: Math.round(price.dollars * 100),
      basis: `Market price, ${printingLabel(price.printing)}${wornNote(card)}`,
      url: price.url || searchUrl(card),
    };
  },
  link: (card) => ({ source: "tcgplayer", label: "TCGplayer search", url: searchUrl(card) }),
};
