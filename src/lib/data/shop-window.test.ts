import { beforeEach, describe, expect, it } from "vitest";
import { seedDemo } from "@/lib/demo/seed";
import { getShowBySlug, shopWindow } from "./index";
import { freshDb } from "./testkit";

describe("the cards a show page opens with", () => {
  let id: number;
  beforeEach(() => {
    freshDb();
    seedDemo(() => "showswap");
    id = getShowBySlug("motor-city-card-show")!.id;
  });

  it("are six different cards from six tables, for sale, with a value, half of them Pokemon", () => {
    const { entries, values } = shopWindow(id, "2026-12-23", 6);
    expect(entries).toHaveLength(6);
    expect(new Set(entries.map((e) => e.name)).size).toBe(6);
    expect(new Set(entries.map((e) => e.show_vendor_id)).size).toBe(6);
    expect(entries.filter((e) => e.category === "Pokemon")).toHaveLength(3);
    for (const e of entries) {
      expect(e).toMatchObject({ status: "available", location: "on_floor" });
      expect(e.intent).not.toBe("pc");
      expect(values[e.id]!.cents).toBeGreaterThan(1000);
    }
  });
  it("stay the same for a day and change with the next", () => {
    const ids = (day: string) => shopWindow(id, day, 6).entries.map((e) => e.show_card_id);
    expect(ids("2026-12-23")).toEqual(ids("2026-12-23"));
    expect(ids("2026-12-24")).not.toEqual(ids("2026-12-23"));
  });
  it("are none at a show without cards", () => {
    expect(shopWindow(999, "2026-12-23", 6)).toEqual({ entries: [], values: {} });
  });
});
