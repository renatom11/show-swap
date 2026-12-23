// Hand-built answers in the shapes of api.tcgdex.net.
// CONFIRMED from the documentation (tcgdex.dev/reference/card, /rest/sets, /rest/filtering-sorting-pagination):
// field names, printing keys, null providers, the Furret card, which is their published example.
// ASSUMED: everything about the other cards (ids, prices, how variants_detailed is filled in for them).
const usd = (prices: Record<string, number | null>) => ({
  updated: "2026-12-17T10:14:09.261Z", unit: "USD",
  ...Object.fromEntries(Object.entries(prices).map(([k, marketPrice]) =>
    [k, { lowPrice: 0.01, midPrice: 999, highPrice: 9999, marketPrice, directLowPrice: null }])),
});

export const TCGDEX_SETS = [
  { id: "base1", name: "Base Set", cardCount: { total: 102, official: 102 } },
  { id: "base2", name: "Jungle", cardCount: { total: 64, official: 64 } },
  { id: "swsh3", name: "Darkness Ablaze", cardCount: { total: 201, official: 189 } },
];

export const TCGDEX_CARDS = [
  {
    id: "swsh3-136", localId: "136", name: "Furret", rarity: "Uncommon", set: { id: "swsh3", name: "Darkness Ablaze" },
    variants: { firstEdition: false, holo: false, normal: true, reverse: true, wPromo: false },
    variants_detailed: [{
      type: "normal", size: "standard", thirdParty: { cardmarket: 483559, tcgplayer: 219333 }, variantId: "endfynwn4n10gzq",
      pricing: { cardmarket: null, tcgplayer: usd({ normal: 0.25, "reverse-holofoil": 0.4 }) },
    }],
    pricing: { cardmarket: null, tcgplayer: usd({ normal: 0.09, "reverse-holofoil": 0.23 }) },
  },
  {
    id: "base2-11", localId: "11", name: "Snorlax", set: { id: "base2", name: "Jungle" },
    pricing: { cardmarket: null, tcgplayer: usd({ "1st-edition-holofoil": 310.5, "unlimited-holofoil": 62.1 }) },
  },
  {
    id: "base2-27", localId: "27", name: "Snorlax", set: { id: "base2", name: "Jungle" },
    pricing: { cardmarket: null, tcgplayer: usd({ "1st-edition": 20, unlimited: 8 }) },
  },
  { id: "base1-4", localId: "4", name: "Charizard", set: { id: "base1", name: "Base Set" }, pricing: { cardmarket: null, tcgplayer: null } },
];

export function tcgdexAnswer(url: URL): unknown {
  const path = url.pathname.replace("/v2/en/", "");
  if (path === "sets") return TCGDEX_SETS;
  if (path === "cards") {
    const name = (url.searchParams.get("name") ?? "").toLowerCase();
    return TCGDEX_CARDS.filter((c) => c.name.toLowerCase().includes(name)).map(({ id, localId, name }) => ({ id, localId, name }));
  }
  return TCGDEX_CARDS.find((c) => path === `cards/${c.id}`) ?? null;
}
