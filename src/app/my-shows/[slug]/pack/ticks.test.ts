import { describe, expect, it } from "vitest";
import { applyDo, enqueue, type PackRow, type QueuedTick } from "./ticks";

const t = (cardId: number, what: QueuedTick["do"], clock: number): QueuedTick => ({ cardId, do: what, clock });

describe("ticks waiting on the phone", () => {
  it("keeps the last answer per card and question, in the order they were given", () => {
    const q = [t(1, "floor", 1), t(2, "floor", 2), t(1, "home", 3), t(1, "back", 4), t(1, "unback", 5)].reduce<QueuedTick[]>(enqueue, []);
    expect(q).toEqual([t(2, "floor", 2), t(1, "home", 3), t(1, "unback", 5)]);
  });
  it("shows a tap before the server has heard of it", () => {
    const row = { state: "todo", location: "off_site", back: false, status: "available" } as PackRow;
    expect(applyDo(row, "behind")).toMatchObject({ state: "packed", location: "behind_case" });
    expect(applyDo(applyDo(row, "floor"), "undo").state).toBe("todo");
    expect(applyDo(row, "sold").status).toBe("sold");
  });
});
