import { describe, expect, it } from "vitest";
import { lentStory, notYours, ownerWords, vendorWords, type LentLine } from "./words";

const line = (over: Partial<LentLine> = {}): LentLine => ({
  id: 1, title: "Charizard", other: "Vintage Vault", booth: "A12", state: "in", status: "available", away: false, given: false, put: "10:05", asked: "", owner: "", vendor: "", moved: "", no: "", cert: "", href: "/x", alone: false, reach: true, ...over,
});
describe("what the owner reads", () => {
  it.each([
    [{}, "In the case at A12"], [{ status: "reserved" }, "Someone has a hold. In the case at A12"], [{ state: "sold", status: "sold" }, "Sold, see the vendor"], [{ state: "traded" }, "Traded, see the vendor"],
    [{ state: "sold", given: true }, "Sold, and the buyer has it"], [{ state: "back" }, "Back with you"], [{ vendor: "4:10" }, "They say you have it again"], [{ owner: "4:10" }, "You have it again"], [{ booth: "TBA" }, "In the case"],
    [{ other: "", href: "" }, "It was in the case at A12"], [{ away: true }, "In the case at A12, marked as not at the show"],
  ] as [Partial<LentLine>, string][])("%o", (over, words) => expect(ownerWords(line(over))).toBe(words));
});
it("says to the vendor how it is with a card that is not theirs", () => {
  expect([{}, { status: "reserved" }, { owner: "4:10" }, { vendor: "4:10" }, { state: "back" }, { state: "sold" }].map((o) => vendorWords(line(o as Partial<LentLine>)))).toEqual(
    ["In your case", "In your case, on hold", "They say it is back", "You gave it back", "Back with its owner", "Sold"]);
  expect([notYours(1), notYours(2)]).toEqual(["1 card here is not yours", "2 cards here are not yours"]);
});
it("states what both said and when, and blames nobody", () => {
  const one = lentStory(line({ asked: "3:00", vendor: "4:10" }), true);
  expect(one).toEqual(["You both said yes at 10:05.", "You asked for it back at 3:00.", "Vintage Vault said at 4:10 that they gave it back.", "You have not said so yet."]);
  expect(lentStory(line({ other: "Casey", owner: "4:10" }), false).at(-1)).toBe("You have not said so yet.");
  for (const o of [line(), line({ owner: "1:00" }), line({ state: "sold", moved: "2:00" }), line({ other: "" })]) for (const mine of [true, false]) expect(lentStory(o, mine).join(" ")).not.toMatch(/lost|stole|fault|refus|claim|should|late|\$/i);
});
