import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ book: { bought: [] as object[], notes: [] as object[] } }));
vi.mock("./kept", async (original) => ({ ...(await original<object>()), useTold: () => phone.book }));
vi.mock("./AddBought", () => ({ AddBought: () => "Add to my cards" }));
const { BoughtOnTop, UnlessBought } = await import("./OnCard");
const { Told } = await import("./Told");

const card = { c: 7, n: "Umbreon", v: "Dwayne", at: "D21" } as never;
const draw = (taps: string[]) => renderToStaticMarkup(h("div", null,
  h(BoughtOnTop, { who: 1, slug: "s", card, taps, children: "Ask the vendor for their price" }),
  h(UnlessBought, { who: 1, slug: "s", card, taps, children: "Ask them to hold it", then: "Not the price." })));
beforeEach(() => { phone.book = { bought: [], notes: [] }; });

it("asks for the price and a hold until it is bought", () => {
  expect(draw([])).toBe("<div>Ask the vendor for their price" + "Ask them to hold it</div>");
});
it("says Bought with Undo instead, by the account or by this phone alone, and never how much", () => {
  const phoneOnly = () => { phone.book = { bought: [{ ...(card as object), b: "abcdefgh1234", cents: 25000, at: 5, whom: "" }], notes: [] }; return draw([]); };
  for (const page of [draw(["abcdefgh1234"]), phoneOnly()]) {
    expect(page).toContain("Bought</span>");
    expect(page).toContain(">Undo<");
    expect(page).toContain("Not the price.");
    expect(page).not.toMatch(/Ask the vendor|hold it|250/);
  }
});

it("shows what they were told while they decide, and no longer once it is bought", () => {
  const it = { id: 7, key: "umbreon#raw", name: "Umbreon", line: "", label: "NM", v: 1, vendor: "Dwayne", booth: "D21" }, show = { name: "Hall", timezone: "UTC", ends_on: "2026-12-27" };
  const page = (taps?: string[], had?: number[]) => renderToStaticMarkup(h(Told, { who: 1, slug: "s", show, card: it, taps, had, copies: [], value: null, can: true }));
  const note = { ...it, n: "abcdefgh0000", at: 4, said: "number", cents: 2000, mood: "might", more: false, words: "" }, deciding = /What they told you|\$20|Before you decide/;
  phone.book = { bought: [], notes: [note] };
  expect(page([])).toMatch(deciding);
  expect(page([])).toContain("Did they say something new, or did you buy it?");
  // The account, the copy of the show without signal, and this phone alone.
  const bought = [page(["abcdefgh1234"]), page(undefined, [7])];
  phone.book = { bought: [{ ...it, b: "abcdefgh1234", cents: 2000, at: 5, whom: "" }], notes: [note] };
  for (const p of [...bought, page([])]) {
    expect(p).not.toMatch(deciding);
    expect(p).toContain("I bought another one here");
  }
});
