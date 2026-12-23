// Hand-built answers in the shapes of the eBay token endpoint and the Browse API search.
// CONFIRMED from developer.ebay.com: itemSummaries, itemId, title, price.value (text) and price.currency, buyingOptions,
// itemWebUrl, access_token, expires_in. ASSUMED: the listing titles and prices, written to look like real ones.
export const EBAY_TOKEN = { access_token: "test-token", expires_in: 7200, token_type: "Application Access Token" };

let n = 0;
export const listing = (title: string, dollars: number, over: Record<string, unknown> = {}) => {
  n += 1;
  return {
    itemId: `v1|${100000 + n}|0`, title, price: { value: dollars.toFixed(2), currency: "USD" }, buyingOptions: ["FIXED_PRICE"],
    itemWebUrl: `https://www.ebay.com/itm/${100000 + n}`, ...over,
  };
};
export const ebayResult = (itemSummaries: unknown[]) => ({ total: itemSummaries.length, limit: 100, offset: 0, itemSummaries });

/** 2021 Prizm Cade Cunningham #282 Silver PSA 10: five that match, the rest must be thrown out. */
export const CADE_MATCHES = [
  listing("2021 Panini Prizm Cade Cunningham #282 Silver Prizm Rookie RC PSA 10 GEM MINT", 300),
  listing("2021-22 Prizm Basketball CADE CUNNINGHAM Silver #282 RC PSA 10 Pistons", 320),
  listing("Cade Cunningham 2021 Prizm Silver PSA GEM MT 10 #282", 340),
  listing("2021 Prizm Silver Cade Cunningham 282 PSA 10", 360),
  listing("2021 PANINI PRIZM CADE CUNNINGHAM SILVER PRIZM RC #282 PSA 10", 5000),
];
export const CADE_JUNK = [
  listing("2021 Prizm Cade Cunningham #282 Silver PSA 9 MINT", 90),
  listing("2021 Prizm Cade Cunningham #282 Silver BGS 10", 900),
  listing("2021 Prizm Cade Cunningham #282 Silver Rookie Card", 40),
  listing("2021 Prizm Cade Cunningham #282 Silver PSA 10? Gem mint candidate", 60),
  listing("2021 Prizm Cade Cunningham #282 Base RC PSA 10", 45),
  listing("2021 Prizm Cade Cunningham #282 Silver Green Wave PSA 10", 700),
  listing("Lot of 3 2021 Prizm Silver Cade Cunningham #282 PSA 10", 1200),
  listing("2021 Prizm Silver Cade Cunningham #282 PSA 10 REPRINT", 5),
  listing("2021 Prizm Silver Cade Cunningham #282 PSA 10 Digital card", 2),
  listing("2021 Prizm Silver Cade Cunningham #282 Auto PSA 10", 1500),
  listing("2021 Prizm Silver Cade Cunningham #282 /25 PSA 10", 2500),
  listing("2022 Prizm Silver Cade Cunningham #282 PSA 10", 30),
  listing("2021 Prizm Silver Cade Cunningham #110 PSA 10", 30),
  listing("2021 Prizm Silver Cade Cunningham #282 PSA 10", 11, { price: { value: "11.00", currency: "GBP" } }),
  listing("2021 Prizm Silver Cade Cunningham #282 PSA 10", 1, { buyingOptions: ["AUCTION"] }),
];
