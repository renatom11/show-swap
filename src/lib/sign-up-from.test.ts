import { describe, expect, it } from "vitest";
import { safeNext } from "./auth";
import { signUpFrom } from "./sign-up-from";

const back = (path: string, query = "") => safeNext(new URL(signUpFrom(path, query), "http://x").searchParams.get("next"));
describe("Sign up in the header", () => {
  it("brings people back to the page they were on, with its search", () => {
    expect(back("/shows/x/cards/7")).toBe("/shows/x/cards/7");
    expect(back("/search", "q=base+set&max=40")).toBe("/search?q=base+set&max=40");
  });
  it("hands on where a sign-in was going, and goes nowhere from the front page or Can't get in", () => {
    expect(back("/signin", "next=%2Fshows%2Fx%2Fwalk")).toBe("/shows/x/walk");
    expect(back("/signup", "next=%2Fshows%2Fx%2Fwalk")).toBe("/shows/x/walk");
    for (const p of ["/", "/in", "/in/go", "/signin", "/signup"]) expect(signUpFrom(p, "")).toBe("/signup");
    expect(signUpFrom("/in", "code=secret")).toBe("/signup");
  });
  it("never leaves the site", () => {
    for (const n of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"]) expect(back("/signin", `next=${encodeURIComponent(n)}`)).toBe("/");
    expect(back("//evil.example")).toBe("/");
  });
});
