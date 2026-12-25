// "More than one": how many copies a vendor has is said on public pages only where they switched it on (./copies-shown.ts).
import { beforeEach, describe, expect, it } from "vitest";
import { countLine } from "@/lib/best/round";
import type { Show, User } from "@/lib/types";
import * as D from "./index";
import { freshDb, makeUser } from "./testkit";

let sam: User, ann: User, fan: User, show: Show, reg: number, line: number, one: number;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const says = (id = line) => { const s = D.copiesShown([D.getCaseEntry(id)!]).get(id); return s && (s.n ?? "More than one"); };
const hold = () => D.confirmReservation(sam.id, D.requestReservation(makeUser(`P ${Math.random()}`).id, line).id);
const card = { name: "Pikachu", category: "Pokémon", set_name: "Base Set", card_number: "58/102", condition: "Near Mint" };

beforeEach(() => {
  freshDb();
  sam = makeUser("Sam"); ann = makeUser("Ann"); fan = makeUser("Fan");
  show = D.createShow(makeUser("Org").id, { name: "Hall", starts_on: day(0), ends_on: day(1), timezone: "UTC" });
  const put = (u: User, quantity: number) => {
    const id = D.createCard(u.id, { ...card, quantity }).id, r = D.registerForShow(u.id, show.id, u.name === "Sam" ? "A1" : "B1").id;
    D.addCardsToCase(u.id, show.id, [id]);
    return [r, D.getCase(r)[0].show_card_id];
  };
  [reg, line] = put(sam, 8); [, one] = put(ann, 1);
});

describe("how many copies there are", () => {
  it("is not said, only that there is more than one, until the vendor says so", () => {
    expect([says(), says(one)]).toEqual(["More than one", undefined]);
    expect(() => D.setShowCopies(ann.id, reg, true)).toThrow(/another vendor/);
    D.setShowCopies(sam.id, reg, true);
    expect(says()).toBe(8);
    // One on hold and one sold: that there are six to be had, and nothing about the hold.
    D.setAside(sam.id, line, 1);
    expect(says()).toBe(7);
    D.setStatus(sam.id, line, "sold");
    expect(says()).toBe(6);
    hold();
    expect(says()).toBe(5);
    D.setShowCopies(sam.id, reg, false);
    expect(says()).toBe("More than one");
    D.setAside(sam.id, line, 5);
    expect(says()).toBeUndefined();
  });
  it("is in no count of the copies here, nor in the round past them", () => {
    const count = () => D.copyCount(D.getCaseEntry(line)!, fan.id)!;
    const round = () => D.bestRound(fan.id, show, D.getCaseEntry(line)!, { title: "", line: "" })!;
    expect(countLine(count().copies)).toBe("3 or more copies at this show, at 2 tables");
    expect(JSON.stringify([count(), round()])).not.toMatch(/"quantity":8|"held"/);
    expect(round().copies.map((c) => [c.quantity, c.more])).toEqual([[2, true], [1, undefined]]);
    D.setShowCopies(sam.id, reg, true);
    expect(countLine(count().copies)).toBe("9 copies at this show, at 2 tables");
  });
});
