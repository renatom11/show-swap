// "I'm back" after the numbers were closed: the vendor reads there that visitors are still turned away, and the next morning is a new one.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { callNumber, createShow, getRegistration, lineAt, myAway, myLine, myTableLine, numberCame, registerForShow, setNumbers, setShowHours, takeNumber, tapAway } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

const heard = vi.hoisted(() => ({ line: null as unknown }));
vi.mock("@/components/line/heard", () => ({ hearLine: () => {}, useHeard: () => heard.line }));
import { TableLine } from "@/components/line/TableLine";
import { AwayControl } from "./AwayControl";

const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const READS = "Visitors still read that you take nobody new today.", AGAIN = "Give numbers again";
let petra: User, ana: User, tom: User, show: Show, table: number, n = 0;
const tap = (op: "done" | "back") => tapAway(petra.id, show.id, { op, tap: `t${n++}`, ageMs: 0, ...(op === "done" && { line: "" }) } as never);
const props = () => ({ who: petra.id, base: `/shows/${show.slug}`, help: 0, first: null });
const panel = () => { heard.line = myTableLine(petra.id, show); const view = myAway(petra.id, show.id); return view ? renderToStaticMarkup(createElement(AwayControl, { showVendorId: table, slug: show.slug, view, now: 0, line: props() })) : ""; };
const numbers = () => { heard.line = myTableLine(petra.id, show); return renderToStaticMarkup(createElement(TableLine, { ...props(), only: "switch" })); };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb();
  const org = makeUser("Org"); [petra, ana, tom] = ["Harborlight", "Ana", "Tom"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Big Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(org.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
  registerForShow(petra.id, show.id, "B1"); table = getRegistration(petra.id, show.id)!.id;
  takeNumber(ana.id, table); setNumbers(petra.id, show.id, "last");
  vi.setSystemTime(T("13:05")); callNumber(petra.id, show.id, { n: 1, tap: "c", ageMs: 0 }); numberCame(petra.id, show.id, 1);
  tap("done"); vi.setSystemTime(T("13:10"));
});
afterEach(() => { vi.useRealTimers(); });

it("says so with the next step, until numbers are given again, and opens nothing by itself", () => {
  expect(panel()).not.toContain(READS);
  tap("back");
  expect(panel()).toContain(READS); expect(panel()).toContain(AGAIN);
  expect(() => takeNumber(tom.id, table)).toThrow(/take nobody new/);
  setNumbers(petra.id, show.id, true);
  expect(panel()).not.toContain(READS);
  takeNumber(tom.id, table); expect(myLine(tom.id, show).numbers.at(-1)!.state).toBe("waiting");
});
it("says nothing of it when numbers were on all the time", () => {
  tap("back"); setNumbers(petra.id, show.id, true); vi.setSystemTime(T("13:20")); tap("done"); vi.setSystemTime(T("13:25")); tap("back");
  expect(panel()).not.toContain("still"); takeNumber(tom.id, table);
});
it.each([["done for today", false], ["back again in the evening", true]])("the next show morning visitors take a number without the vendor doing anything: %s", (_, back) => {
  if (back) tap("back");
  vi.setSystemTime(T("09:05", 2));
  expect(lineAt(tom.id, show, getRegistration(petra.id, show.id)!)).toMatchObject({ can: true });
  expect(myAway(petra.id, show.id)!.state).toBe("here"); expect(panel()).not.toContain("still");
  // My case has the switch as on any open morning.
  expect(numbers()).toContain("visitors can take a number"); expect(numbers()).not.toContain(AGAIN);
  takeNumber(tom.id, table);
  expect(myTableLine(petra.id, show)).toMatchObject({ waiting: 1, next: 1, off: "" });
});
