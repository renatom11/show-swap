import { describe, expect, it } from "vitest";
import type { ScanCard } from "@/lib/data";
import { applyDo, rowsNow } from "../pack/ticks";
import { modesFor, onScan, progressOf, undoOf } from "./moment";

const card = (over: Partial<ScanCard> = {}): ScanCard => ({ card_id: 1, name: "Card", show_card_id: 5, location: "on_floor", status: "available", state: "todo", intent: "for_sale", promised: [], askers: 0, back: false, elsewhere: false, here: "", ...over }) as ScanCard;
const plan = { dest: "plan", addNew: false } as const;

describe("what a scan does", () => {
  it("packing: into the box where the case says, or where all of these go", () => {
    expect(onScan(card(), "pack", plan)).toMatchObject({ do: "floor", tone: "good" });
    expect(onScan(card({ location: "behind_case" }), "pack", plan).do).toBe("behind");
    expect(onScan(card(), "pack", { dest: "behind", addNew: false })).toMatchObject({ do: "behind", text: "In the box, behind the case" });
  });
  it("packing: twice is once, and gone is gone", () => {
    expect(onScan(card({ state: "packed" }), "pack", plan)).toMatchObject({ do: null, tone: "again" });
    expect(onScan(card({ status: "sold" }), "pack", plan)).toMatchObject({ do: null, tone: "stop" });
  });
  it("a card nobody has seen in this case yet is not made public without a yes", () => {
    const loose = card({ show_card_id: null });
    expect(onScan(loose, "pack", plan).do).toBeNull();
    expect(onScan(loose, "pack", { dest: "plan", addNew: true }).do).toBe("floor");
    expect(onScan(card({ show_card_id: null, intent: "pc" }), "pack", { dest: "plan", addNew: true }).do).toBeNull();
    expect(onScan(card({ show_card_id: null, elsewhere: true }), "pack", { dest: "plan", addNew: true }).do).toBeNull();
  });
  it("at the table nothing happens by itself, and who waits for it is said", () => {
    expect(onScan(card(), "table", plan)).toMatchObject({ do: null, tone: "good" });
    expect(onScan(card({ promised: ["Casey"] }), "table", plan).text).toBe("Held for Casey");
  });
  it("packing up: back into the box, once", () => {
    expect(onScan(card(), "up", plan).do).toBe("back");
    expect(onScan(card({ back: true }), "up", plan)).toMatchObject({ do: null, tone: "again" });
    expect(onScan(card({ show_card_id: null }), "up", plan).do).toBeNull();
  });
  it("offers what fits the day", () => {
    expect(modesFor("upcoming").map((m) => m.mode)).toEqual(["pack", "table"]);
    expect(modesFor("live")[0].mode).toBe("table");
    expect(modesFor("past").map((m) => m.mode)).toEqual(["up"]);
  });
});

it("undo leads back to how the card stood", () => {
  for (const before of [card(), card({ state: "home" }), card({ state: "packed", location: "behind_case" })]) for (const what of ["floor", "back", "sold"] as const) {
    const after = applyDo(applyDo(before, what), undoOf(what, before)!);
    expect([after.state, after.back, after.status], `${before.state} ${what}`).toEqual([before.state, before.back, before.status]);
    if (before.state === "packed") expect(after.location).toBe(before.location);
  }
  expect(undoOf("undo", card())).toBeNull();
});

it("counts only slabs that belong in the box, promised ones first in what is left", () => {
  const cards = [card({ card_id: 1, name: "B" }), card({ card_id: 2, name: "A" }), card({ card_id: 3, name: "Z", promised: ["Casey"] }), card({ card_id: 4, state: "packed" }), card({ card_id: 5, show_card_id: null }), card({ card_id: 6, status: "sold" }), card({ card_id: 7, state: "home" })];
  const p = progressOf(cards, "pack");
  expect([p.done, p.total, p.left.map((c) => c.name)]).toEqual([1, 4, ["Z", "A", "B"]]);
});

it("lays ticks over the rows: those waiting, and those saved after the rows were read", () => {
  const rows = [card({ card_id: 1 }), card({ card_id: 2 }), card({ card_id: 3 })];
  const saved = (cardId: number, saved_at: string) => ({ cardId, do: "floor", clock: 1, saved_at }) as never;
  const now = rowsNow(rows, { queue: [{ cardId: 1, do: "behind", clock: 2 }], saved: [saved(2, "2026-01-02"), saved(3, "2026-01-01")] }, "2026-01-01T12");
  expect(now.map((r) => r.state)).toEqual(["packed", "packed", "todo"]);
});
