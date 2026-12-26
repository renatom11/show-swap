import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ book: { bought: [] as object[] } }));
vi.mock("./kept", async (original) => ({ ...(await original<object>()), useTold: () => phone.book }));
vi.mock("./AddBought", () => ({ AddBought: () => "Add to my cards" }));
const { BoughtOnTop, UnlessBought } = await import("./OnCard");

const card = { c: 7, n: "Umbreon", v: "Dwayne", at: "D21" } as never;
const draw = (taps: string[]) => renderToStaticMarkup(h("div", null,
  h(BoughtOnTop, { who: 1, slug: "s", card, taps, children: "Ask the vendor for their price" }),
  h(UnlessBought, { who: 1, slug: "s", card, taps, children: "Ask them to hold it", then: "Not the price." })));
beforeEach(() => { phone.book = { bought: [] }; });

it("asks for the price and a hold until it is bought", () => {
  expect(draw([])).toBe("<div>Ask the vendor for their price" + "Ask them to hold it</div>");
});
it("says Bought with Undo instead, by the account or by this phone alone, and never how much", () => {
  const phoneOnly = () => { phone.book = { bought: [{ ...(card as object), b: "abcdefgh1234", cents: 25000, at: 5, whom: "" }] }; return draw([]); };
  for (const page of [draw(["abcdefgh1234"]), phoneOnly()]) {
    expect(page).toContain("Bought</span>");
    expect(page).toContain(">Undo<");
    expect(page).toContain("Not the price.");
    expect(page).not.toMatch(/Ask the vendor|hold it|250/);
  }
});
