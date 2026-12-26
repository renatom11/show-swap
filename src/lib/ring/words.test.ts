import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BELL_RINGS } from "./bell";
import { RINGS_SHORT, RINGS_WHEN } from "./when";
import { SAID, untilMorning } from "./words";

const DATA = join(process.cwd(), "src/lib/data");
describe("which alerts ring", () => {
  it("is decided, with a reason, for every kind there is", () => {
    const page = readFileSync(join(process.cwd(), "src/app/alerts/page.tsx"), "utf8"), kinds = [.../KIND_LABEL[^{]*\{([^}]*)\}/.exec(page)![1].matchAll(/"?([a-z-]+)"?: "/g)].map((m) => m[1]);
    // Also those that nobody gave a label to.
    const used = readdirSync(DATA).filter((f) => /^(?!.*\.test).*\.ts$/.test(f)).flatMap((f) => { const s = readFileSync(join(DATA, f), "utf8"); return s.includes("notify") ? [...s.matchAll(/\bkind: "([a-z-]+)", ?(?:dedupeKey|text|href|\/\/|$)/gm)].map((m) => m[1]) : []; });
    expect(kinds.length).toBeGreaterThan(20);
    expect(Object.keys(BELL_RINGS).sort()).toEqual([...new Set(kinds)].sort());
    expect(used.filter((k) => !(k in BELL_RINGS))).toEqual([]);
    for (const [kind, { why }] of Object.entries(BELL_RINGS)) expect(why.length, kind).toBeGreaterThan(10);
  });
  it("is only what somebody has to walk or answer for now", () => {
    expect(Object.keys(BELL_RINGS).filter((k) => BELL_RINGS[k].rings).sort()).toEqual(["hold", "line", "meet"]);
  });
});

describe("“When does it ring?”", () => {
  it("names everything that is ever said on a locked screen, once, and nothing that is not (ADA-6)", () => {
    expect(RINGS_WHEN.flatMap((r) => r.said).sort()).toEqual(Object.keys(SAID).filter((k) => k !== "trying").sort());
    expect(RINGS_WHEN.find((r) => r.said.includes("moved"))!.when).toMatch(/moved to another booth/);
    expect(RINGS_WHEN.filter((r) => r.ticked).map((r) => r.said)).toEqual([["word"]]);
    expect(RINGS_SHORT).toMatch(/moved/);
  });
  it("is what Alerts draws, and “Nothing else” stands only under the whole list", () => {
    const page = readFileSync(join(process.cwd(), "src/components/ring/RingSwitch.tsx"), "utf8");
    expect(page.match(/Nothing else/g)).toHaveLength(1);
    expect(page.indexOf("RINGS_WHEN.map")).toBeLessThan(page.indexOf("Nothing else"));
    expect(readFileSync(join(process.cwd(), "src/app/who-sees-what/page.tsx"), "utf8")).toContain("{RINGS_SHORT}");
  });
});
describe("a locked screen", () => {
  const every = [
    SAID.turn(7, "A12", "1:08"), SAID.next(7, "A12"), SAID.nextFirst(7, "A12"), SAID.nextUnheard(7, "A12"), SAID.lineOver(7, "A12"), SAID.lineBack(7, "A12"), SAID.table(), SAID.asks(1), SAID.asks(3), SAID.asksMany(10), SAID.yes("A12"), SAID.no("A12"), SAID.ended("A12"), SAID.gone("A12"), SAID.message(true), SAID.message(false),
    SAID.closing("5 PM", "A12", 1), SAID.closing("5 PM", "A12", 2), SAID.collect("5 PM", "A12", 1), SAID.collect("5 PM", "A12", 2), SAID.lentSold("A12"), SAID.meet("1:00 PM"), SAID.meetLater(), SAID.meetOff(), SAID.trying(), SAID.moved("A12"), SAID.word("Motor City Card Show"), SAID.word("The Big ".repeat(15)),
  ];
  it("gets numbers, a time, a booth and once the show’s own name: the makers of these words are given nothing else", () => {
    // No name, no title, no value and no text can get in, because nothing hands one over.
    const src = readFileSync(join(process.cwd(), "src/lib/ring/words.ts"), "utf8"), args = [...src.slice(src.indexOf("export const SAID")).matchAll(/^ {2}\w+: \(([^)]*)\) => /gm)].flatMap((m) => m[1].split(",").map((a) => a.split(":")[0].trim()).filter(Boolean));
    expect([...new Set(args)].sort()).toEqual(["booth", "card", "n", "show", "time", "until"]);
    // The show's name stands in one sentence alone, and nothing of what the organizer wrote is handed to it.
    expect(src.match(/\bshow: string\b/g)).toHaveLength(1);
    expect(SAID.word("Motor City Card Show")).toMatchObject({ t: "ShowSwap", b: "The organizer of Motor City Card Show wrote something. Tap to read." });
    expect(readFileSync(join(DATA, "ring-now.ts"), "utf8")).toContain("SAID.word(show.name)");
    expect(src).toContain("message: (card: boolean)");
    for (const w of every) expect(`${w.t} ${w.b} ${w.l}`).not.toMatch(/\$|€|undefined|null|NaN/);
  });
  it("says it in a few words, and the booth to walk to", () => {
    for (const w of every) { expect(w.t.length, w.t).toBeLessThanOrEqual(44); expect(w.b.length, w.b).toBeLessThanOrEqual(110); }
    expect(SAID.turn(7, "A12", "1:08")).toMatchObject({ t: "Your turn: number 7", b: "Booth A12. Your place is kept until 1:08." });
    expect(SAID.turn(7, "", "1:08").b).toBe("Your place is kept until 1:08.");
    expect(SAID.asks(3).t).toBe("3 requests to hold a card");
  });
});
it("is quiet from ten to seven", () => {
  expect([untilMorning(21 * 60 + 59), untilMorning(22 * 60), untilMorning(0), untilMorning(6 * 60 + 59), untilMorning(7 * 60)]).toEqual([0, 540, 420, 1, 0]);
});
