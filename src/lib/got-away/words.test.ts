import { expect, it } from "vitest";
import { awayText, closeText, type Where } from "./words";

const lansing: Where = { name: "Lansing Show", city: "Lansing", starts_on: "2036-07-20", ends_on: "2036-07-20", live: false };
it("says what is written down and no more", () => {
  const all = [
    awayText("off", { is: "listed", show: lansing, home: false, held: false }, "Ann", null),
    awayText("saved", { is: "listed", show: lansing, home: true, held: false }, "Ann", null),
    awayText("message", { is: "coming", show: lansing }, "Ann", null),
    awayText("walk", { is: "quiet", on: null, far: false }, "Ann", null),
    awayText("walk", { is: "quiet", on: null, far: true }, "Ann", { ...lansing, vendor: "Bo" }),
    awayText("walk", { is: "quiet", on: { ...lansing, live: true }, far: false }, "Ann", null),
    awayText("trade", { is: "gone", how: "sold" }, "Ann", null),
    awayText("trade", { is: "gone", how: "traded" }, "Ann", { ...lansing, live: true, vendor: "Bo" }),
    awayText("off", { is: "quiet", on: { ...lansing, live: true }, far: false }, "Ann", { ...lansing, live: true, vendor: "Ann" }),
  ];
  expect(all).toEqual([
    "Your hold was called off. Ann lists it for Lansing Show, Jul 20, 2036 in Lansing.",
    "You put it on your walk. Ann lists it for Lansing Show, Jul 20, 2036 in Lansing, but as staying home.",
    "You asked about it in a message. It is not marked sold. Ann is signed up for Lansing Show, Jul 20, 2036 in Lansing, and it is not in their case there yet.",
    "It was on your walk. It is not marked sold. We know of no coming show for Ann.",
    "It was on your walk. It is not marked sold. Ann is only signed up for shows you marked as too far. The same card is listed at Lansing Show, Jul 20, 2036 in Lansing.",
    "It was on your walk. It is not marked sold. Ann is at Lansing Show, on now in Lansing, and it is not in their case there.",
    "You offered a trade for it. It is gone: Ann marked it sold. We see no other one listed at a coming show.",
    "You offered a trade for it. It is gone: Ann marked it traded. The same card is listed at Lansing Show, on now in Lansing.",
    "Your hold was called off. It is not marked sold. Ann lists the same card for Lansing Show, on now in Lansing.",
  ]);
  expect(all.join(" ")).not.toMatch(/still ha(s|ve)|collection/i);
});
it("gives a vendor numbers", () => {
  expect(closeText([{ name: "Ledian", people: 4 }])).toBe("4 people had the Ledian on hold, asked about it or put it on their walk, and it is not marked sold. Bring it next time if you still can.");
  expect(closeText([{ name: "A", people: 5 }, { name: "B", people: 4 }, { name: "C", people: 3 }])).toContain("none is marked sold: A (5 people), B (4) and C (3). Bring them");
});
