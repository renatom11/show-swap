import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: (work: () => void) => work() }));
import { sweeper } from "./sweep";

describe("work done after a page of a show", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime("2036-07-01T10:00:00Z"); });
  it("runs once a minute for each show, however many pages are opened, and at once for whoever changed something", () => {
    const done: number[] = [];
    const later = sweeper("counting", (id) => done.push(id));
    later(1); later(1); later(2);
    expect(done).toEqual([1, 2]);
    later(1, true);
    expect(done).toEqual([1, 2, 1]);
    vi.advanceTimersByTime(59_000); later(1);
    expect(done).toHaveLength(3);
    vi.advanceTimersByTime(1_000); later(1);
    expect(done).toHaveLength(4);
  });
  it("never breaks the page", () => {
    const say = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => sweeper("counting", () => { throw new Error("no"); })(1)).not.toThrow();
    expect(say).toHaveBeenCalledOnce();
  });
});
