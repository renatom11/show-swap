import { afterEach, describe, expect, it } from "vitest";
import robots from "./robots";

const rules = () => robots().rules as { userAgent: string | string[]; allow: string; disallow?: string[] }[];
/** As in RFC 9309: a robot's own group or that for all; the longest pattern counts. */
function may(agent: string, path: string): boolean {
  const own = rules().find((r) => Array.isArray(r.userAgent) && r.userAgent.includes(agent)) ?? rules().find((r) => r.userAgent === "*")!;
  const fits = (own.disallow ?? []).some((p) => new RegExp(`^${p.replace(/[.?+^$()[\]{}|]/g, "\\$&").replace(/\*/g, ".*")}`).test(path));
  return !fits;
}
afterEach(() => { delete process.env.SHOWSWAP_DEMO; });

describe("robots.txt", () => {
  it("keeps search engines to the pages themselves", () => {
    for (const path of ["/", "/shows", "/shows/big-show", "/shows/big-show/vendors/3", "/shows/big-show/cards/12", "/shows/big-show/map", "/_next/static/a.css", "/og.png"]) expect(may("Googlebot", path), path).toBe(true);
    for (const path of ["/preview/show/1.png?v=2", "/shows/big-show?q=mew", "/shows/big-show?sort=high", "/shows/big-show/vendors/3?page=2", "/shows?when=past", "/search?q=mew", "/my-shows/big-show", "/cards/4", "/inbox", "/account"]) expect(may("Googlebot", path), path).toBe(false);
  });
  it("lets messengers fetch the page of a link and its picture", () => {
    for (const agent of ["facebookexternalhit", "WhatsApp", "Twitterbot", "Slackbot-LinkExpanding", "Discordbot", "TelegramBot", "LinkedInBot"]) for (const path of ["/preview/card/1.png?v=2", "/shows/big-show?q=mew", "/day/abc"]) expect(may(agent, path)).toBe(true);
  });
  it("asks robots to leave the demo's thousands of cards alone", () => {
    process.env.SHOWSWAP_DEMO = "1";
    expect([may("Googlebot", "/shows/big-show/cards/12"), may("Googlebot", "/shows/big-show"), may("WhatsApp", "/shows/big-show/cards/12")]).toEqual([false, true, true]);
  });
});
