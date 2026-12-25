import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Route, Slip } from "@/components/found/Route";
import { NO_BUYING, type Buying } from "@/lib/sell/kinds";
import { MOST_TABLES, choices, drawLot, nextStep, readPlace, routeFor, stepsFor, thingsOf, writePlace, type Answers, type FoundHall, type FoundTable } from "./box";
import { ELSEWHERE, GOOD_TO_KNOW, choiceWords, hallWord, kindsWord, question, slip, whyAt } from "./words";

vi.mock("@/app/shows/[slug]/walk/WalkMap", () => ({ WalkMap: () => null }));

const table = (id: number, kinds: Record<string, number>, over: Partial<Omit<FoundTable, "says">> & { says?: Partial<Buying> } = {}): FoundTable => {
  const total = Object.values(kinds).reduce((a, b) => a + b, 0);
  return { id, name: `Table ${id}`, booth: `A${id}`, full: false, total, slabs: Math.round(total / 5), kinds: Object.entries(kinds), eras: Object.entries(kinds).flatMap(([k, n]): [string, number][] => [[`${k}/old`, n], [`${k}/80s`, n]]), timing: "", late: false, away: null, ...over, says: over.says ? { ...NO_BUYING, ...over.says } : null };
};
const hallOf = (tables: FoundTable[], over: Partial<FoundHall> = {}): FoundHall => ({ slug: "s", show: "Hall", wait: "", now: 600, map: null, joined: tables.length, hall: 40, tables, ...over });
const busy = hallOf([
  table(1, { baseball: 90, "sport:old": 60 }, { says: { kinds: ["baseball"] } }), table(2, { "sport:old": 40, football: 40 }, { says: { kinds: ["sport:old"], form: "raw" } }), table(3, { "pokemon:old": 200 }, { says: { kinds: ["pokemon:old", "pokemon:mid"] } }),
  table(4, { "pokemon:new": 300 }), table(5, { basketball: 80 }, { says: { kinds: ["basketball"], form: "slab" } }), table(6, { "pokemon:new": 90, football: 90 }, { says: { kinds: ["pokemon:new", "football"], bulk: true, form: "raw", when: "closing" }, late: true, timing: "Buys in the last hour. Go there later." }),
  table(7, { magic: 120 }), table(8, { hockey: 50 }), table(9, { "one piece": 80 }, { away: { about: "2:15", until: 9e12, minute: 855 } }), table(10, { "pokemon:jp": 80 }, { says: { kinds: ["pokemon:jp"] } }), table(11, { "yu gi oh": 60 }), table(12, { lorcana: 60 }), table(13, { "non sport": 16 }),
]);
/** Every way through the questions. */
function all(a: Answers = {}): Answers[] {
  const step = nextStep(a);
  return step ? choices(step, a).flatMap((c) => all({ ...a, [step]: c })) : [a];
}
const every = all(), text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "’").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const page = (hall: FoundHall, a: Answers) => text(renderToStaticMarkup(createElement(Route, { hall, a, draw: 5, onShow: () => {} }))), shown = (a: Answers) => text(renderToStaticMarkup(createElement(Slip, { a, onClose: () => {} })));
const ids = (hall: FoundHall, a: Answers, draw = 5) => routeFor(hall, a, draw).stops.map((s) => s.table.id);
const old: Answers = { what: "sports", which: "baseball", year: "old", cases: "no", many: "box", plan: "sell" };

/** What must never be here: what cards may bring, and hopes. */
const MONEY = /[$€£%]|\b(price|prices|priced|value|values|valuable|valued|worth|worthless|money|dollars?|cash|expensive|cheap|fortune|treasure|jackpot|lucky|rare|invest\w*|offers?|appraisal|profit)\b/i;
/** Words of the trade. */
const TRADE = /\b(slabs?|slabbed|raw|graded|grading|grades?|vintage|wotc|bulk|holos?|holographic|foils?|rookies?|rc|autos?|psa|bgs|cgc|sgc|tcg|mint|nm|commons?|variants?|parallels?|inserts?|singles|wax|lots?|toploaders?|penny|one-touch|comps?|dealers?|vendors?|binders?|era|condition|sealed|non-sport)\b/i;

