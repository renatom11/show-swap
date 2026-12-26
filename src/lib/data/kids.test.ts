import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { TASKS, look, offersOf, type HuntItem } from "@/lib/kids/tasks";
import type { Hunt, Level } from "@/lib/kids/types";
import { sequence } from "@/lib/post-art/pen";
import type { Show, User } from "@/lib/types";
import { POST } from "@/app/api/kids/[slug]/route";
import { addCardsToCase, createShow, getCase, getRegistration, kidsHunt, kidsHuntsPast, kidsState, kindTables, pokemonHunts, registerForShow, saveImport, saveShowMap, setKidsLine, setShowHours, setStatus, tapAway } from ".";
import { freshDb, imported, makeUser } from "./testkit";

// A Saturday, four hours behind UTC.
const T = (clock: string) => new Date(`2030-06-01T${clock}:00-04:00`);
type Said = Parameters<typeof imported>[0];
let organizer: User, show: Show;

function vendor(name: string, booth: string, cards: Said[], kids = "") {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  addCardsToCase(user.id, show.id, saveImport(user.id, "generic", cards.map((c) => imported(c))).cardIds);
  const at = getRegistration(user.id, show.id)!.id;
  if (kids) setKidsLine(user.id, at, kids);
  return { user, at };
}
const pokemon = (...names: string[]): Said[] => names.map((name, i) => ({ name, category: "Pokemon", set_name: "Base Set", card_number: `${i + 1}/102`, year: 1999 + i }));
const sport = (category: string, year: number, ...names: string[]): Said[] => names.map((name, i) => ({ name, category, set_name: "Topps", card_number: `${i + 1}`, year, grader: i % 2 ? "PSA" : "", grade: i % 2 ? "10" : "", variant: "" }));
const smallShow = () => [
  vendor("Theo", "A1", pokemon("Pikachu", "Charizard", "Gengar", "Haunter", "Dragonite", "Pidgey", "Zapdos", "Meowth", "Persian", "Snorlax", "Raichu", "Caterpie", "Metapod"), "Ask me about my first card"),
  vendor("Ana", "A4", pokemon("Eevee", "Vaporeon", "Jolteon", "Growlithe", "Arcanine", "Magikarp", "Gyarados", "Squirtle", "Wartortle", "Clefairy", "Jigglypuff", "Pikachu", "Mewtwo", "Mew")),
  vendor("Lou", "B2", [...sport("Baseball", 1968, "Nolan Ryan", "Al Kaline", "Willie Horton", "Mickey Lolich"), ...pokemon("Bulbasaur", "Ivysaur", "Ekans", "Arbok", "Gastly", "Machop", "Abra", "Onix")]),
];
const withMap = () => {
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
};
const hunt = (level: Level, seed = 1, minutes: 30 | 60 = 30) => kidsHunt(show.id, level, minutes, new Date(), sequence(seed));
/** What is on the tables, in the form that tasks look at. */
const floor = () => getDb().prepare("SELECT sc.id, sc.show_vendor_id AS at, c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.grader, c.grade FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.status = 'available' AND sc.location = 'on_floor'").all() as (HuntItem & { at: number })[];
function fair(h: Hunt) {
  const cards = floor();
  expect(new Set(h.tasks.map((t) => t.key)).size).toBe(h.tasks.length);
  for (const t of h.tasks) {
    const here = cards.filter((c) => c.at === h.stops[t.stop].id), task = TASKS.find((x) => x.key === t.key);
    if (task) expect(here.filter((c) => task.fits(look(c))).length, t.key).toBeGreaterThan(1);
    expect(t.card.name).toBeTruthy();
    expect(t.like.length).toBeGreaterThan(0);
  }
  expect(h.stops.every((_, i) => h.tasks.some((t) => t.stop === i))).toBe(true);
  expect(h.tasks.map((t) => t.stop)).toEqual([...h.tasks.map((t) => t.stop)].sort());
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb();
  organizer = makeUser("Org");
  show = createShow(organizer.id, { name: "Small Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(organizer.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
});
afterEach(() => { vi.useRealTimers(); });

describe("a hunt", () => {
  it("has at least two answers for everything at a small show, for every age and with or without a map", () => {
    smallShow();
    for (const map of [false, true]) {
      if (map) withMap();
      for (const level of [1, 2, 3] as const) for (let seed = 0; seed < 25; seed++) {
        const h = hunt(level, seed, seed % 2 ? 60 : 30)!;
        expect(h, `level ${level}`).not.toBeNull();
        expect(h.tasks.length).toBeGreaterThanOrEqual(5);
        expect(h.tasks.length).toBeLessThanOrEqual(8);
        fair(h);
        expect(h.stops.at(-1)!.name).toBe("Theo");
        expect(Boolean(h.map)).toBe(map);
        if (map) expect(h.stops.every((s) => s.path.length > 0)).toBe(true);
      }
    }
  });
  it("works where there are only sports cards", () => {
    vendor("Lou", "A1", sport("Baseball", 1968, "Nolan Ryan", "Al Kaline", "Willie Horton", "Mickey Lolich", "Norm Cash", "Bill Freehan", "Aurelio Rodriguez", "Hank Aaron"));
    vendor("Max", "A2", [...sport("Football", 2023, "Jahmyr Gibbs", "Sam LaPorta", "Jared Goff", "Jack Campbell", "Brian Branch", "Amon-Ra St. Brown"), ...sport("Hockey", 1990, "Steve Yzerman", "Sergei Fedorov")]);
    vendor("Kim", "B1", [...sport("Basketball", 2021, "Cade Cunningham", "Jaden Ivey", "Jalen Duren", "Ausar Thompson"), ...sport("Baseball", 1990, "Alan Trammell", "Lou Whitaker")]);
    for (const level of [1, 2, 3] as const) for (let seed = 0; seed < 20; seed++) { const h = hunt(level, seed); expect(h, `level ${level}`).not.toBeNull(); fair(h!); }
  });
  it("says no rather than make an unfair one", () => {
    vendor("Lou", "A1", pokemon("Pikachu", "Onix", "Mew"));
    for (const level of [1, 2, 3] as const) expect(hunt(level)).toBeNull();
  });
  it("differs from the one before", () => {
    smallShow();
    for (const level of [1, 2, 3] as const) expect(new Set(Array.from({ length: 12 }, (_, i) => hunt(level, i)!.tasks.map((t) => t.key).join())).size).toBeGreaterThan(6);
  });
  it("asks for a letter now and then, not every time", () => {
    smallShow();
    for (const level of [1, 2, 3] as const) {
      const n = Array.from({ length: 40 }, (_, i) => hunt(level, i)!).filter((h) => h.tasks.some((t) => t.key === "z" || t.key.startsWith("letter"))).length;
      expect(n, `level ${level}`).toBeLessThan(20);
    }
  });
  it("does not lean on a sold, packed or reserved card, and one sale leaves the ones already made with an answer", () => {
    const [theo] = smallShow(), made = Array.from({ length: 20 }, (_, i) => hunt(1, i)!);
    const gone = getCase(theo.at).find((e) => e.name === "Gengar")!;
    setStatus(theo.user.id, gone.show_card_id, "sold");
    const cards = floor();
    for (const h of made) for (const t of h.tasks) {
      const task = TASKS.find((x) => x.key === t.key)!;
      expect(cards.some((c) => c.at === h.stops[t.stop].id && task.fits(look(c)))).toBe(true);
    }
    for (let i = 0; i < 20; i++) { const h = hunt(1, i)!; fair(h); expect(h.tasks.flatMap((t) => t.like)).not.toContain("Gengar"); }
  });
  it("leaves out tables that asked for that, and tables with nobody there", () => {
    const [theo, ana] = smallShow();
    setKidsLine(ana.user.id, ana.at, "-");
    for (let i = 0; i < 10; i++) expect(hunt(1, i)?.stops.map((s) => s.name) ?? []).not.toContain("Ana");
    tapAway(theo.user.id, show.id, { tap: "x", ageMs: 0, op: "away", minutes: 10 });
    expect(kindTables(show)).toEqual([]);
    for (let i = 0; i < 10; i++) expect(hunt(1, i)?.stops.map((s) => s.name) ?? []).not.toContain("Theo");
  });
  it("is made only while the doors are open, on the clock of the hall", () => {
    smallShow();
    for (const [clock, state] of [["08:59", "before"], ["09:01", "open"], ["16:59", "open"], ["17:01", "closed"]] as const) {
      vi.setSystemTime(T(clock));
      expect(kidsState(show).state).toBe(state);
      expect(Boolean(hunt(2))).toBe(state === "open");
    }
    vi.setSystemTime(T("16:30"));
    expect(hunt(2)!.day).toBe("Saturday, June 1, 2030");
    vi.setSystemTime(new Date("2030-06-05T15:00:00Z"));
    expect(kidsState(show).state).toBe("off");
  });
});

describe("a hunt that is mostly Pokémon", () => {
  const theirs = (level: Level, seed: number, minutes: 30 | 60 = 30) => kidsHunt(show.id, level, minutes, new Date(), sequence(seed), true);
  const others = (h: Hunt) => h.tasks.filter((t) => t.card.category !== "Pokemon").length;
  const sports = () => [
    vendor("Max", "A2", [...sport("Football", 2023, "Jahmyr Gibbs", "Sam LaPorta", "Jared Goff", "Jack Campbell", "Brian Branch").map((c) => ({ ...c, variant: "Lions Rookie" })), ...sport("Hockey", 1990, "Steve Yzerman", "Sergei Fedorov", "Brendan Shanahan", "Nicklas Lidstrom")], "Come and say hi"),
    vendor("Kim", "B1", [...sport("Basketball", 2021, "Cade Cunningham", "Jaden Ivey", "Jalen Duren", "Ausar Thompson"), ...sport("Baseball", 1990, "Alan Trammell", "Lou Whitaker", "Jack Morris", "Kirk Gibson")]),
  ];
  it("has only Pokémon while there are enough, for every age, and ends at a table glad to see kids that has some", () => {
    smallShow(); sports(); withMap();
    const more = (i: number, o: Partial<Said>, ...names: string[]) => pokemon(...names).map((c, n) => ({ ...c, card_number: `${100 + 10 * i + n}/102`, ...o }));
    vendor("Zoe", "B4", [...more(1, {}, "Misty's Psyduck", "Brock's Onix", "Team Rocket's Mewtwo"), ...more(2, { grader: "PSA", grade: "10" }, "Rayquaza", "Dratini", "Umbreon"), ...more(3, { variant: "1st Edition Holo" }, "Mew", "Mewtwo", "Espeon"), ...more(4, { grader: "CGC", grade: "4" }, "Charmander", "Growlithe", "Gastly"), ...more(5, { variant: "Holo" }, "M Gengar ex", "Mega Lucario ex")]);
    expect(pokemonHunts(show)).toBe(true);
    for (const level of [1, 2, 3] as const) {
      const all = Array.from({ length: 20 }, (_, i) => theirs(level, i, i % 2 ? 60 : 30)!);
      for (const h of all) {
        fair(h);
        expect(h.tasks.length).toBeGreaterThanOrEqual(5);
        expect(others(h)).toBe(0);
        expect(h.tasks.map((t) => t.key)).not.toEqual(expect.arrayContaining(["before"]));
        expect(h.tasks.map((t) => t.key)).not.toEqual(expect.arrayContaining(["lions"]));
        // Max is glad to see kids too, and has none.
        expect(h.stops.at(-1)!.name).toBe("Theo");
      }
      for (let i = 1; i < all.length; i++) expect(all[i].tasks.map((t) => t.say).join()).not.toBe(all[i - 1].tasks.map((t) => t.say).join());
      expect(new Set(all.map((h) => h.tasks.map((t) => `${t.stop}${t.key}`).join())).size).toBeGreaterThan(14);
    }
  });
  it("lets one other thing in when there are not enough, never two, and none about a team or a time before Pokémon", () => {
    vendor("Ana", "A1", pokemon("Pikachu", "Raichu", "Charizard", "Charmander", "Dragonite", "Dragonair", "Gengar", "Haunter")); vendor("Bo", "A4", pokemon("Eevee", "Vaporeon", "Squirtle", "Wartortle", "Pidgey", "Zapdos", "Caterpie", "Metapod")); sports();
    // Fewer and fewer Pokémon, down to none: a hunt has at most one thing in five that is something else, or there is no hunt.
    let mixed = 0;
    for (const { id } of floor().filter((c) => c.category === "Pokemon").sort((a, b) => a.name.localeCompare(b.name))) {
      for (const level of [1, 2, 3] as const) for (let seed = 0; seed < 8; seed++) {
        const h = theirs(level, seed);
        if (!h) continue;
        expect(h.tasks.length).toBeGreaterThanOrEqual(5);
        expect(others(h)).toBeLessThanOrEqual(1);
        mixed += others(h);
        if (others(h)) expect(h.tasks.some((t) => t.key === "before" || t.key === "lions")).toBe(false);
      }
      getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE id = ?").run(id);
    }
    expect(mixed).toBeGreaterThan(0);
  });
  it("is no choice at a show without Pokémon, where the other one goes on", () => {
    sports();
    expect(pokemonHunts(show)).toBe(false);
    expect(theirs(2, 1)).toBeNull();
    expect(hunt(2)).not.toBeNull();
  });
  it("is no choice before the doors open", () => {
    smallShow();
    vi.setSystemTime(T("08:59"));
    expect(pokemonHunts(show)).toBe(false);
  });
});

describe("the tasks", () => {
  const card = (c: Partial<HuntItem>): HuntItem => ({ id: 1, name: "Pikachu", category: "Pokemon", set_name: "Base Set", card_number: "", year: null, variant: "", grader: "", grade: "", ...c });
  const fits = (key: string, c: Partial<HuntItem>) => TASKS.find((t) => t.key === key)!.fits(look(card(c)));
  it("read a card the way its name and number are printed", () => {
    expect(fits("dragon", { name: "Dark Charizard" })).toBe(true);
    expect(fits("dragon", { name: "Appletun V" })).toBe(false);
    expect(fits("color-blue", { name: "Squirtle", variant: "Shiny" })).toBe(false);
    expect(fits("owner", { name: "Team Rocket's Mewtwo ex" })).toBe(true);
    expect(fits("owner", { name: "Farfetch'd" })).toBe(false);
    expect(fits("secret", { name: "Mew", card_number: "205/165" })).toBe(true);
    expect(fits("secret", { name: "Mew", card_number: "TG05/TG30" })).toBe(false);
    expect(fits("small", { name: "Mew", card_number: "004/102" })).toBe(true);
    expect(fits("ten", { grader: "PSA", grade: "10" })).toBe(true);
    expect(fits("ten", { grader: "", grade: "10" })).toBe(false);
    expect(fits("eevee", { name: "Umbreon VMAX" })).toBe(true);
  });
  it("ask for a birth year only when every year has cards", () => {
    const of = (years: number[]) => offersOf(years.flatMap((year, i) => [card({ id: i * 2, year }), card({ id: i * 2 + 1, year })]), 2030).filter((o) => o.task.key === "born").map((o) => o.task.levels[0]);
    expect(of([2020, 2021, 2022, 2023])).toEqual([2]);
    expect(of([2020, 2021, 2023])).toEqual([]);
  });
  it("all have a line to learn from, and never a price", () => {
    for (const t of TASKS) for (const level of t.levels) {
      const say = typeof t.say === "function" ? t.say(level) : t.say;
      expect(say.length).toBeLessThan(140);
      expect(t.fact.length).toBeGreaterThan(20);
      expect(`${say} ${t.fact}`).not.toMatch(/\$|worth|price|buy|dollar/i);
    }
  });
});

describe("what a table says to kids", () => {
  it("is one of ours or a clean line of their own, by the owner alone", () => {
    const [theo, ana] = smallShow(), say = (s: string) => setKidsLine(theo.user.id, theo.at, s);
    expect(say("Dollar box for kids")).toBe("Dollar box for kids");
    expect(say("  Pick a   sticker\n ")).toBe("Pick a sticker");
    for (const bad of ["Cards for $1", "Kids 50% off", "Call 313 555 0100", "www.cards.example", "me@cards.example", "x".repeat(61)]) expect(() => say(bad), bad).toThrow();
    expect(() => setKidsLine(ana.user.id, theo.at, "Hi")).toThrow();
    expect(kindTables(show).map((t) => t.line)).toEqual(["Pick a sticker"]);
    say("");
    expect(kindTables(show)).toEqual([]);
  });
  it("is counted from three hunts up, for the vendor alone, in one row", () => {
    const [theo, ana] = smallShow();
    hunt(1, 1); hunt(1, 2);
    expect(kidsHuntsPast(theo.user.id, theo.at)).toBeNull();
    hunt(1, 3);
    expect(kidsHuntsPast(theo.user.id, theo.at)).toBe(3);
    expect(kidsHuntsPast(ana.user.id, theo.at)).toBeNull();
    expect(kidsHuntsPast(ana.user.id, ana.at)).toBeNull();
    const rows = getDb().prepare("SELECT * FROM kids_hunts").all() as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0])).toEqual(["show_id", "day", "led"]);
    expect(rows[0].led).toBe(JSON.stringify({ [theo.at]: 3 }));
  });
});

