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

const today = new Date().toISOString().slice(0, 10);
it("says that a card is not kept before the vendor said yes, and what to do without an answer", () => {
  const r = { status: "pending", show_card_status: "available", vendor_name: "Corner Lot Wax", requester_name: "Rosa", booth: "A05", location: "on_floor", starts_on: today, ends_on: today, timezone: "UTC", was: "", outcome: "", show_name: "Great Lakes" } as ReservationView;
  expect(reservationState(r, "requester").detail).toBe("Not kept for you yet. No answer? Send a message, or ask at booth A05.");
  expect(reservationState({ ...r, booth: "" }, "requester").detail).toContain("ask at the table");
  expect(reservationState({ ...r, location: "off_site" }, "requester").detail).toBe("Not kept for you yet. No answer? Send a message.");
  const yes = reservationState({ ...r, status: "confirmed" }, "requester");
  expect(`${yes.label} ${yes.detail}`).toBe("On hold for you Go to booth A05. Corner Lot Wax is holding it for you.");
});
it("names the day while the show is not open, and says that a card is gone", () => {
  const r = { status: "confirmed", show_card_status: "reserved", vendor_name: "Vault", requester_name: "Jay", booth: "A04", location: "on_floor", starts_on: "2099-01-18", ends_on: "2099-01-19", timezone: "UTC", was: "", outcome: "", show_name: "Great Lakes" } as ReservationView;
  expect(reservationState(r, "requester").detail).toBe("Vault is holding it for you: Great Lakes, Jan 18, booth A04.");
  expect(reservationState({ ...r, starts_on: "2020-01-18", ends_on: "2020-01-19" }, "requester").detail).not.toContain("Go to");
  const gone = { ...r, status: "declined", show_card_status: "sold" } as ReservationView;
  expect(reservationState({ ...gone, was: "confirmed" }, "requester")).toMatchObject({ label: "Gone", detail: "It has been sold, so your hold has ended." });
  expect(reservationState({ ...gone, was: "pending" }, "requester").detail).toBe("It has been sold, and nobody is holding it for you.".replace("and", "so"));
});
it("does not call a hold completed for whoever asked, only because the vendor marked it traded", () => {
  const r = { status: "completed", outcome: "traded", vendor_name: "Vault", requester_name: "Jay" } as ReservationView;
  expect(reservationState(r, "requester")).toMatchObject({ label: "Marked traded", detail: "Vault says you traded for this card." });
  expect(reservationState({ ...r, outcome: "sold" }, "requester").label).toBe("Completed");
});
