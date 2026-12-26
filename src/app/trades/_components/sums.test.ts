import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addUp } from "@/lib/pricing/types";
import { GivesMore, givesMore, sumSays } from "./TradeSide";

const tcg = { cents: 8800, source: "tcgplayer" as const }, own = { cents: 23000, source: "import" as const };
describe("what stands under a sum", () => {
  it("is nothing when all of it is from outside", () => { expect(sumSays(addUp([tcg, null, tcg]))).toBe(""); expect(sumSays(addUp([]))).toBe(""); });
  it("says which part is from where", () => { expect(addUp([own, tcg]).cents).toBe(31800); expect(sumSays(addUp([own, tcg, undefined]))).toBe("$88 from TCGplayer, $230 from the owner’s own file. Nobody has checked the number from the file."); });
  it("never lets what sellers ask pass for what cards sold for", () => {
    const ebay = { cents: 9200, source: "ebay" as const };
    expect(sumSays(addUp([ebay, ebay]))).toBe("Asked on eBay, not sold.");
    expect(sumSays(addUp([tcg, ebay]))).toBe("$88 from TCGplayer, $92 asked on eBay. Asked is not sold.");
    expect(sumSays(addUp([tcg, ebay, own]), true)).toBe("$88 from TCGplayer, $92 asked on eBay, $230 from your own file. Asked is not sold. Nobody has checked the number from the file.");
    expect(givesMore([ebay], [tcg])).toBe("Both sides are about equal. Part of this is what sellers ask on eBay, not what somebody paid.");
  });
  it("never names a source outside when there is none", () => { expect(sumSays(addUp([own, own]))).toBe("This number is from the owner’s own file. Nobody has checked it."); });
});

const v = (dollars: number, over = {}) => ({ cents: dollars * 100, source: "tcgplayer" as const, ...over });
describe("who gives more", () => {
  it("is one number, and the other side reads it from their side", () => {
    expect(givesMore([v(100), v(85)], [v(92)])).toBe("By these values you give $93 more.");
    expect(givesMore([v(92)], [v(100), v(85)])).toBe("By these values you get $93 more.");
    expect(givesMore([v(100)], [v(98)])).toBe("Both sides are about equal.");
  });
  it("is no number once a card has no value, or one for another condition", () => {
    const no = (a: Parameters<typeof givesMore>[0], b: typeof a) => { const s = givesMore(a, b); expect(s).not.toMatch(/\$\d/); return s; };
    expect(no([v(185), null], [v(92)])).toBe("1 card has no value, so this cannot say who gives more.");
    expect(no([null, undefined], [v(92)])).toBe("2 cards have no value, so this cannot say who gives more.");
    expect(no([v(185)], [v(92, { not_for: "HP" })])).toBe("The value of 1 card is for another condition, so this cannot say who gives more.");
    expect(no([null], [v(92, { not_for: "HP" })])).toBe("2 cards have no value, or one for another condition, so this cannot say who gives more.");
  });
  it("says when a figure is only from an owner’s file, always that it is a reference, and never the three words", () => {
    expect(givesMore([own], [v(92)])).toBe("By these values you give $138 more. Part of this is from an owner’s own file. Nobody has checked it.");
    for (const give of [[own], [v(92)], [v(5)], [null]]) {
      const html = renderToStaticMarkup(GivesMore({ give, get: [v(92)] }));
      expect(html).toContain("Values are only a reference. One side may pay some money to make it even. You agree on that at the table.");
      expect(html).not.toMatch(/fair|owes|price|<input/i);
    }
  });
});
