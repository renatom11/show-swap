// Hand-built answers in the shapes of tcgcsv.com.
// CONFIRMED from tcgcsv.com/docs and the group list on tcgcsv.com: the envelope, field names, category ids, group names
// and ids, the Lugia VSTAR product. CONFIRMED on tcgplayer.com: One Piece and Snorlax product names and numbers.
// ASSUMED: prices, abbreviations other than SWSH12, the printing names of the Shadowless group and of One Piece.
const product = (productId: number, name: string, number: string, slug: string) => ({
  productId, name, cleanName: name, url: `https://www.tcgplayer.com/product/${productId}/${slug}`,
  extendedData: number ? [{ name: "Number", displayName: "Card Number", value: number }] : [],
});
const price = (productId: number, subTypeName: string, marketPrice: number | null) => ({
  productId, lowPrice: 0.1, midPrice: 999, highPrice: 9999, marketPrice, directLowPrice: null, subTypeName,
});

const GROUPS: Record<string, { groupId: number; name: string; abbreviation: string }[]> = {
  "3": [
    { groupId: 604, name: "Base Set", abbreviation: "BS" },
    { groupId: 1663, name: "Base Set (Shadowless)", abbreviation: "BSS" },
    { groupId: 605, name: "Base Set 2", abbreviation: "BS2" },
    { groupId: 2848, name: "SWSH07: Evolving Skies", abbreviation: "SWSH07" },
    { groupId: 3170, name: "SWSH12: Silver Tempest", abbreviation: "SWSH12" },
  ],
  "68": [{ groupId: 3188, name: "OP01: Romance Dawn", abbreviation: "OP01" }],
  "1": [{ groupId: 115, name: "Unlimited Edition", abbreviation: "2ED" }],
};
const FILES: Record<string, { products: unknown[]; prices: unknown[] }> = {
  "3/604": {
    products: [product(42382, "Charizard", "004/102", "pokemon-base-set-charizard"), product(1, "Base Set Booster Pack", "", "pack")],
    prices: [price(42382, "Holofoil", 420.69), price(1, "Normal", 900)],
  },
  "3/1663": {
    products: [product(106999, "Charizard", "004/102", "pokemon-base-set-shadowless-charizard")],
    prices: [price(106999, "1st Edition Holofoil", 9000), price(106999, "Unlimited Holofoil", 1500)],
  },
  "3/2848": {
    products: [
      product(246723, "Umbreon VMAX (Alternate Art Secret)", "215/203", "umbreon-alt"),
      product(246719, "Umbreon VMAX", "095/203", "umbreon"),
    ],
    prices: [price(246723, "Holofoil", 1411.25), price(246719, "Holofoil", 12)],
  },
  "3/3170": {
    products: [product(451396, "Lugia VSTAR", "139/195", "pokemon-swsh12-silver-tempest-lugia-vstar")],
    prices: [price(451396, "Holofoil", null)],
  },
  "68/3188": {
    products: [
      product(453508, "Monkey.D.Luffy (024)", "OP01-024", "luffy-024"),
      product(454514, "Monkey.D.Luffy (003)", "OP01-003", "luffy-003"),
      product(454515, "Monkey.D.Luffy (003) (Parallel)", "OP01-003", "luffy-003-parallel"),
      product(1001, "Nami (016)", "OP01-016", "nami"),
      product(1002, "Nami (016) (Alternate Art)", "OP01-016", "nami-alt"),
      product(1003, "Nami (016) (Winner)", "OP01-016", "nami-winner"),
    ],
    prices: [
      price(453508, "Normal", 1.43), price(454514, "Normal", 5), price(454515, "Foil", 250),
      price(1001, "Normal", 3), price(1002, "Foil", 90), price(1003, "Foil", 700),
    ],
  },
  "1/115": {
    products: [{ ...product(7001, "Lightning Bolt", "", "bolt"), extendedData: [{ name: "Rarity", displayName: "Rarity", value: "C" }] }],
    prices: [price(7001, "Normal", 350)],
  },
};

export function tcgcsvAnswer(url: URL): unknown {
  const [category, group, file] = url.pathname.replace("/tcgplayer/", "").split("/");
  const results = group === "groups" ? GROUPS[category] : FILES[`${category}/${group}`]?.[file as "products" | "prices"];
  return results ? { totalItems: results.length, success: true, errors: [], results } : null;
}