describe("the question from a phone", () => {
  const ask = (body: unknown, site = "https://showswap.test") => POST(new Request(`https://showswap.test/api/kids/${show.slug}`, { method: "POST", headers: { host: "showswap.test", origin: site, "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ slug: show.slug }) });
  it("takes a yes to mostly Pokémon, and gives nothing of it back or away", async () => {
    smallShow();
    const r = await ask({ d: 2, m: 30, p: true }), { hunt: h } = (await r.json()) as { hunt: Hunt };
    expect(h.tasks.every((t) => t.card.category === "Pokemon")).toBe(true);
    expect(Object.keys(h).sort()).toEqual(["day", "easy", "map", "show", "slug", "start", "stops", "tasks", "v"]);
    expect(JSON.stringify(getDb().prepare("SELECT * FROM kids_hunts").all())).not.toMatch(/pok/i);
  });
  it("is two numbers, answered without an account and not repeated in the answer", async () => {
    smallShow();
    const r = await ask({ d: 3, m: 30 }), { hunt: h } = (await r.json()) as { hunt: Hunt };
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(Object.keys(h).sort()).toEqual(["day", "easy", "map", "show", "slug", "start", "stops", "tasks", "v"]);
    expect((await ask({ d: 7, m: 30 })).status).toBe(400);
    expect((await ask({ d: 1, m: 5 })).status).toBe(400);
    expect((await ask({ d: 1, m: 30 }, "https://elsewhere.test")).status).toBe(403);
    vi.setSystemTime(T("20:00"));
    expect((await ask({ d: 1, m: 30 })).status).toBe(409);
  });
});
