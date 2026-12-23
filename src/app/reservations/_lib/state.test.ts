import { describe, expect, it } from "vitest";
import { tabFor } from "./state";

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
