import { expect, it } from "vitest";
import { contentSecurityPolicy, photoElsewhere, photoSrc } from "./photo-hosts";

it("loads photos of the known apps and price sources, over https", () => {
  expect(photoSrc("https://public.getcollectr.com/public-assets/images/a.png?w=1200")).toBe("https://public.getcollectr.com/public-assets/images/a.png?w=1200");
  expect(photoSrc("http://I.EBAYIMG.com/images/g/x/s-l1600.jpg")).toBe("https://i.ebayimg.com/images/g/x/s-l1600.jpg");
  expect(photoSrc("https://tcgplayer-cdn.tcgplayer.com/product/1_200w.jpg")).not.toBeNull();
  expect(photoElsewhere("https://i.ebayimg.com/x.jpg")).toBeNull();
});
it("offers any other as a link, and nothing that is not a web address", () => {
  for (const url of ["https://example.com/a.jpg", "https://evilebayimg.com/a.jpg", "https://ebayimg.com.evil.com/a.jpg", "https://i.ebayimg.com:8443/a.jpg", "https://alt.xyz@evil.com/a.jpg"]) {
    expect(photoSrc(url)).toBeNull();
  }
  expect(photoElsewhere("http://www.example.com/a.jpg")).toEqual({ href: "http://www.example.com/a.jpg", host: "example.com" });
  for (const url of ["", "/api/pocket/x", "//evil.com/a.jpg", "javascript:alert(1)", "https://alt.xyz@evil.com/a.jpg"]) expect([photoSrc(url), photoElsewhere(url)]).toEqual([null, null]);
});
it("the policy names those hosts and no script host", () => {
  const csp = contentSecurityPolicy();
  expect(csp).toContain("https://*.getcollectr.com");
  expect(csp).toContain("script-src 'self' 'unsafe-inline';");
  expect(contentSecurityPolicy(true)).toContain("'unsafe-eval'");
});
