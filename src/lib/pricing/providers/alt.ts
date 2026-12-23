// Alt has no public or partner API for sales data, so this provider can only point a person at Alt's own search,
// which also covers recorded sales on eBay, Goldin, Fanatics Collect and others.
import { baseName, isGraded, tokens } from "../cardtext";
import type { PriceProvider } from "../types";

export const alt: PriceProvider = {
  source: "alt",
  enabled: () => false,
  relevant: (card) => isGraded(card),
  quote: async () => null,
  link(card) {
    const setWords = tokens(card.set_name);
    const year = card.year && !setWords.includes(String(card.year)) ? String(card.year) : "";
    const query = [year, card.set_name, baseName(card.name), card.card_number.split("/")[0], card.grader, card.grade]
      .map((s) => s.trim()).filter(Boolean).join(" ");
    return { source: "alt", label: "Alt search", url: `https://alt.xyz/browse?${new URLSearchParams({ query })}` };
  },
};
