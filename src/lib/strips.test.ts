// All that stays under the header takes a third of the screen at most, and "Your turn" is the one that stays (x59).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { STRIPS, roomFor, type Strip } from "./strips";

const root = join(process.cwd(), "src"), read = (p: string) => readFileSync(join(root, p), "utf8");
const files = (readdirSync(root, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => /\.(?:tsx?|css)$/.test(f) && !/\.test\./.test(f));

it("whatever each would like to have, together they stay within a third, on every screen", () => {
  // A phone at 100%, 150% and 200%, the smallest phone, and that at 200%.
  for (const screen of [664, 443, 332, 568, 284]) for (const likes of [[89, 84, 152, 95], [339, 200, 194, 200], [56, 0, 0, 91], [500, 500, 500, 500], [0, 0, 194, 54]]) {
    const has = new Map<Strip, number>();
    STRIPS.forEach((s, i) => has.set(s, Math.min(likes[i], roomFor(s, screen, (of) => has.get(of) ?? 0))));
    expect([...has.values()].reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(screen / 3);
  }
});
it("“Your turn” comes first: nothing that stands there takes from it, and the others get what it leaves", () => {
  expect(STRIPS[0]).toBe("--call-h");
  expect(roomFor("--call-h", 332, () => 500)).toBe(110);
  expect(roomFor("--word-h", 332, (s) => (s === "--call-h" ? 56 : 0))).toBe(54);
  expect(roomFor("--word-h", 332, (s) => (s === "--call-h" ? 110 : 40))).toBe(0);
});
it("each of them asks for its room, and no other bar stays at the top of a page without it", () => {
  const users = files.filter((f) => /useRoom\("--/.test(read(f))).sort();
  expect(users).toEqual(["app/pocket/PocketBar.tsx", "components/line/LineBar.tsx", "components/signal/SignalStrip.tsx", "components/word/WordStays.tsx"]);
  // The header; the name above a conversation, which scrolls at large text; and the talk practice, a screen of its own.
  const others = ["components/SiteHeader.tsx", "app/inbox/[threadId]/page.tsx", "components/say/Coach.tsx", "components/GoingBar.tsx", "components/AccountMenu.tsx"];
  // From md on a column beside another one stays, and never on a phone.
  const stays = files.filter((f) => read(f).split("\n").some((l) => /(?<![\w:-])(?:sticky|fixed)\b[^"]*(?<![\w:-])top-(?:0|\(|\[calc)/.test(l)));
  expect(stays.filter((f) => !users.includes(f)).sort()).toEqual(others.sort());
});
it("short, “Your turn” still says what to do and where, and has its one tap; a screen reader hears all of it", () => {
  const src = read("components/line/LineBar.tsx"), short = src.slice(src.indexOf('data-line-called="short"'), src.indexOf(') : n.state === "called" ?'));
  expect(short).toContain(">Your turn</b>");
  expect(short).toContain("booth ${n.booth}");
  expect(short).toMatch(/onClick=\{\(\) => show\(n\.id\)\}[^>]*min-h-11/);
  expect(short).toMatch(/sr-only">\{numberSays\(n\)\.how\}\. \{numberSays\(n\)\.now\}/);
});
it("the saved copy has no header, so what stays there stands right under its own bar", () => {
  const css = read("app/globals.css"), at = css.indexOf(":root:has([data-pocket-bar]) { --header-h: 0px; }");
  expect(at).toBeGreaterThan(css.indexOf("--header-h: min("));
  // Inside a layer it would lose against :root.
  expect(at).toBeLessThan(css.indexOf("@layer base"));
});