describe("the questions", () => {
  it("are five or six, each with a way out, and none has more than six answers", () => {
    expect(every.length).toBeGreaterThan(1500);
    for (const a of every) {
      const steps = stepsFor(a);
      expect(steps.length).toBeLessThanOrEqual(6);
      for (const s of steps) {
        const c = choices(s, a);
        expect(c).toContain("unsure");
        expect(c.length).toBeLessThanOrEqual(6);
        expect(new Set(c.map((k) => choiceWords(s, k, a).label)).size).toBe(c.length);
      }
    }
  });
  it("do not ask for the year where it says nothing", () => {
    expect(stepsFor({ what: "other", which: "yugioh" })).not.toContain("year");
    expect(stepsFor({ what: "other", which: "screen" })).toContain("year");
  });
  it("live in the address, and whatever does not fit there is not believed", () => {
    for (const a of every) expect(readPlace(writePlace({ answers: a, draw: 412, show: true }))).toEqual({ answers: a, draw: 412, show: true });
    expect(readPlace("#412/sports/baseball/old/show").answers).toEqual({ what: "sports", which: "baseball", year: "old" });
    for (const bad of ["", "#", "#cards-title", "#0/sports", "#4120/sports", "#sports"]) expect(readPlace(bad), bad).toEqual({ answers: {}, draw: 0, show: false });
    expect(readPlace("#7/<b>/x")).toEqual({ answers: {}, draw: 7, show: false });
    expect(writePlace({ answers: {}, draw: 0, show: false })).toBe("");
    for (let i = 0; i < 200; i++) expect(readPlace(`#${drawLot()}`).draw).toBeGreaterThan(0);
  });
});

