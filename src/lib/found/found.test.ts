import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Route, Slip } from "@/components/found/Route";
import { SUM } from "@/lib/say/sum";
import { NO_BUYING, type Buying } from "@/lib/sell/kinds";
import { MOST_TABLES, TICKS, choices, drawLot, isGuess, mostFor, nextStep, readPlace, routeFor, stepsFor, thingsOf, ticked, toggled, writePlace, type Answers, type FoundHall, type FoundTable } from "./box";
import { ELSEWHERE, GOOD_TO_KNOW, askAhead, choiceWords, hallWord, kindsWord, question, slip, whyAt } from "./words";

vi.mock("@/app/shows/[slug]/walk/WalkMap", () => ({ WalkMap: () => null }));

const table = (id: number, kinds: Record<string, number>, over: Partial<Omit<FoundTable, "says">> & { says?: Partial<Buying> } = {}): FoundTable => {
  const total = Object.values(kinds).reduce((a, b) => a + b, 0);
  return { id, name: `Table ${id}`, booth: `A${id}`, full: false, total, slabs: Math.round(total / 5), kinds: Object.entries(kinds), eras: Object.entries(kinds).flatMap(([k, n]): [string, number][] => [[`${k}/old`, n], [`${k}/80s`, n]]), timing: "", late: false, away: null, ...over, says: over.says ? { ...NO_BUYING, ...over.says } : null };
};
const hallOf = (tables: FoundTable[], over: Partial<FoundHall> = {}): FoundHall => ({ id: 7, slug: "s", show: "Hall", wait: "", now: 600, map: null, joined: tables.length, hall: 40, tables, ...over });
const busy = hallOf([
  table(1, { baseball: 90, "sport:old": 60 }, { says: { kinds: ["baseball"] } }), table(2, { "sport:old": 40, football: 40 }, { says: { kinds: ["sport:old"], form: "raw" } }), table(3, { "pokemon:old": 200 }, { says: { kinds: ["pokemon:old", "pokemon:mid"] } }),
  table(4, { "pokemon:new": 300 }), table(5, { basketball: 80 }, { says: { kinds: ["basketball"], form: "slab" } }), table(6, { "pokemon:new": 90, football: 90 }, { says: { kinds: ["pokemon:new", "football"], bulk: true, form: "raw", when: "closing" }, late: true, timing: "Buys in the last hour. Go there later." }),
  table(7, { magic: 120 }), table(8, { hockey: 50 }), table(9, { "one piece": 80 }, { away: { about: "2:15", until: 9e12, minute: 855 } }), table(10, { "pokemon:jp": 80 }, { says: { kinds: ["pokemon:jp"] } }), table(11, { "yu gi oh": 60 }), table(12, { lorcana: 60 }), table(13, { "non sport": 16 }),
]);
/** Every way through the questions from here. */
function all(a: Answers): Answers[] {
  const step = nextStep(a);
  return step ? choices(step, a).flatMap((c) => all({ ...a, [step]: c })) : [a];
}
/** Several kinds in one box: 502 ways to tick, so these stand for them, each with every seventh way through the rest. */
const MIXED = ["baseball+football", "pokemon+magic", "baseball+pokemon", "football+screen", "sport+magic", "hockey+game", "pokemon+game+screen", "baseball+football+basketball+pokemon", "baseball+football+basketball+hockey+sport", TICKS.join("+")];
const every = [...[...TICKS, "unsure"].flatMap((what) => all({ what })), ...MIXED.flatMap((what) => all({ what }).filter((_, i) => i % 7 === 3))], text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "’").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const html = (hall: FoundHall, a: Answers) => renderToStaticMarkup(createElement(Route, { hall, a, draw: 5, onShow: () => {} }));
const page = (hall: FoundHall, a: Answers) => text(renderToStaticMarkup(createElement(Route, { hall, a, draw: 5, onShow: () => {} }))), shown = (a: Answers) => text(renderToStaticMarkup(createElement(Slip, { a, onClose: () => {} })));
const ids = (hall: FoundHall, a: Answers, draw = 5) => routeFor(hall, a, draw).stops.map((s) => s.table.id);
const old: Answers = { what: "baseball", year: "old", cases: "no", many: "box", plan: "sell" };

