// The script of the big board (public/board/board.js) runs in the browsers of televisions for ten hours. What it decides is tested here
// without a screen, and that it is written in what those browsers understand.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { boardPage } from "./page";
import type { Board } from "./types";

const script = readFileSync("public/board/board.js", "utf8"), css = readFileSync("public/board/board.css", "utf8");
type Seen = Board & { lost: boolean; old: boolean };
const box: { board?: { still(b: Board, age: number): Seen; plan(b: Seen, size: { fresh: number; wants: number }): [string, number][]; isNews(b: Board, seen: Record<string, 1>, last: number): boolean; listed(n: number): string; asleep(more: number): number; pause(b: Board | null, age: number, fails: number): number; clock(day: number): string[]; span(ms: number): string[] } } = {};
runInNewContext(script, box);
const { still, plan, isNews, listed, asleep, pause, clock, span } = box.board!;

const MIN = 60_000, NOW = 1_800_000_000_000;
const row = (id: number, ago: number) => ({ id, at: NOW - ago * MIN, time: "1:06 PM", name: "Lugia", set: "", shape: "", booth: "A1", more: 0 });
const base: Board = {
  v: "1", now: NOW, day: 14 * 60 * MIN, state: "open", opens: null, closes: NOW + 200 * MIN, when: "", cards: 100, count: "About 35 tables · 5 on ShowSwap · 100 cards", came: 3, fresh: [row(1, 5), row(2, 80)],
  wants: [{ what: "Mew", people: 3, booths: [], others: 0 }], last: [], lastAll: 0, lastTables: 0, guess: [], map: null, lit: {}, kinds: [{ what: "Magic", n: 20 }, { what: "Hockey", n: 12 }], night: null, word: null, after: { title: "", line: "" },
};
const size = { fresh: 6, wants: 4 };
const scenes = (b: Partial<Board>, age = 0) => [...plan(still({ ...base, ...b }, age), size)].map(([name, page]) => (page ? `${name}${page}` : name));

describe("the scenes", () => {
  it("only what there is something to say in, and what just came out in between", () => {
    expect(scenes({})).toEqual(["fresh", "wants", "fresh", "kinds"]);
    expect(scenes({ fresh: Array.from({ length: 13 }, (_, i) => row(i, 1)) })).toEqual(["fresh", "wants", "fresh1", "kinds", "fresh2"]);
    expect(scenes({ fresh: [], wants: [], kinds: [] })).toEqual(["how"]);
  });
  it("a closed hall says so, and a trade night takes over", () => {
    expect(scenes({ state: "closed", closes: null })).toEqual(["after"]);
    const night = { state: "on" as const, round: 1, rounds: 6, ends: NOW + 5 * MIN, when: "", place: "" };
    expect(scenes({ state: "over", closes: null, night })).toEqual(["night"]);
    expect(scenes({ night })).toContain("night");
  });
  it("counts down in the last hour", () => {
    expect(scenes({ closes: NOW + 90 * MIN })).not.toContain("closing");
    expect(scenes({ closes: NOW + 50 * MIN })).toContain("closing");
    expect(scenes({ closes: NOW + 50 * MIN, last: [{ name: "Mew", set: "", shape: "", booth: "A1" }] })).toContain("last");
  });
  it("before the doors: the countdown, and what is to come", () => expect(scenes({ state: "before", opens: NOW + 30 * MIN, closes: null, fresh: [] })).toEqual(["before", "wants", "kinds"]));
});

it("a hall that is only starting has nothing to count", () => {
  expect(listed(0)).not.toMatch(/\d|already/);
  expect(listed(1)).toContain("One card is");
  expect(listed(1200)).toContain("1,200 cards are");
});

describe("without a network", () => {
  it("a card leaves by the clock", () => {
    expect(still(base, 9 * MIN).fresh).toHaveLength(2);
    expect(still(base, 11 * MIN).fresh.map((r) => r.id)).toEqual([1]);
  });
  it("after a quarter of an hour only what is true at any time", () => {
    expect(scenes({}, 16 * MIN)).toEqual(["kinds", "how"]);
    expect(scenes({}, 61 * MIN)).toEqual(["how"]);
  });
  it("closes and opens by itself", () => {
    expect(scenes({}, 201 * MIN)).toEqual(["after"]);
    expect(scenes({ state: "before", opens: NOW + 30 * MIN, closes: null }, 31 * MIN)).toEqual(["kinds", "how"]);
  });
  it("does not say tomorrow the day after", () => expect(scenes({ state: "closed", closes: null }, 11 * 60 * MIN)).toEqual(["how"]));
  it("asks again, and less and less", () => {
    expect([pause(base, 0, 0), pause(base, 0, 1), pause(base, 0, 2), pause(base, 0, 9)]).toEqual([25_000, 25_000, 50_000, 60_000]);
    expect(pause({ ...base, state: "closed" }, 0, 0)).toBe(3 * MIN);
    expect(pause({ ...base, state: "before", opens: NOW + 80 * MIN }, 0, 0)).toBe(25_000);
  });
});