describe("every combination of answers", () => {
  const halls: [string, FoundHall][] = [["a full hall", busy], ["nobody who buys such cards", hallOf([table(1, { soccer: 2 })])], ["nobody at all", hallOf([], { hall: 0 })], ["nobody who buys any more today", hallOf(busy.tables.map((t) => ({ ...t, full: true })))]];
  it.each(halls)("gives a page with sense in it: %s", (_, hall) => {
    for (const a of every) {
      const t = page(hall, a), at = JSON.stringify(a), stops = routeFor(hall, a, 5).stops;
      expect(t.length, at).toBeGreaterThan(300);
      expect(t, at).not.toMatch(/undefined|null|NaN|\[object/);
      expect(t, at).not.toMatch(MONEY);
      expect(t.replace(/Table \d+/g, ""), at).not.toMatch(TRADE);
      expect(t, at).toMatch(/Do not clean, wipe or press/);
      if (stops.length) for (const w of [/Nobody has to sell today/, stops.length > 1 ? /Ask at two tables/ : /Do not sell at the first number/, /You could say: “Hello\./, /Hold them by the edges/]) expect(t, at).toMatch(w);
      else for (const w of [/No table here stands out/, /Ask at the entrance/, /There is no hurry/]) expect(t, at).toMatch(w);
      if (stops.length === 1) expect(t, at).not.toMatch(/two tables/i);
      expect(stops.length, at).toBeLessThanOrEqual(MOST_TABLES);
      // The one table for basketball takes nothing but hard cases.
      if (hall === busy && (a.which !== "basketball" || a.cases === "yes" || a.year === "mixed")) expect(stops.length, at).toBeGreaterThan(0);
    }
  });
  it("gives a page for the table that says what was answered, and no more", () => {
    for (const a of every) {
      const t = shown(a), at = JSON.stringify(a);
      for (const no of [MONEY, TRADE, /undefined/, /Table \d/]) expect(t, at).not.toMatch(no);
      expect(t, at).toMatch(a.plan === "know" ? /Not selling today/ : /several tables/);
    }
  });
  it("asks in words that need no explaining", () => {
    for (const a of every) for (const s of stepsFor(a)) {
      const q = question(s, a), t = [q.ask, ...q.look, ...choices(s, a).flatMap((c) => Object.values(choiceWords(s, c, a)))].join(" ");
      expect(t).not.toMatch(MONEY);
      expect(t).not.toMatch(TRADE);
      for (const line of [q.ask, ...q.look]) expect(line.split(/(?<=[.?]) /).every((x) => x.split(" ").length <= 24), line).toBe(true);
    }
    expect([...GOOD_TO_KNOW, ...ELSEWHERE].flat().join(" ")).not.toMatch(MONEY);
  });
});

describe("which tables", () => {
  it("are the ones that say they buy it, then the ones that show it, and it says which", () => {
    expect(ids(busy, old).sort()).toEqual([1, 2]);
    const says = Object.fromEntries(routeFor(busy, { what: "magic", year: "unsure", cases: "no", many: "few", plan: "sell" }, 5).stops.map((s) => [s.table.id, whyAt(s, old)]));
    expect(says).toEqual({ 7: "All 120 cards they have listed here are Magic cards. They have not said if they buy, so ask that first." });
    expect(whyAt(routeFor(busy, old, 5).stops.find((s) => s.table.id === 2)!, old)).toBe("They say that they buy sports cards from before 1980.");
  });
  it("leave out whoever said not today, and whoever buys something else", () => {
    const shut = hallOf(busy.tables.map((t) => (t.id === 1 ? { ...t, full: true } : t)));
    for (let draw = 1; draw < 60; draw++) expect(ids(shut, old, draw)).toEqual([2]);
    expect(page(hallOf([{ ...busy.tables[0], full: true }]), old)).toMatch(/does buy cards like these, but not any more today/);
    expect(page(hallOf([{ ...busy.tables[0], full: true }]), old)).not.toMatch(/Table 1/);
    // Their tables are full of it, and they say that they buy football.
    expect(ids(hallOf([table(1, { baseball: 200 }, { says: { kinds: ["football"] } })]), old)).toEqual([]);
    // Japanese cards only.
    for (const a of every.filter((x) => (x.what === "pokemon" && x.year !== "jp") || x.what === "mix" || x.what === "unsure")) expect(ids(busy, a)).not.toContain(10);
  });
  it("are the ones for Japanese cards when that is what is written on them, with their own words", () => {
    const linh: Answers = { what: "pokemon", year: "jp", cases: "no", many: "few", plan: "sell" }, line = "Japanese Pokemon only: art rares, shinies.";
    const hall = hallOf(busy.tables.map((t) => (t.id === 10 ? { ...t, line } : t))), stops = routeFor(hall, linh, 5).stops;
    expect(stops.map((s) => s.table.id)).toEqual([10]);
    expect(whyAt(stops[0], linh)).toBe(`They say that they buy Japanese Pokémon cards. In their words: “${line}” Ask if they take old ones.`);
    expect(page(hall, linh)).toMatch(/I found a few Japanese Pokémon cards\. .*Do you buy cards like these\?/);
    expect(shown(linh)).toMatch(/Japanese Pokémon cards .*Writing Japanese/);
    // Nobody else is asked anything more, and only Pokemon has the answer.
    for (const a of every) expect(stepsFor(a).length).toBe(stepsFor({ ...a, year: a.year && "old" }).length);
    for (const what of ["sports", "magic", "other", "mix", "unsure"]) expect(choices("year", { what }), what).not.toContain("jp");
  });
  it("name the table for Japanese cards after both true answers: the writing, and the year that is on them too", () => {
    const box = (year: string): Answers => ({ what: "pokemon", year, cases: "no", many: "few", plan: "sell" });
    expect(ids(busy, box("jp"))).toEqual([10]);
    expect(page(busy, box("old"))).toMatch(/If yours have Japanese writing: Table 10 , Booth A10/i);
    for (const year of ["mid", "new", "mixed", "unsure"]) expect(page(busy, box(year)), year).not.toMatch(/Japanese writing/);
    expect(page(hallOf(busy.tables.filter((t) => t.id !== 10)), box("old"))).not.toMatch(/Japanese/);
    expect(page(hallOf(busy.tables.map((t) => (t.id === 10 ? { ...t, full: true } : t))), box("old"))).not.toMatch(/Japanese/);
  });
  it("name somebody else to ask when only one table asks for Japanese cards, and say so when there is nobody", () => {
    const jp: Answers = { what: "pokemon", year: "jp", cases: "no", many: "few", plan: "sell" }, two = page(busy, jp), one = page(hallOf(busy.tables.filter((t) => t.id !== 3)), jp);
    expect(two).toMatch(/For a second opinion, ask Table 3 , Booth A3/i);
    expect(two).toMatch(/Do not sell at the first number\. Ask the second table too/);
    expect(one).not.toMatch(/second opinion|second table/);
    expect(one).toMatch(/Only one table here asks for these\. Do not sell at the first number\./);
    for (const t of [one, two]) expect(t).not.toMatch(/two tables/i);
  });
  it("send cards in hard cases, and nothing else, to a table that takes only those", () => {
    const ball: Answers = { ...old, which: "basketball", year: "new" };
    expect(ids(busy, ball)).toEqual([]);
    const yes: Answers = { ...ball, cases: "yes" }, [stop] = routeFor(busy, yes, 5).stops;
    expect(stop.table.id).toBe(5);
    expect(whyAt(stop, yes)).toMatch(/Only the ones in a hard case/);
  });
  it("count a card without a year as maybe old, and a whole box as a box", () => {
    expect(thingsOf({ ...old, year: "unsure" })[0].kinds).toEqual(["baseball", "sport:old"]);
    expect(thingsOf({ ...old, year: "new" })[0].kinds).toEqual(["baseball"]);
    expect(thingsOf({ ...old, many: "few" })).toHaveLength(1);
    expect(thingsOf({ ...old, cases: "yes", many: "lots" }).map((t) => [t.slab, t.bulk])).toEqual([[false, false], [true, false], [false, true]]);
    expect(new Set(thingsOf({ what: "mix", cases: "yes", many: "box" }).map((t) => t.key)).size).toBe(18);
  });
  it("favour nobody among tables that fit as well: not who joined first, not who lists a few cards more", () => {
    const same = hallOf(Array.from({ length: 10 }, (_, i) => table(i + 1, { baseball: 80 + i * 3 }, { says: { kinds: ["baseball"], line: "" } }))), seen = new Map<number, number>();
    for (let draw = 1; draw <= 999; draw++) for (const id of ids(same, old, draw)) seen.set(id, (seen.get(id) ?? 0) + 1);
    expect(seen.size).toBe(10);
    for (const [id, n] of seen) { expect(n, `table ${id}`).toBeGreaterThan(200); expect(n, `table ${id}`).toBeLessThan(400); }
    // The same phone sees the same tables again, whatever order they come in and when another one leaves.
    const mine = ids(same, old, 77), other = same.tables.find((t) => !mine.includes(t.id))!;
    expect(ids({ ...same, tables: [...same.tables].reverse().filter((t) => t !== other) }, old, 77)).toEqual(mine);
  });
  it("come in walking order: by booth without a map, and the ones that buy late come last", () => {
    const t = [table(1, { magic: 50 }, { booth: "B10" }), table(2, { magic: 50 }, { booth: "B9" }), table(3, { magic: 50 }, { booth: "A1", late: true })];
    expect(ids(hallOf(t), { ...old, what: "magic" })).toEqual([2, 1, 3]);
  });
});

describe("small things that are said", () => {
  it("tells the vendor that old Pokémon cards may be Japanese, which the person has perhaps not seen", () => {
    const title = (a: Answers) => slip(a).title;
    expect(title({ what: "pokemon", year: "old" })).toBe("Old Pokémon cards, maybe Japanese");
    expect([title({ what: "pokemon", year: "jp" }), title({ what: "pokemon", year: "new" }), title({ what: "magic", year: "old" })]).toEqual(["Japanese Pokémon cards", "Pokémon cards", "Old Magic cards"]);
  });
  it("puts kinds into one sentence", () => {
    expect(kindsWord(["baseball"])).toBe("baseball cards");
    expect(kindsWord(["baseball", "football", "sport:old"])).toBe("baseball and football cards, and sports cards from before 1980");
    expect(kindsWord(["pokemon:mid"])).toBe("Pokémon cards from 2003 to 2016");
  });
  it("says how much of the hall it knows, when anybody said how large it is", () => {
    expect(hallWord({ joined: 8, hall: 150 })).toBe("ShowSwap knows 8 of about 150 tables here. If you see cards like yours at another one, ask there too.");
    expect(hallWord({ joined: 8, hall: 0 })).not.toMatch(/\d/);
  });
});

describe("only tables that can buy what was answered", () => {
  const says = (kinds: string[], over: Partial<Buying> = {}) => ({ says: { kinds, ...over } as Partial<Buying> });
  const show = hallOf([table(0, { ufc: 90 }, says(["ufc"])), table(1, { magic: 90 }, says(["magic"])), table(2, { racing: 90 }, says(["racing"])), table(3, { football: 60, basketball: 60 }, says(["football", "basketball"], { form: "raw", bulk: true })), table(4, { basketball: 40 }, says(["basketball"], { form: "slab" })), table(5, { hockey: 90 }, says(["hockey"])), table(6, { baseball: 90, football: 90 }, says(["baseball", "football"]))]);
  const several: Answers = { what: "sports", which: "several", year: "mid", cases: "yes", many: "lots", plan: "sell" };
  it("several sports: none that buys only fights, races or Magic, and one that takes boxes and one that takes hard cases", () => {
    for (const draw of [1, 5, 77, 300]) for (const a of [several, { ...several, which: undefined, what: "mix", year: "mixed" } as Answers]) {
      const got = ids(show, a, draw);
      expect(got.some((id) => id < 3)).toBe(false);
      expect(got).toContain(3); expect(got).toContain(4);
      expect(got.length).toBeLessThanOrEqual(MOST_TABLES);
    }
  });
  it("Magic is asked when nobody buys the rest", () => expect(ids(hallOf([table(1, { magic: 90 }, says(["magic"]))]), { what: "mix", year: "mixed", cases: "no", many: "few", plan: "sell" })).toEqual([1]));
  it("says in plain words who takes only loose cards", () => {
    const at = (id: number, a: Answers) => whyAt(routeFor(show, a, 5).stops.find((s) => s.table.id === id)!, a);
    expect(at(3, several)).toContain("Only loose cards: keep the ones in a hard case for another table.");
    expect(at(3, { ...several, cases: "no" })).not.toContain("hard case");
    expect(at(4, several)).toContain("Only the ones in a hard case");
  });
});
