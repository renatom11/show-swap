// Pokemon prices from TCGdex (api.tcgdex.net): free, no key, and it carries TCGplayer's own market price.
// Docs: https://tcgdex.dev/reference/card#tcgplayer-pricing
import { baseName, choosePrinting, finishOf, sameName, sameNumber, setKey, type Finish } from "../cardtext";
import { memo, requestJson } from "../http";
import type { PriceableCard } from "../types";
import type { TcgPrice } from "./tcgplayer";

const API = "https://api.tcgdex.net/v2/en";

interface SetBrief { id: string; name: string }
interface CardBrief { id: string; localId: string; name: string }
type VariantPrices = { marketPrice?: number | null } | null;
type Pricing = { tcgplayer?: ({ unit?: string } & Record<string, unknown>) | null } | null;
interface DetailedVariant {
  type: string; subtype?: string; size?: string; stamp?: string[]; foil?: string;
  thirdParty?: { tcgplayer?: number }; pricing?: Pricing;
}
interface FullCard { id: string; name: string; localId: string; variants_detailed?: DetailedVariant[]; pricing?: Pricing }

const sets = memo<SetBrief[]>(24 * 3600_000, 1);
export const clearTcgdexCache = () => sets.clear();

/** Market price per printing. "updated" and "unit" sit beside the printings, so only price objects count. */
function marketPrices(pricing: Pricing | undefined): Map<string, number> {
  const out = new Map<string, number>();
  const tp = pricing?.tcgplayer;
  if (!tp || (tp.unit && tp.unit !== "USD")) return out;
  for (const [key, value] of Object.entries(tp)) {
    const market = value && typeof value === "object" ? (value as VariantPrices)?.marketPrice : null;
    if (typeof market === "number" && market > 0) out.set(key, market);
  }
  return out;
}

/** The physical variants that could be this card: standard size, right edition, no special stamp or pattern. */
function ordinaryVariants(card: FullCard, finish: Finish): DetailedVariant[] {
  return (card.variants_detailed ?? []).filter((v) => {
    const stamps = v.stamp ?? [];
    return (!v.size || v.size === "standard") && !v.foil && (!v.subtype || v.subtype === "unlimited")
      && stamps.every((s) => s === "1st-edition") && stamps.includes("1st-edition") === finish.first;
  });
}

function typeOfPrinting(key: string): string {
  return key.includes("reverse") ? "reverse" : key.includes("foil") ? "holo" : "normal";
}

export async function tcgdexPrice(card: PriceableCard): Promise<TcgPrice | null> {
  const wanted = setKey(card.set_name);
  if (!wanted || !card.card_number.trim()) return null; // the name alone does not identify a printing
  const setList = await sets.get("sets", async () => (await requestJson<SetBrief[]>(`${API}/sets`)) ?? []);
  const setIds = new Set(setList.filter((s) => setKey(s.name) === wanted).map((s) => s.id));
  if (!setIds.size) return null;

  const found = (await requestJson<CardBrief[]>(`${API}/cards?${new URLSearchParams({ name: baseName(card.name) })}`)) ?? [];
  const matches = found.filter((c) =>
    setIds.has(c.id.slice(0, c.id.lastIndexOf("-"))) && sameNumber(card.card_number, c.localId) && sameName(baseName(card.name), c.name));
  if (matches.length !== 1) return null;

  const full = await requestJson<FullCard>(`${API}/cards/${encodeURIComponent(matches[0].id)}`);
  if (!full) return null;
  const finish = finishOf(card);
  const variants = ordinaryVariants(full, finish);
  const prices = marketPrices(full.pricing);
  // Per-variant prices are tied to a marketplace id, so they win over the card-wide ones.
  for (const v of variants) for (const [k, p] of marketPrices(v.pricing)) prices.set(k, p);
  const printing = choosePrinting(finish, [...prices.keys()]);
  if (!printing) return null;
  const type = typeOfPrinting(printing);
  const productId = (variants.find((v) => v.type === type && v.thirdParty?.tcgplayer)
    ?? variants.find((v) => marketPrices(v.pricing).has(printing)))?.thirdParty?.tcgplayer;
  return {
    dollars: prices.get(printing)!,
    printing,
    url: productId ? `https://www.tcgplayer.com/product/${productId}` : "",
  };
}
