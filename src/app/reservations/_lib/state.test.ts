import { describe, expect, it } from "vitest";
import type { ReservationView } from "@/lib/data";
import { reservationState, tabFor } from "./state";

describe("which holds the page opens on", () => {
  it("is the one asked for", () => {
    expect(tabFor("mine", { mine: 0, requests: 3 })).toBe("mine");
    expect(tabFor("requests", { mine: 3, requests: 0 })).toBe("requests");
  });
  it("is otherwise the one with something to do on it", () => {
    expect(tabFor(undefined, { mine: 0, requests: 2 })).toBe("requests");
    expect(tabFor(undefined, { mine: 1, requests: 2 })).toBe("mine");
    expect(tabFor("nonsense", { mine: 0, requests: 0 })).toBe("mine");
  });
});

it("says that a card is not kept before the vendor said yes, and what to do without an answer", () => {
  const r = { status: "pending", show_card_status: "available", vendor_name: "Corner Lot Wax", requester_name: "Rosa", booth: "A05", location: "on_floor" } as ReservationView;
  expect(reservationState(r, "requester").detail).toBe("Not kept for you yet. No answer? Send a message, or ask at booth A05.");
  expect(reservationState({ ...r, booth: "" }, "requester").detail).toContain("ask at the table");
  expect(reservationState({ ...r, location: "off_site" }, "requester").detail).toBe("Not kept for you yet. No answer? Send a message.");
  const yes = reservationState({ ...r, status: "confirmed" }, "requester");
  expect(`${yes.label} ${yes.detail}`).toBe("On hold for you Go to booth A05. Corner Lot Wax is holding it for you.");
});
