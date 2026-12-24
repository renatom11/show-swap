import { afterEach, describe, expect, it } from "vitest";
import { demoDoor, usableDemoPassword } from "./site";

afterEach(() => { delete process.env.SHOWSWAP_DEMO; });

describe("the way into the demo accounts", () => {
  it("refuses no password, a short one and the one in the README", () => {
    for (const p of [undefined, "", "short", "showswap"]) expect(usableDemoPassword(p)).toBe(false);
    expect(usableDemoPassword("long enough")).toBe(true);
  });
  it("fills in an address on the demo site only, for the three names it knows", () => {
    expect(demoDoor("vendor")).toBeUndefined();
    process.env.SHOWSWAP_DEMO = "1";
    expect(demoDoor("vendor")?.email).toBe("vintage@showswap.test");
    expect(demoDoor("organizer")?.email).toBe("organizer@showswap.test");
    for (const as of ["", "admin", "constructor", "__proto__"]) expect(demoDoor(as)).toBeUndefined();
  });
});
