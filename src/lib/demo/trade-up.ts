// "Trade up": Casey dreams of a Charizard ex from Paldean Fates in a PSA 10. The way there was in the demo already: three Johto cards for an
// Umbreon, and the Umbreon for the Charizard. One row, with the index 2, so the cards and the tables stay as the other pieces left them.
import { getTradeUp, startTradeUp } from "@/lib/data";
import type { Demo } from "./kit";

export function tradeUp(d: Demo): void {
  d.step(() => {
    const fan = d.user("fan"), show = d.live;
    if (getTradeUp(fan, show.id)) return;
    startTradeUp(fan, show.id, {
      dream: d.at(show, "modern", "Charizard ex", "Special Illustration Rare", "Paldean Fates").id,
      have: [d.own("fan", "Feraligatr", "Neo Genesis"), d.own("fan", "Jolteon", "Jungle"), d.own("fan", "Ampharos", "Neo Genesis"), d.own("fan", "Typhlosion", "Neo Genesis")],
    });
  });
}
