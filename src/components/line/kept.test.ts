import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyNumber } from "@/lib/line/words";

const heard = vi.hoisted(() => [] as string[]);
vi.mock("../aloud", () => ({ aloudNews: (t: string) => { if (t) heard.push(t); } }));

const number = (id: number, state: MyNumber["state"]) => ({ id, state, number: id, why: state === "over" ? "Ended." : "" }) as MyNumber;
let box: Map<string, string>, line: object;
const here = () => JSON.parse(box.get("showswap:line") ?? "null") as { numbers: MyNumber[] } | null;
const ids = () => here()?.numbers.map((n) => n.id) ?? [];

describe("a number that has ended, on the phone", () => {
  beforeEach(() => {
    box = new Map();
    vi.resetModules();
    vi.stubGlobal("localStorage", { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(line), { headers: { "content-type": "application/json" } }));
    return () => vi.unstubAllGlobals();
  });

  it("OK puts it away for good while another number is waiting", async () => {
    const { ask, putAway } = await import("./kept");
    line = { v: "1", numbers: [number(1, "over"), number(2, "waiting")] };
    expect(await ask(7, "s")).toBe(true);
    putAway(here()!.numbers[0]);
    expect(ids()).toEqual([2]);
    line = { v: "1", same: true, numbers: [] };
    await ask(7, "s");
    expect(ids()).toEqual([2]);
    line = { v: "2", numbers: [number(1, "over"), number(2, "waiting")] };
    await ask(7, "s");
    expect(ids()).toEqual([2]);
  });

  it("and when it was the only one, it does not come back with the next number", async () => {
    const { ask, putAway } = await import("./kept");
    line = { v: "1", numbers: [number(1, "over")] };
    await ask(7, "s");
    putAway(here()!.numbers[0]);
    expect(here()).toBeNull();
    line = { v: "2", numbers: [number(1, "over"), number(3, "waiting")] };
    await ask(7, "s");
    expect(ids()).toEqual([3]);
  });
  it("is said when it ends while they wait, once, and not when the phone had it as ended", async () => {
    const { ask } = await import("./kept");
    heard.length = 0;
    line = { v: "1", numbers: [number(1, "waiting"), number(2, "over")] }; await ask(7, "s");
    expect(heard).toEqual([]);
    line = { v: "2", numbers: [number(1, "over"), number(2, "over")] }; await ask(7, "s"); await ask(7, "s");
    expect(heard).toEqual(["Ended."]);
  });
  it("says that it is valid again, once, also when they had put it away", async () => {
    const { ask, putAway } = await import("./kept"), nina = (state: MyNumber["state"]) => ({ ...number(11, state), vendor: "Nina", booth: "C20" });
    heard.length = 0;
    line = { v: "1", numbers: [nina("over")] }; await ask(7, "s");
    line = { v: "2", numbers: [nina("waiting")] }; await ask(7, "s"); await ask(7, "s");
    expect(heard).toEqual(["Nina (booth C20) gives numbers again. You still have number 11."]);
    line = { v: "3", numbers: [nina("over"), number(12, "waiting")] }; await ask(7, "s");
    putAway(here()!.numbers[0]); heard.length = 0;
    line = { v: "4", numbers: [nina("waiting"), number(12, "waiting")] }; await ask(7, "s"); await ask(7, "s");
    expect(heard).toHaveLength(1);
  });
});
