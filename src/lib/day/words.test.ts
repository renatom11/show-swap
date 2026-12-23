import { describe, expect, it } from "vitest";
import { drawPoster, drawPreview } from "@/lib/day-art/poster";
import { fit, measure } from "@/lib/day-art/text";
import { addRows } from "@/lib/floormap";
import { planRoute } from "@/lib/route";
import { choose, plain, type DayCard, type DayFacts, type DayStamp, type TableFacts, type WalkFacts } from "./facts";
import { dayWords } from "./words";

const hall = { ...addRows({ cols: 17, rows: 3, booths: [], landmarks: [] }, { from: "A", to: "F", perRow: 14, aisleEvery: 2, gapEvery: 7, twoDigits: true, direction: "across" }) };
const walk = (...booths: string[]): WalkFacts["walks"][number] => {
  const plan = planRoute({ map: hall, stops: booths.map((b, id) => ({ id, booths: [b] })), last: booths.map((_, i) => i) });
  return { stops: booths.map((booth) => ({ booth, name: "", at: hall.booths.find((b) => b.label === booth)! })), cells: plan.legs.flatMap((l) => l.path) };
};
const what = (name: string) => ({ name, set_name: "Neo Genesis", card_number: "9/111", year: 2000, variant: "", grader: "", grade: "" });
const card = (name: string, more: Partial<DayCard> = {}): DayCard => ({ ...what(name), id: name, via: "table", from: "Vintage Vault", booth: "A02", people: 1, gave: "", came_for: false, ...more });
const stamp = (name: string, more: Partial<DayStamp> = {}): DayStamp => ({ ...what(name), id: name, from: "Vintage Vault", booth: "A02", came_for: false, day: "Dec 9", seen_year: "2026", ...more });
const quiet: WalkFacts = { side: "walk", show: { name: "Flint Card Show", when: "Fri, Dec 11, 2026" }, hall, nth: 1, person: "", cards: [], stamps: [], walks: [walk("A02")], sets: [], looks: [] };
const table: TableFacts = { side: "table", show: quiet.show, hall, nth: 1, person: "", booth: "A02", at: hall.booths[1], cards: 61, people: 27, top: { ...what("Lugia"), people: 23 }, searched: null, went: [], went_count: 0 };
const days: Record<string, DayFacts> = {
  quiet, one: { ...quiet, stamps: [stamp("Lugia", { came_for: true })] },
  lot: { ...quiet, walks: [walk("E02", "C04", "A09"), walk("A09")], cards: [card("Suicune", { via: "loop", people: 3 }), ...["Onix", "Beedrill", "Mew", "Abra"].map((n) => card(n))], stamps: [stamp("Espeon")], looks: [{ id: "l", name: "Jaden Ivey", booth: "F12" }] },
  "no map": { ...quiet, hall: null, walks: [{ stops: ["12", "31", "7"].map((booth) => ({ booth, name: "", at: null })), cells: [] }] },
  table, "empty table": { ...table, people: 0, top: null, cards: 3 },
  "long names": { ...quiet, person: "A".repeat(80), show: { name: "The Very Long Annual ".repeat(5), when: quiet.show.when }, cards: [card("Supercalifragilisticexpialidocious Dragon <b>&\"' of the North".repeat(2))] },
};

describe("the headline", () => {
  it("says what happened, the rarest thing first", () => {
    expect(dayWords(days.lot).headline).toBe("It took three people to bring the Suicune home.");
    expect(dayWords(days.one).headline).toBe("Came for one card and stood in front of it.");
    expect(dayWords(table).headline).toBe("23 people came to see the Lugia.");
    for (const f of Object.values(days)) expect(dayWords(f).headline).not.toBe("");
  });
  it("never claims what was ticked off", () => {
    const f = choose(days.lot, { off: ["Suicune"], me: false }, "Casey");
    expect(JSON.stringify([f, dayWords(f), drawPoster(f), drawPreview(f)])).not.toMatch(/Suicune|three people|Casey/);
  });
  it("has no amounts, also when a card or booth is named with one", () => {
    for (const s of ["Lugia $450", "Lugia 450 USD", "€20 box", "Lugia $1,200.50 firm"]) expect(plain(s)).not.toMatch(/[$€]|450|1,200|USD/);
    for (const f of Object.values(days)) expect(JSON.stringify(dayWords(f))).not.toMatch(/[$€£]|worth|value|spent|paid|price/i);
  });
});

describe("the picture", () => {
  it.each(Object.entries(days))("is whole and needs nothing from outside: %s", (_, f) => {
    for (const svg of [drawPoster(f), drawPreview(f)]) {
      expect(svg).toMatch(/^<svg [^>]*width="\d+" height="\d+"/);
      expect(svg).not.toMatch(/NaN|undefined|Infinity|<text|<image|<style|<script|<foreignObject|<b>/);
      expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:|url\((?!#)|href="(?!#)/);
      const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
      for (const [, id] of svg.matchAll(/(?:href="|url\()#([^")]+)/g)) expect(ids).toContain(id);
      expect(svg.length).toBeLessThan(600_000);
    }
  });
  it("is the same for the same day and another for every other", () => {
    expect(drawPoster(days.lot)).toBe(drawPoster(structuredClone(days.lot)));
    expect(new Set(Object.values(days).map(drawPoster)).size).toBe(Object.keys(days).length);
    expect(drawPoster(quiet)).not.toBe(drawPoster({ ...quiet, walks: [walk("A03")] }));
  });
  it("sets no line wider than there is room for", () => {
    for (const text of ["The Umbreon went home with somebody new.", "Came for the Shai Gilgeous-Alexander. Went home with it.", "W".repeat(90)]) {
      const p = fit(text, "display", { width: 960, height: 400, lines: 4, lead: 1, most: 136, least: 56 });
      for (const l of p.lines) expect(measure(l, "display") * p.size).toBeLessThanOrEqual(960);
    }
  });
});
