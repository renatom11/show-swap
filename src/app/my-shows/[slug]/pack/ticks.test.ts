import { describe, expect, it } from "vitest";
import { applyDo, copiesOf, enqueue, type PackRow, type QueuedTick } from "./ticks";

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
  it("counts copies one by one, also without signal", () => {
    const tick = (what: "sold" | "unsold", clock: number, n?: number) => ({ cardId: 4, do: what, clock, n }), all = (q: ReturnType<typeof tick>[]) => q.reduce<ReturnType<typeof tick>[]>(enqueue, []);
    expect(all([tick("sold", 1, 3), tick("sold", 2, 2), tick("unsold", 3, 1)])).toHaveLength(3);
    expect(all([tick("sold", 1), tick("unsold", 2)])).toHaveLength(1);
    const row = { card_id: 4, status: "available", copies: 3 } as PackRow, two = applyDo(applyDo(row, "sold"), "traded");
    expect(two).toMatchObject({ status: "available", copies: 1, went: { n: 2 } });
    // Whoever it was aside for, or on hold for, has it: their line goes with it.
    const kept = { ...row, promised: ["Ann"], aside: 1, put: 1, reasons: ["Held for Ann", "For: red cap. You, 2:05"] } as PackRow;
    expect(applyDo(kept, "sold", "aside")).toMatchObject({ copies: 2, aside: 0, put: undefined });
    expect(applyDo(kept, "sold", true)).toMatchObject({ copies: 2, put: 1, reasons: ["For: red cap. You, 2:05"] });
    expect(applyDo(two, "sold")).toMatchObject({ status: "sold" });
    expect(applyDo(applyDo(two, "sold"), "unsold")).toMatchObject({ status: "available", copies: 1, went: { n: 2 } });
    expect(applyDo(two, "unsold")).toMatchObject({ copies: 2, went: { n: 1 } });
    expect([copiesOf(row), copiesOf({ went: { n: 1, last: 9 } }), copiesOf({})]).toEqual([3, 1, undefined]);
  });
});
