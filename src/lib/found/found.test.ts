import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Route, Slip } from "@/components/found/Route";
import { SUM } from "@/lib/say/sum";
import { NO_BUYING, type Buying } from "@/lib/sell/kinds";
import { MOST_TABLES, TICKS, choices, drawLot, isGuess, mostFor, nextStep, readPlace, routeFor, stepsFor, thingsOf, ticked, toggled, writePlace, type Answers, type FoundHall, type FoundTable } from "./box";
import { narrowIn } from "./narrow";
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

/** Without the six sentences for when somebody names a sum: those are about money, and a tap away. */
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
  }, 90_000);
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
      expect(got.length).toBeLessThanOrEqual(6);
    }
  });
  it("has a table for every kind that somebody here takes, two where there are two, and six stops at the most", () => {
    for (const a of every) for (const draw of [5, 77]) {
      const { stops, none, more } = round(a, draw), of = ticked(a).filter((t) => !none.some((n) => n.tick === t) && !more.some((m) => m.tick === t && !m.second));
      expect(stops.length).toBeLessThanOrEqual(Math.min(6, Math.max(3, ticked(a).length + 2)));
      if (!isGuess(a) && ticked(a).length > 1) expect(new Set(stops.flatMap((s) => s.bring)), JSON.stringify(a)).toEqual(new Set(of));
      if (more.length) expect(stops.length, JSON.stringify(a)).toBe(mostFor(a));
      // One table, two of them, or the page names the second or says that there is none.
      if (ticked(a).length > 1) for (const t of of) expect(stops.filter((s) => s.bring.includes(t)).length > 1 || more.some((m) => m.tick === t) || stops.some((s) => s.only.some((o) => o.tick === t)), `${t} ${JSON.stringify(a)}`).toBe(true);
    }
    expect([mostFor({ what: "magic" }), mostFor(grace), mostFor({ what: TICKS.join("+") }), mostFor({ what: "baseball+football" })]).toEqual([3, 6, MOST_TABLES, 4]);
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
    expect(at(6, a)).toBe("They say that they buy baseball and football cards. Show them your baseball and football cards. Only one table here says that it buys baseball cards. Do not sell those at the first number.");
    expect(at(7, a)).toMatch(/Show them your Pokémon cards\. Only one table here says that it buys Pokémon cards\./);
    expect(at(4, a)).not.toMatch(/Only one table/);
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
    const wide = hallOf(["baseball", "football", "basketball", "hockey", "soccer", "magic", "pokemon:old"].map((k, i) => table(i + 1, { [k]: 90 }, says([k])))), a: Answers = { ...grace, what: "baseball+football+basketball+hockey+sport+pokemon+magic", many: "few" };
    const { stops, more } = round(a, 5, wide);
    expect([stops.length, more.length]).toEqual([6, 1]);
    expect(page(wide, a)).toMatch(/For your [\wé ]+ cards, ask at Table \d ?, Booth A\d/i);
  });
  it("asks two tables about every kind, those that take several first, and names the second where the round is full", () => {
    const four: Answers = { ...grace, many: "few" }, one = (id: number, ...kinds: string[]) => table(id, Object.fromEntries(kinds.map((k) => [k, 90])), says(kinds));
    const hall = hallOf([one(1, "pokemon:old"), one(2, "pokemon:old"), one(3, "basketball"), one(4, "basketball"), one(5, "football", "baseball"), one(6, "football"), one(7, "football", "baseball"), one(8, "baseball")]);
    for (const draw of DRAWS) {
      const { stops, more } = round(four, draw, hall);
      expect(stops.map((s) => s.table.id).sort()).toEqual([1, 2, 3, 4, 5, 7]);
      expect(more).toEqual([]);
      // In walking order, as ever.
      expect(stops.map((s) => s.table.booth)).toEqual([...stops.map((s) => s.table.booth)].sort());
      expect(ids(hall, { ...four, what: "baseball+football" }, draw)).toEqual(expect.arrayContaining([5, 7]));
    }
    const alone = hallOf([1, 2, 3, 4, 5, 6, 7, 8].map((i) => one(i, ["baseball", "football", "basketball", "pokemon:old"][i % 4])));
    const { stops, more } = round(four, 5, alone);
    expect([stops.length, more.map((m) => m.second), new Set(stops.flatMap((s) => s.bring)).size]).toEqual([6, [true, true], 4]);
    expect(page(alone, four).match(/For a second opinion on your [\wé]+ cards, ask at Table \d ?, Booth A\d/g)).toHaveLength(2);
    expect(page(alone, four)).not.toMatch(/Only one table here/);
  });
  it("says where only one table takes a kind, and what to do then", () => {
    const hall = hallOf([table(1, { football: 90, baseball: 90 }, says(["football", "baseball"])), table(2, { football: 90 }, says(["football"])), table(3, { football: 90 }, says(["football"]))]), a: Answers = { ...grace, what: "baseball+football", many: "few" };
    const why = (h: FoundHall) => whyAt(round(a, 5, h).stops.find((s) => s.table.id === 1)!, a), all = (t: Partial<FoundTable>, over = t.id) => hallOf([...hall.tables.filter((x) => x.id !== over), { ...table(over!, { baseball: 90 }), ...t }]);
    expect(why(hall)).toContain("Only one table here says that it buys baseball cards. Do not sell those at the first number.");
    expect(why(all({ id: 4 }))).not.toMatch(/Only one table|No other table/);
    expect(why(all({ id: 4, full: true }))).toContain("No other table here takes baseball cards any more today.");
    expect(whyAt(round(a, 5, hallOf([table(1, { baseball: 90 }), ...hall.tables.slice(1)])).stops.find((s) => s.table.id === 1)!, a)).toContain("No other table here shows more than a few baseball cards.");
  });
  it("asks a table whose own words make the kind smaller only where nobody else is left, and then shows the words", () => {
    const line = "Women’s basketball. Nobody else asks, so ask me.", keys = ["basketball", "basketball/old", "basketball/mid", "basketball/new"], hers = table(1, { basketball: 90 }, { ...says(["basketball"]), line, narrow: keys });
    const wide = (id: number) => table(id, { basketball: 90 }, says(["basketball"])), ball: Answers = { ...grace, what: "basketball", many: "few" }, words = `In their words: “${line}”`;
    for (const draw of DRAWS) for (const a of [ball, { ...ball, year: "mid" }, { ...ball, year: "old" }]) {
      expect(ids(hallOf([hers, wide(2), wide(3)]), a, draw).sort()).toEqual([2, 3]);
      expect(ids(hallOf([hers, wide(2)]), a, draw).sort()).toEqual([1, 2]);
      expect(ids(hallOf([hers, wide(2), { ...wide(3), full: true }]), { ...a, what: "basketball+football" }, draw).sort()).toEqual([1, 2]);
    }
    // Never more of them than make two: for a box from the nineties not the one that wants 2018 and up.
    const young = table(4, { basketball: 90 }, { ...says(["basketball"]), line: "2018 and up", narrow: ["basketball", "basketball/old", "basketball/mid"] });
    for (const draw of DRAWS) expect([ids(hallOf([hers, wide(2), young]), { ...ball, year: "mid" }, draw).sort(), ids(hallOf([hers, wide(2), young]), ball, draw).sort()]).toEqual([[1, 2], [2, 4]]);
    expect(page(hallOf([hers, wide(2)]), ball)).toContain(words);
    expect(page(hallOf([hers, wide(2), wide(3)]), ball)).not.toContain(words);
    // Only modern: right for new cards.
    const modern = table(1, { basketball: 90 }, { ...says(["basketball"]), line: "2018 and up", narrow: ["basketball", "basketball/old", "basketball/mid"] });
    expect(ids(hallOf([modern, wide(2), wide(3)]), { ...ball, year: "new" }).sort()).toEqual([1, 2, 3]);
    expect(page(hallOf([modern]), { ...ball, year: "new" })).not.toContain("In their words");
    expect(page(hallOf([modern]), { ...ball, year: "mid" })).toContain("In their words: “2018 and up”");
  });
  it("takes Pokémon from before 2000 to a table for old ones, whatever else was answered, and to one for newer ones only when nobody else is there", () => {
    const vault = table(1, { "pokemon:old": 90 }, says(["pokemon:old"])), newer = table(2, { "pokemon:new": 300 }, says(["pokemon:new"])), shows = table(3, { "pokemon:new": 300 }), sport = table(4, { baseball: 90 }, says(["baseball"]));
    for (const draw of DRAWS) for (const year of ["old", "mid"]) for (const plan of ["sell", "know", "unsure"]) for (const cases of ["yes", "no"]) for (const what of ["baseball+pokemon", "unsure"]) {
      const a: Answers = { what, year, cases, many: "few", plan };
      expect(ids(hallOf([vault, newer, shows, sport]), a, draw).sort(), JSON.stringify(a)).toEqual([1, 4]);
      expect(ids(hallOf([newer, sport]), a, draw).sort(), JSON.stringify(a)).toEqual([2, 4]);
      expect(ids(hallOf([{ ...vault, full: true }, newer, sport]), a, draw).sort()).toEqual([2, 4]);
    }
    expect(ids(hallOf([vault, newer, sport]), { ...grace, what: "baseball+pokemon", year: "new", many: "few" }).sort()).toEqual([1, 2, 4]);
  });
  it("asks nobody for newer cards about old ones while another table takes them, and first the one whose words name these years", () => {
    const wide = (id: number, over = {}) => table(id, { football: 90 }, says(["football"], over)), line = (id: number, words: string) => ({ ...table(id, { football: 90 }, says(["football"])), line: words, narrow: narrowIn({ ...NO_BUYING, kinds: ["football"], line: words }) });
    const modern = line(1, "2018 and up"), closet = line(2, "Football before 2000"), a: Answers = { ...grace, what: "football", year: "mid", many: "few" };
    for (const draw of DRAWS) {
      expect(ids(hallOf([modern, wide(3)]), a, draw)).toEqual([3]);
      expect(ids(hallOf([modern]), a, draw)).toEqual([1]);
      expect(ids(hallOf([closet, wide(3), wide(4), wide(5), wide(6)]), a, draw)).toContain(2);
      const both = table(7, { football: 90, baseball: 90 }, says(["football", "baseball"])), hall = hallOf([closet, wide(3, { bulk: true }), wide(4), both, table(8, { baseball: 90 }, says(["baseball"]))]);
      for (const many of ["few", "lots"]) {
        const got = ids(hall, { ...a, what: "baseball+football", many }, draw);
        expect(got).toEqual(expect.arrayContaining([2, 7, 8]));
        expect(got).not.toContain(4);
      }
      // No room for it and two of everything: the second for the game is named below the round.
      const full = hallOf([both, line(2, "Football before 2000"), table(3, { football: 90, basketball: 90 }, says(["football", "basketball"], { bulk: true })), ...["baseball", "basketball", "pokemon:old", "pokemon:old"].map((k, i) => table(20 + i, { [k]: 90 }, says([k])))]);
      const r = routeFor(full, { ...grace, year: "mid" }, draw);
      expect(r.stops.map((s) => s.table.id).filter((id) => id < 22).sort((x, y) => x - y)).toEqual([2, 3, 7, 20, 21]);
      expect(r.more).toMatchObject([{ tick: "pokemon", second: true }]);
    }
  });
  it("reads that in the sentence, and nothing into one that is open", () => {
    const read = (kinds: string[], line: string, names: string[] = []) => narrowIn({ ...NO_BUYING, kinds, line, names }), whole = (k: string) => [k, `${k}/old`, `${k}/mid`, `${k}/new`];
    for (const line of ["Women’s basketball. Nobody else asks, so ask me.", "WNBA only", "Pistons only"]) expect(read(["basketball"], line), line).toEqual(whole("basketball"));
    expect(read(["baseball"], "Detroit baseball, from Kaline to Skubal.")).toEqual(whole("baseball"));
    expect(read(["football"], "Lions, any year, any shape. Other quarterbacks if they are slabbed.", ["Lions"])).toEqual(whole("football"));
    expect(read(["basketball"], "Only Michael Jordan", ["Michael Jordan"])).toEqual(whole("basketball"));
    expect(read(["football"], "Football before 2000")).toEqual(["football", "football/new"]);
    expect(read(["basketball"], "Modern only")).toEqual(["basketball", "basketball/old"]);
    expect(read(["basketball"], "Vintage only")).toEqual(["basketball", "basketball/new"]);
    // "Vintage sports" is tapped, and it is baseball: right for old baseball, not for old football.
    const fifties = read(["sport:old"], "Fifties and sixties baseball. Creases are fine.");
    expect(fifties).toEqual(expect.arrayContaining(["!football", "!hockey"]));
    const corner = table(1, { "sport:old": 90 }, { ...says(["sport:old"]), narrow: fifties }), of = (what: string) => ids(hallOf([corner]), { ...grace, what, year: "old", many: "few" });
    expect([of("baseball"), of("football"), of("football+basketball")]).toEqual([[1], [], []]);
    expect(fifties.some((k) => k.startsWith("baseball"))).toBe(false);
    for (const [kinds, line] of [[["football", "baseball"], "Lions and Tigers first. Rookies and autos of anybody else, I will look."], [["basketball"], "Slabs only. If you have Cade in a 10, come see me."], [["basketball"], "NBA only, no WNBA"], [["basketball"], "Men’s and women’s basketball"], [["baseball"], "Cash only"], [["baseball"], "Any year, any condition"], [["baseball"], ""]] as [string[], string][]) expect(read(kinds, line), line).toEqual([]);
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
  it("has the six sentences behind one line, directly under “At every table”", () => {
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
