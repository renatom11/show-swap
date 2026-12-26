import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";

/** A phone of 390 px at 200% has 195 px, one of 320 px has 160: the word of the logo is what does not fit there. */
describe("the site header at 200%", () => {
  it("hides the word of the logo from the eye only, and only on a very narrow screen", () => {
    const html = renderToStaticMarkup(createElement(Logo));
    expect(html).toMatch(/max-\[15rem\]:sr-only[^>]*>ShowSwap</);
    expect(html).not.toMatch(/[" ](sr-only|hidden)[" ]/);
  });
  it.each([["signed out", null], ["signed in", { name: "Casey" }]])("keeps a name and 44 px on every button, %s", (_, user) => {
    const html = renderToStaticMarkup(createElement(SiteHeader, { user, alerts: 12, unread: 5 }));
    const top = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    expect(top).toMatch(/aria-label="ShowSwap home"[^>]*min-h-11 min-w-11|min-h-11 min-w-11[^>]*aria-label="ShowSwap home"/);
    if (user) {
      expect(top).toContain("Account menu for Casey");
      expect(top).toMatch(/12.*unread/);
    } else expect(top).toMatch(/max-\[15rem\]:min-h-11![^>]*>Sign up</);
  });
  it("gives the logo of the saved copy a full button too", () => {
    expect(readFileSync("src/app/pocket/PocketApp.tsx", "utf8")).toMatch(/min-h-11 min-w-11[^>]*aria-label="The whole show"><Logo/);
  });
});