/** What must never be here: what cards may bring, and hopes. */
const MONEY = /[$€£%]|\b(price|prices|priced|value|values|valuable|valued|worth|worthless|money|dollars?|cash|expensive|cheap|fortune|treasure|jackpot|lucky|rare|invest\w*|offers?|appraisal|profit)\b/i;
/** Words of the trade. */
const TRADE = /\b(slabs?|slabbed|raw|graded|grading|grades?|vintage|wotc|bulk|holos?|holographic|foils?|rookies?|rc|autos?|psa|bgs|cgc|sgc|tcg|mint|nm|commons?|variants?|parallels?|inserts?|singles|wax|lots?|toploaders?|penny|one-touch|comps?|dealers?|vendors?|binders?|era|condition|sealed|non-sport)\b/i;

/** Without the four sentences for when somebody names a sum: those are about money, and a tap away. */
const bare = (t: string) => SUM.reduce((x, line) => x.replace(line, ""), t);

describe("the questions", () => {
  it("are five or six, each with a way out, and none but the one to tick has more than six answers", () => {
    expect(every.length).toBeGreaterThan(1500);
    for (const a of every) {
      const steps = stepsFor(a);
      expect(steps.length).toBeLessThanOrEqual(6);
      for (const s of steps) {
        const c = choices(s, a);
        expect(c).toContain("unsure");
        expect(c.length).toBeLessThanOrEqual(s === "what" ? 10 : 6);
        expect(new Set(c.map((k) => choiceWords(s, k, a).label)).size).toBe(c.length);
      }
    }
  });
  it("do not ask for the year where it says nothing", () => {
    expect(stepsFor({ what: "game", which: "yugioh" })).not.toContain("year");
    expect(stepsFor({ what: "screen" })).toContain("year");
    expect(stepsFor({ what: "pokemon+game", which: "yugioh" })).toContain("year");
  });
  it("ask somebody with sports cards one thing fewer than before, and nobody which sport", () => {
    expect(stepsFor({ what: "baseball+football" })).toEqual(["what", "year", "cases", "many", "plan"]);
    expect(stepsFor({ what: "pokemon" })).toEqual(["what", "year", "cases", "many", "plan"]);
  });
  it("are ticked in one order whatever was tapped first, and “I’m not sure” stands alone", () => {
    expect(["pokemon", "baseball", "sport"].reduce<string[]>(toggled, [])).toEqual(["baseball", "sport", "pokemon"]);
    expect(toggled(["baseball", "pokemon"], "baseball")).toEqual(["pokemon"]);
    expect(toggled(["baseball", "pokemon"], "unsure")).toEqual(["unsure"]);
    expect(toggled(["unsure"], "magic")).toEqual(["magic"]);
    expect(toggled(["unsure"], "unsure")).toEqual([]);
  });
  it("keep the ticks in the address, for “Back” and a reload", () => {
    const at = { answers: {}, draw: 412, show: false, ticks: ["baseball", "pokemon"] };
    expect(writePlace(at)).toBe("#412/~baseball+pokemon");
    expect(readPlace("#412/~baseball+pokemon")).toEqual(at);
    for (const bad of ["#412/~", "#412/~x", "#412/~pokemon+baseball", "#412/~unsure+magic"]) expect(readPlace(bad), bad).toEqual({ answers: {}, draw: 412, show: false });
  });
  it("live in the address, and whatever does not fit there is not believed", () => {
    for (const a of every) expect(readPlace(writePlace({ answers: a, draw: 412, show: true }))).toEqual({ answers: a, draw: 412, show: true });
    expect(readPlace("#412/baseball+football/old/show").answers).toEqual({ what: "baseball+football", year: "old" });
    for (const bad of ["", "#", "#cards-title", "#0/baseball", "#4120/baseball", "#baseball"]) expect(readPlace(bad), bad).toEqual({ answers: {}, draw: 0, show: false });
    for (const bad of ["#7/sports/baseball/old", "#7/football+baseball/old", "#7/baseball+baseball", "#7/unsure+magic", "#7/baseball+"]) expect(readPlace(bad), bad).toEqual({ answers: {}, draw: 7, show: false });
    expect(readPlace("#7/<b>/x")).toEqual({ answers: {}, draw: 7, show: false });
    expect(writePlace({ answers: {}, draw: 0, show: false })).toBe("");
    for (let i = 0; i < 200; i++) expect(readPlace(`#${drawLot()}`).draw).toBeGreaterThan(0);
  });
});