it("the organizer's word leaves by its end, and after a quarter of an hour without a network, when it can have been taken back", () => {
  const word = { from: "From the organizer, 2:10 PM", text: "The raffle starts at 2:30", until: NOW + 10 * MIN }, long = { ...word, until: NOW + 200 * MIN };
  expect([still({ ...base, word }, 9 * MIN).word, still({ ...base, word }, 10 * MIN).word]).toEqual([word, null]);
  expect([still({ ...base, word: long }, 14 * MIN).word, still({ ...base, word: long }, 16 * MIN).word]).toEqual([long, null]);
  // The doors close in between: it holds on.
  expect(still({ ...base, word: long, closes: NOW + MIN }, 2 * MIN).word).toEqual(long);
  // Two stand: each leaves by its own end.
  const door = { ...word, text: "The side door is closed" };
  expect(still({ ...base, word: { ...long, also: word } }, 9 * MIN).word).toEqual({ ...long, also: word });
  expect([still({ ...base, word: { ...long, also: word } }, 10 * MIN).word, still({ ...base, word: { ...door, also: long } }, 10 * MIN).word]).toEqual([long, long]);
});

describe("what goes on the wall at once", () => {
  it("a card that just came out, once, however often it is taken out and put back", () => {
    const seen: Record<string, 1> = {}, b = (id: number, ago: number, name = "Lugia") => ({ ...base, fresh: [{ ...row(id, ago), name }] });
    expect(isNews(b(1, 1), seen, 0)).toBe(true);
    // The same card with a new number, after it had been gone from the board.
    expect(isNews({ ...base, fresh: [] }, seen, 0)).toBe(false);
    expect(isNews(b(2, 0), seen, 0)).toBe(false);
    expect(isNews(b(3, 40, "Snorlax"), seen, 0)).toBe(false);
  });
  it("not more than once in two minutes, so that no table holds the screen", () => {
    const seen: Record<string, 1> = {};
    expect(isNews({ ...base, fresh: [{ ...row(1, 0), name: "Mew" }] }, seen, NOW - MIN)).toBe(false);
    expect(isNews({ ...base, fresh: [{ ...row(2, 0), name: "Onix" }] }, seen, NOW - 2 * MIN)).toBe(true);
  });
  it("a television that was off knows it, for a night or for a week", () => {
    expect([asleep(900), asleep(-9e9), asleep(8 * 60 * MIN), asleep(8 * 1440 * MIN)]).toEqual([0, 0, 480 * MIN, 3 * 1440 * MIN]);
  });
});

it("tells the time and the time left", () => {
  expect([0, 9 * 60, 13 * 60 + 6].map((m) => clock(m * MIN).join(" "))).toEqual(["12:00 AM", "9:00 AM", "1:06 PM"]);
  expect([3 * 1440 * MIN, 95 * MIN, 42 * MIN, 5 * MIN + 3000, 0].map((x) => span(x).join(" "))).toEqual(["3 days", "1:35 hours", "42 minutes", "5:03 minutes", "0:00 minutes"]);
});

describe("for a television from 2021", () => {
  it("uses nothing newer than Chrome 79", () => {
    const code = script.replace(/\/\/.*$|\/\*\*?[^]*?\*\/|"(?:[^"\\]|\\.)*"/gm, "\"\"");
    expect(code).not.toMatch(/\?\.|\?\?|=>|`|\.at\(|replaceAll|replaceChildren|structuredClone|\b(let|const|class|async|await)\b|#\w+\s*[=;(]/);
    const rules = css.replace(/\/\*[^]*?\*\//g, "");
    expect(rules).not.toMatch(/@layer|@container|@supports|:has\(|:is\(|:where\(|color-mix|oklch|(?<![\w-])inset:|(?<![\w-])aspect-ratio:|(?<![\w-])gap:|clamp\(|\bdvh\b/);
  });
  it("puts text into the page as text only", () => expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacent|document\.write|eval\(/));
});

describe("the document", () => {
  it("has the code, the short address and nothing a name could break out of", () => {
    const page = boardPage({ id: 12, slug: "big-show", name: '<script>alert("x")</script> & Co' }, "https://cards.example", 'b"1');
    expect(page).not.toContain("<script>alert");
    expect(page).toContain("cards.example/p/12");
    expect(page).toContain('data-from="/shows/big-show/board?now"');
    expect(page.match(/<svg/g)).toHaveLength(3);
    expect(boardPage({ id: 1, slug: "x", name: "X" }, null, "1")).not.toContain("The page of X");
  });
});
