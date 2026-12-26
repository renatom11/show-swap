import { expect, it } from "vitest";
import { at, caseSays, tickSays } from "./caseSays";

const row = (id: number, name: string, more = {}) => ({ show_card_id: id, card_id: id + 100, name, quantity: 1, status: "available" as const, ...more });
const items = [row(1, "Dark Blastoise"), row(2, "Abra"), row(3, "Snorlax", { quantity: 3 }), row(4, "Snorlax", { status: "sold" as const, copy_of: 103 })];
const ok = { ok: true, message: "Saved", bulk: false, undo: false }, bulk = { ...ok, bulk: true };

it("one card: what became of it, and the button pressed or Undo", () => {
  expect(caseSays(items, { ids: [1], status: "sold" }, { ...ok, undo: true })).toEqual({ text: "Dark Blastoise marked sold. You can undo that.", at: at.undo });
  expect(caseSays(items, { ids: [1], status: "traded" }, ok).text).toBe("Dark Blastoise marked traded.");
  expect(caseSays(items, { ids: [1], status: "available" }, ok)).toEqual({ text: "Dark Blastoise is available again.", at: at.sold(101) });
  expect(caseSays(items, { ids: [1], location: "behind_case" }, ok)).toEqual({ text: "Dark Blastoise is behind the case now.", at: at.where(101) });
});
it("of several copies one goes, and it says how many are left; taken back, the focus is on the card it came from", () => {
  expect(caseSays(items, { ids: [3], status: "sold" }, { ...ok, undo: true }).text).toBe("One Snorlax marked sold. 2 left. You can undo that.");
  expect(caseSays(items, { ids: [3], status: "sold", took: { n: 2 } }, ok).text).toBe("2 Snorlax marked sold. 1 left.");
  expect(caseSays(items, { ids: [4], status: "available" }, ok).at).toBe(at.sold(103));
});
it("the ticked cards: how many, and the first of them", () => {
  expect(caseSays(items, { ids: [1, 2], location: "on_floor" }, bulk)).toEqual({ text: "2 cards are in the case now.", at: at.tick(101) });
  expect(caseSays(items, { ids: [2], location: "off_site" }, bulk).text).toBe("1 card is at home now.");
  expect(caseSays(items, { ids: [1, 2], status: "sold" }, bulk).text).toBe("2 cards marked sold.");
});
it("what did not work is said, and the focus stays", () => {
  expect(caseSays(items, { ids: [1], status: "sold" }, { ...ok, ok: false, message: "No signal." })).toEqual({ text: "No signal.", at: at.sold(101) });
});
it("a tick says how many, and only the first one where to go", () => {
  expect([tickSays(1, 0), tickSays(2, 1), tickSays(0, 1)]).toEqual(["1 ticked. The next button leads to what you can do with them.", "2 ticked.", "Nothing is ticked."]);
});