describe("every combination of answers", () => {
  const halls: [string, FoundHall][] = [["a full hall", busy], ["nobody who buys such cards", hallOf([table(1, { soccer: 2 })])], ["nobody at all", hallOf([], { hall: 0 })], ["nobody who buys any more today", hallOf(busy.tables.map((t) => ({ ...t, full: true })))]];
  it.each(halls)("gives a page with sense in it: %s", (_, hall) => {
    for (const a of every) {
      const t = bare(page(hall, a)), at = JSON.stringify(a), stops = routeFor(hall, a, 5).stops;
      expect(t.length, at).toBeGreaterThan(300);
      expect(t, at).not.toMatch(/undefined|null|NaN|\[object/);
      expect(t, at).not.toMatch(MONEY);
      expect(t.replace(/Table \d+/g, ""), at).not.toMatch(TRADE);
      expect(t, at).toMatch(/Do not clean, wipe or press/);
      if (stops.length) for (const w of [/Nobody has to sell today/, stops.length > 1 ? /Ask at two tables/ : /Do not sell at the first number/, /You could say: “Hello\./, /Hold them by the edges/]) expect(t, at).toMatch(w);
      else for (const w of [/No table here stands out/, /Ask at the entrance/, /There is no hurry/]) expect(t, at).toMatch(w);
      if (stops.length === 1) expect(t, at).not.toMatch(/two tables/i);
      expect(stops.length, at).toBeLessThanOrEqual(mostFor(a));
      // The one table for basketball takes nothing but hard cases, and nobody here has other sports.
      if (hall === busy && ((a.what !== "basketball" && a.what !== "sport") || a.year === "mixed")) expect(stops.length, at).toBeGreaterThan(0);
    }
  });
  it("gives a page for the table that says what was answered, and no more", () => {
    for (const a of every) {
      const t = shown(a), at = JSON.stringify(a);
      for (const no of [MONEY, TRADE, /undefined/, /Table \d/]) for (const x of [t, askAhead(a, "Hall")]) expect(x, at).not.toMatch(no);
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
    for (const a of every.filter((x) => x.year !== "jp" && (isGuess(x) || ticked(x).includes("pokemon")))) expect(ids(busy, a)).not.toContain(10);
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
    for (const what of ["baseball", "magic", "game", "pokemon+magic", "unsure"]) expect(choices("year", { what }), what).not.toContain("jp");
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
    const ball: Answers = { ...old, what: "basketball", year: "new" };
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
    expect(new Set(thingsOf({ what: "baseball+football+basketball+hockey+pokemon+magic", cases: "yes", many: "box" }).map((t) => t.key)).size).toBe(18);
    expect(new Set(thingsOf({ what: "unsure", cases: "yes", many: "box" }).map((t) => t.key)).size).toBe(18);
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

/** What these answers led to while one kind was all somebody could say. */
const POKEMON_BEFORE = [[3], [3], [4,6], [3,4,6], [3,4,6]];

describe("a box with several kinds in it", () => {
  const says = (kinds: string[], over: Partial<Buying> = {}) => ({ says: { kinds, ...over } as Partial<Buying> }), DRAWS = [1, 5, 77, 300, 999];
  const show = hallOf([
    table(1, { ufc: 90 }, says(["ufc"])), table(2, { magic: 90 }, says(["magic"])), table(3, { racing: 90 }, says(["racing"])), table(4, { football: 60, basketball: 60 }, says(["football", "basketball"], { form: "raw", bulk: true })),
    table(5, { basketball: 40 }, says(["basketball"], { form: "slab" })), table(6, { baseball: 90, football: 90 }, says(["baseball", "football"])), table(7, { "pokemon:old": 90 }, says(["pokemon:old", "pokemon:mid"])), table(8, { soccer: 90 }, says(["soccer"])), table(9, { wrestling: 90 }, says(["wrestling"])),
  ]);
  const grace: Answers = { what: "baseball+football+basketball+pokemon", year: "mixed", cases: "no", many: "lots", plan: "sell" };
  const round = (a: Answers, draw = 5, hall = show) => routeFor(hall, a, draw), at = (id: number, a: Answers) => whyAt(round(a).stops.find((s) => s.table.id === id)!, a);

  it("goes to no table that buys none of it, and with more than a shoebox to one that takes whole boxes", () => {
    for (const draw of DRAWS) for (const cases of ["no", "yes"]) {
      const got = ids(show, { ...grace, cases }, draw);
      expect(got.filter((id) => [1, 2, 3, 8, 9].includes(id))).toEqual([]);
      expect(got).toContain(4);
      expect(got).toContain(7);
      if (cases === "yes") expect(got).toContain(5);
      expect(got.length).toBeLessThanOrEqual(4);
    }
  });
  it("has a table for every kind that somebody here takes, three to five of them", () => {
    for (const a of every) for (const draw of [5, 77]) {
      const { stops, none, more } = round(a, draw), of = ticked(a).filter((t) => !none.some((n) => n.tick === t) && !more.some((m) => m.tick === t));
      expect(stops.length).toBeLessThanOrEqual(Math.min(5, Math.max(3, ticked(a).length)));
      if (!isGuess(a) && ticked(a).length > 1) expect(new Set(stops.flatMap((s) => s.bring)), JSON.stringify(a)).toEqual(new Set(of));
      if (more.length) expect(stops.length, JSON.stringify(a)).toBe(mostFor(a));
    }
    expect([mostFor({ what: "magic" }), mostFor(grace), mostFor({ what: TICKS.join("+") })]).toEqual([3, 4, MOST_TABLES]);
  });
  it("throws no table out because of the year, when there are all sorts of years", () => {
    const reach = (year: string) => new Set(DRAWS.flatMap((draw) => TICKS.filter((t) => t !== "game").flatMap((what) => [show, busy].flatMap((h, i) => ids(h, { ...grace, what, year }, draw).map((id) => `${i}/${what}/${id}`)))));
    const all = reach("mixed");
    for (const year of ["old", "mid", "new"]) expect([...reach(year)].filter((x) => !all.has(x)), year).toEqual([]);
  });
  it("gives wrestling, racing, soccer and UFC their tables", () => {
    const got = new Set(DRAWS.flatMap((draw) => ids(show, { ...grace, what: "sport", many: "few" }, draw)));
    expect([...got].sort()).toEqual([1, 3, 8, 9]);
  });
  it("says at each table which part is for it, and names the kinds in the sentence", () => {
    const a: Answers = { ...grace, what: "baseball+football+pokemon", many: "box" };
    expect(at(6, a)).toBe("They say that they buy baseball and football cards. Show them your baseball and football cards.");
    expect(at(7, a)).toMatch(/Show them your Pokémon cards\.$/);
    expect(page(show, a)).toContain("“Hello. I found a box of baseball, football and Pokémon cards. I am asking at a few tables today. Do you buy cards like these?”");
    expect(page(show, { ...grace, what: TICKS.join("+"), which: "none" })).toMatch(/I found a box of cards of many kinds\. Some are [^.]* cards\./);
    // One kind in the box: nothing more to say.
    expect(page(show, { ...grace, what: "baseball" })).not.toMatch(/Show them your/);
  });
  it("says so when nobody here buys a kind, and when somebody does but no more today", () => {
    const a: Answers = { ...grace, what: "baseball+hockey" };
    expect(page(show, a)).toContain("No table on ShowSwap here says that it buys hockey cards. Ask at any table that has some.");
    expect(page(show, grace)).not.toMatch(/No table on ShowSwap here says/);
    const full = hallOf([...show.tables, table(10, { hockey: 80 }, { ...says(["hockey"]), full: true })]);
    expect(page(full, a)).toContain("A table here buys hockey cards, but not any more today.");
    expect(page(full, a)).not.toMatch(/No table on ShowSwap here/);
  });
  it("names the table for a kind that found no room on the round", () => {
    const wide = hallOf(["baseball", "football", "basketball", "hockey", "soccer", "magic"].map((k, i) => table(i + 1, { [k]: 90 }, says([k])))), a: Answers = { ...grace, what: "baseball+football+basketball+hockey+sport+magic", many: "few" };
    const { stops, more } = round(a, 5, wide);
    expect([stops.length, more.length]).toEqual([5, 1]);
    expect(page(wide, a)).toMatch(/For your [\w ]+ cards, ask at Table \d ?, Booth A\d/i);
  });
  it("leaves the tables for Pokémon alone as they were", () => {
    const now = ["old", "mid", "new", "mixed", "unsure"].map((year) => ids(busy, { what: "pokemon", year, cases: "no", many: "few", plan: "sell" }));
    expect(now).toEqual(POKEMON_BEFORE);
  });
  it("says in plain words who takes only loose cards", () => {
    const a: Answers = { ...grace, cases: "yes" };
    expect(at(4, a)).toContain("Only loose cards: keep the ones in a hard case for another table.");
    expect(at(4, grace)).not.toContain("hard case");
    expect(at(5, a)).toContain("Only the ones in a hard case");
  });
});

describe("when a sum is named, and before they go", () => {
  it("has the four sentences behind one line, directly under “At every table”", () => {
    const h = html(busy, old), fold = /<details([^>]*)data-sum[^>]*>([^]*?)<\/details>/.exec(h)!;
    expect(fold[1]).not.toMatch(/open/);
    for (const line of SUM) expect(text(fold[2])).toContain(line);
    expect(h.slice(h.indexOf("At every table"), h.indexOf("data-sum"))).not.toMatch(/<section|<h2/);
    // Nothing to write a sum into, and nothing that judges one.
    expect(h).not.toMatch(/<(input|textarea|select)/);
  });
  it("tells whoever has one in a hard case where to look, and nobody else", () => {
    expect(html(busy, { ...old, cases: "yes" })).toContain('href="/shows/s?q=what+is+a+card+worth"');
    expect(page(busy, { ...old, cases: "yes" })).toMatch(/Before you walk .*Cards in a hard case: look up what the same card with the same number sold for\. .*Then go here/);
    expect(html(busy, old)).not.toContain("card+worth");
  });
  it("leads from a table to its page, and to a message only where one is taken", () => {
    const hall = hallOf(busy.tables.map((t) => (t.id === 1 ? { ...t, to: 41 } : t))), h = html(hall, old);
    expect(h).toContain('href="/shows/s/vendors/1"');
    expect(h).toContain('href="/shows/s/vendors/2"');
    expect(h.match(/Ask them before you go/g)).toHaveLength(1);
    expect(h).toContain('href="/inbox/new?vendor=41&amp;show=7&amp;ask=box"');
  });
  it("writes the message with the kinds and the rough number, and no figure asked for", () => {
    expect(askAhead({ what: "baseball+football", year: "old", cases: "yes", many: "box", plan: "sell" }, "Motor City")).toBe("Hello. I found old baseball and football cards, up to a full shoebox. Some are in a hard case with a label. Would you look at them if I bring them to your table at Motor City?");
    expect(askAhead({ what: "unsure", cases: "no", many: "unsure", plan: "know" }, "Motor City")).toBe("Hello. I found cards. Could you tell me what they are if I bring them to your table at Motor City? I am not selling yet.");
  });
});
