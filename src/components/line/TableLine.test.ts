// The line at the top of My case and the switch in its booth details have the same buttons. Each is on the page once, whatever the page came
// with and whatever it has heard since without being drawn anew.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { TableLine as Line } from "@/lib/line/words";

const heard = vi.hoisted(() => ({ line: undefined as unknown }));
vi.mock("./heard", () => ({ hearLine: () => {}, useHeard: (first: unknown) => (heard.line === undefined ? first : heard.line) }));
import { TableLine } from "./TableLine";

const line = (o: Partial<Line> = {}): Line => ({ waiting: 0, next: 0, card: "", called: [], missed: null, quiet: 0, off: "", feet: [], undo: false, ...o });
const called = [{ n: 1, until: "1:07", coming: false, card: "" }];
const LINES: [string, Line | null, string[]][] = [
  ["no line", null, ["Give them a number", "No numbers today"]],
  ["the first one was given", line({ waiting: 1, next: 8, feet: [8] }), ["Give them a number", "Take number 8 back", "No numbers today"]],
  ["one is called", line({ called }), ["Give them a number", "No numbers today"]],
  ["nobody waits any more", line({ feet: [] }), ["Give them a number", "No numbers today"]],
  ["the last ones", line({ off: "last", waiting: 1, next: 2, called }), ["Give numbers again"]],
  ["the last one was served", line({ off: "last", asks: true }), ["Give numbers again"]],
  ["a moment ago", line({ off: "vendor", undo: true }), ["Give numbers again"]],
  ["a while ago", line({ off: "vendor" }), ["Give numbers again"]],
  ["nobody called", line({ off: "quiet" }), ["Give numbers again"]],
];
const ALL = ["Give them a number", "Take number 8 back", "No numbers today", "Give numbers again"];
/** The page as it is put together in my-shows/[slug]/page.tsx: `none`: a table without cards. */
const page = (first: Line | null, none: boolean) => {
  const t = { who: 1, base: "/shows/x", help: 0, first };
  return renderToStaticMarkup(createElement("div", null, createElement(TableLine, { ...t, always: none }), !none && createElement(TableLine, { ...t, only: "switch" })));
};
for (const none of [true, false]) {
  it.each(LINES)(`has each button once ${none ? "at a table without cards" : "over a case"}: %s`, (_, now, buttons) => {
    for (const [, first] of LINES) {
      heard.line = now;
      const html = page(first, none), has = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]).filter((b) => ALL.includes(b));
      expect(has.sort()).toEqual([...buttons].sort());
      const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
    }
    heard.line = undefined;
    expect(page(now, none)).toContain(buttons[0]);
  });
}
it("says wave in place of the call for a number that can't hear it, and nothing else for all others", () => {
  const says = (l: Line) => page(l, true).replace(/&#x27;/g, "'").replace(/<!-- -->/g, "");
  const seven = { n: 7, until: "1:07", coming: false, card: "", unheard: true as const }, eight = { ...called[0], n: 8 };
  const one = says(line({ called: [seven] }));
  expect(one).toContain("Number 7 can’t hear you call"); expect(one).toContain("Look for a phone that shows 7. Wave, do not call."); expect(one).not.toContain("Say “");
  // The next one is called, and 7 has not come yet.
  const two = says(line({ called: [seven, eight] }));
  expect(two).toContain("Say “Number eight?”"); expect(two).toContain("Number 7 was called. Place kept until 1:07. They can’t hear you call: wave.");
  expect(says(line({ called: [eight] }))).not.toMatch(/hear|ave,/);
});
