// A whole hunt, stop by stop, with everybody opening every page in between: whose table it is may only change when something happened.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addManyToWalk, addMissingList, addToWalk, answerHunt, createShow, createWant, finishStop, getCase, getHunt, getRegistration, getWalk, goMyself, huntOnWalk, joinHunt, leaveHunt,
  registerForShow, reopenStop, replyHunt, requestReservation, saveImport, saveShowMap, startHunt, tapAway, tickSlot, walkOverview, rememberWalk, updateSet, type Says,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit";
let show: Show, jin: User, mia: User, leo: User, clock: Date;
const tables = new Map<string, { at: number; user: User; id: Record<string, number> }>();
const pass = (minutes: number) => { clock = new Date(clock.getTime() + minutes * 60_000); vi.setSystemTime(clock); };

function hall(hour: string) {
  clock = new Date(`${showToday(ZONE)}T${hour}:00Z`);
  vi.useFakeTimers({ now: clock, toFake: ["Date"] });
  freshDb();
  tables.clear();
  const org = makeUser("Org");
  jin = makeUser("Jin"); mia = makeUser("Mia"); leo = makeUser("Leo");
  show = createShow(org.id, { name: "Big Show", starts_on: showToday(ZONE), ends_on: showToday(ZONE), timezone: ZONE });
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(org.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
}
/** A table with cards of the set 151, by number. */
function table(booth: string, slots: string[], ...more: string[]) {
  const user = makeUser(`Vendor ${booth}`);
  registerForShow(user.id, show.id, booth);
  for (const n of slots) addCardsToCase(user.id, show.id, saveImport(user.id, "generic", [imported({ name: `Card ${n}`, set_name: "151", card_number: `${n}/165`, dedupe_key: `${booth}-${n}` })]).cardIds, "on_floor");
  for (const name of more) addCardsToCase(user.id, show.id, saveImport(user.id, "generic", [imported({ name })]).cardIds, "on_floor");
  getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(user.id);
  const reg = getRegistration(user.id, show.id)!;
  tables.set(booth, { at: reg.id, user, id: Object.fromEntries(getCase(reg.id).map((e) => [e.name.replace("Card ", ""), e.show_card_id])) });
}
/** Jin builds 151 and has put what is here on the walk, as "Finish my set" does. */
function builds(numbers: string) {
  const set = addMissingList(jin.id, { name: "151", numbers });
  const cards = [...tables.values()].flatMap((t) => Object.values(t.id));
  addManyToWalk(jin.id, show.id, cards, clock);
  return set.id;
}
function together(set: number, ...friends: User[]) {
  startHunt(jin.id, show.id, { name: "Jin", wants: [], sets: { [set]: "all" } }, clock);
  const code = getHunt(jin.id, show.id, clock)!.code!;
  for (const f of friends) joinHunt(f.id, show.id, code, { name: f.name, wants: (getDb().prepare("SELECT id FROM wants WHERE user_id = ?").all(f.id) as { id: number }[]).map((w) => w.id) }, clock);
}
const walkOf = (u: User) => getWalk(u.id, show.id, clock).stops;
const booths = (u: User) => walkOf(u).map((s) => s.booth);
const nextOf = (u: User) => (getDb().prepare("SELECT next_vendor AS v FROM walks WHERE user_id = ? AND show_id = ?").get(u.id, show.id) as { v: number | null } | undefined)?.v ?? null;
const plan = () => (getDb().prepare("SELECT plan FROM hunt_groups").get() as { plan: string }).plan;

/** Everybody opens every page, in every order, and again some minutes later. Gives whose stops are where. */
function look(people: User[]): Record<string, string[]> {
  const way = new Map(people.map((u) => [u.id, nextOf(u)]));
  let first: Record<string, string[]> | null = null, kept = "";
  for (const order of [people, [...people].reverse(), people]) {
    for (const u of order) { getHunt(u.id, show.id, clock); huntOnWalk(u.id, show.id, clock); getWalk(u.id, show.id, clock); getHunt(u.id, show.id, clock); }
    const now = Object.fromEntries(people.map((u) => [u.name, booths(u)]));
    first ??= now; kept ||= plan();
    // Opening a page changes nothing.
    expect(now).toEqual(first);
    expect(plan()).toBe(kept);
    pass(1);
  }
  const all = [...new Set(Object.values(first!).flat())];
  // What is on a walk for its owner alone is on no other phone, and in no number there.
  const own = people.reduce((n, u) => n + getHunt(u.id, show.id, clock)!.count.only, 0);
  for (const u of people) {
    const mine = first![u.name], count = getHunt(u.id, show.id, clock)!.count;
    // Whoever is on the way to a table keeps it, and it is still their first.
    const next = way.get(u.id);
    if (next) expect([...tables].find(([, t]) => t.at === next)![0], `${u.name} is on the way`).toBe(mine[0]);
    // The page and the walks say the same.
    expect([u.name, count.mine + count.only, count.all]).toEqual([u.name, mine.length, all.length - own]);
    // Nobody stands there while somebody has a table to spare that they could take.
    const spare = people.filter((o) => o !== u).flatMap((o) => (first![o.name].length > 1 ? first![o.name].slice(1) : []));
    if (!mine.length) expect(spare, `${u.name} has nothing`).toEqual([]);
  }
  expect(Object.values(first!).flat()).toHaveLength(all.length);
  return first!;
}
/** "Done here" at the first stop, with an answer about each friend's card or none. */
function done(u: User, says: Says | null): string {
  const [stop] = walkOf(u);
  if (says) for (const i of stop.items) if (i.friends && !i.friends.says) answerHunt(u.id, show.id, i.cards[0].show_card_id, says, clock);
  finishStop(u.id, show.id, stop.show_vendor_id, clock);
  pass(4);
  return stop.booth;
}

afterEach(() => { vi.useRealTimers(); });

for (const hour of ["13:05", "16:00", "18:20", "21:40"]) {
  describe(`at ${hour} UTC`, () => {
    beforeEach(() => hall(hour));

    for (const says of ["good", "poor", "gone", null] as const) {
      it(`Jin and Mia: a stop done with ${says ?? "nothing said"}, and both look at their phones`, () => {
        for (const [b, n] of [["B11", ["9", "173"]], ["A8", ["169", "173"]], ["E4", ["6", "205"]], ["C2", ["200", "9", "150"]]] as const) table(b, [...n]);
        together(builds("6, 9, 150, 169, 173, 200, 205"), mia);
        const start = look([jin, mia]);
        expect([start.Jin.length, start.Mia.length]).toEqual([2, 2]);
        const been = done(mia, says), then = look([jin, mia]);
        expect(then.Jin).not.toContain(been);
        expect(then.Jin).toEqual(start.Jin);
        expect(then.Mia).toEqual(start.Mia.filter((b) => b !== been));
        // To the end.
        const seen = [been];
        for (let i = 0; i < 8; i++) {
          const u = i % 2 ? mia : jin;
          if (!booths(u).length) continue;
          seen.push(done(u, says));
          const now = look([jin, mia]);
          for (const b of seen) expect(Object.values(now).flat()).not.toContain(b);
        }
        expect(seen.sort()).toEqual(["A8", "B11", "C2", "E4"]);
        expect(getHunt(jin.id, show.id, clock)!.count).toEqual({ all: 0, mine: 0, alone: 0, only: 0 });
      });
    }

    it("three of them, with wants of their own, a vendor who steps away and somebody who falls behind", () => {
      const numbers = ["6", "9", "150", "151", "169", "173", "182", "186", "198", "200", "205"];
      ["A1", "A8", "B11", "C2", "C9", "D3", "D12", "E4", "E9", "F2", "F10"].forEach((b, i) => table(b, [numbers[i], numbers[(i + 4) % 11]], ...(i % 5 ? [] : ["Umbreon"])));
      const set = builds(numbers.join(", "));
      createWant(leo.id, { query: "umbreon" });
      together(set, mia, leo);
      const people = [jin, mia, leo], start = look(people), seen: string[] = [];
      expect(Object.values(start).map((l) => l.length).sort()).toEqual([3, 4, 4]);
      for (let i = 0; i < 40; i++) {
        const u = people[(i * 2) % 3];
        // Mia stays at one table for long, and a vendor nobody is walking to goes for a coffee.
        if (i > 6 && i < 12 && u === mia) continue;
        if (i === 4) {
          const far = [...tables].find(([b, t]) => walkOf(jin).at(-1)!.booth === b && ![jin, mia, leo].some((p) => nextOf(p) === t.at));
          if (far) tapAway(far[1].user.id, show.id, { op: "away", minutes: 20, tap: "tap-number-1", ageMs: 0 }, clock);
        }
        if (!booths(u).length) continue;
        seen.push(done(u, (["good", null, "poor", "gone"] as const)[i % 4]));
        for (const f of getHunt(jin.id, show.id, clock)!.waiting) replyHunt(jin.id, show.id, f.entry.show_card_id, "pass", clock);
        const now = Object.values(look(people)).flat();
        for (const b of seen) expect(now).not.toContain(b);
      }
      expect(seen.sort()).toEqual([...tables.keys()].sort());
    });
  });
}

describe("on the way", () => {
  beforeEach(() => {
    hall("16:00");
    for (const [b, n] of [["B11", ["9", "173"]], ["A8", ["169", "173"]], ["E4", ["6", "205"]], ["C2", ["200", "9", "150"]]] as const) table(b, [...n]);
    together(builds("6, 9, 150, 169, 173, 200, 205"), mia);
    look([jin, mia]);
    done(mia, "good");
  });
  it("a friend keeps the table also when the owner has to go there too, and then both go", () => {
    const next = nextOf(mia)!, [booth, t] = [...tables].find(([, x]) => x.at === next)!, [card, other] = Object.values(t.id);
    requestReservation(jin.id, card);
    for (const u of [jin, mia, jin]) { getHunt(u.id, show.id, clock); getWalk(u.id, show.id, clock); }
    expect([booths(mia)[0], booths(jin).includes(booth)]).toEqual([booth, true]);
    expect(walkOf(mia)[0].items.map((i) => i.cards[0].show_card_id)).toContain(other);
    goMyself(jin.id, show.id, next, true, clock);
    expect(booths(mia)[0]).toBe(booth);
    for (const u of [jin, mia]) expect(getHunt(u.id, show.id, clock)!.count).toMatchObject({ mine: booths(u).length, only: 0 });
    expect(huntOnWalk(mia.id, show.id, clock)!.news).toBeNull();
  });
  it("what a friend found is a stop once they say they are coming, until they were there", () => {
    const [found] = getHunt(jin.id, show.id, clock)!.waiting, booth = found.entry.booth!;
    expect(booths(jin)).not.toContain(booth);
    replyHunt(jin.id, show.id, found.entry.show_card_id, "coming", clock);
    expect(booths(jin)).toContain(booth);
    look([jin, mia]);
    finishStop(jin.id, show.id, found.entry.show_vendor_id, clock);
    expect(Object.values(look([jin, mia])).flat()).not.toContain(booth);
  });
  it("taken back, the stop is the friend's again, and leaving gives the owner everything", () => {
    const back = getWalk(mia.id, show.id, clock).done[0];
    reopenStop(mia.id, show.id, back.show_vendor_id, clock);
    look([jin, mia]);
    leaveHunt(mia.id, show.id);
    expect(booths(jin).sort()).toEqual(["A8", "B11", "C2", "E4"]);
  });
});

describe("a card they have now", () => {
  /** Jin gets one like it from somebody in the hall, and pastes it into My cards. */
  const paste = (n: string, more: object = {}) => { pass(1); saveImport(jin.id, "generic", [imported({ name: `Card ${n}`, set_name: "151", card_number: `${n}/165`, dedupe_key: `own-${n}`, ...more })]); };
  /** Two more tables with a card that has a name to look for. */
  const named = () => {
    for (const [b, name, n] of [["F2", "Umbreon", "200"], ["F10", "Lugia", "205"]]) {
      table(b, []);
      addCardsToCase(tables.get(b)!.user.id, show.id, saveImport(tables.get(b)!.user.id, "generic", [imported({ name, set_name: "151", card_number: `${n}/165` })]).cardIds, "on_floor");
    }
  };
  const cardsOf = (u: User) => walkOf(u).flatMap((s) => s.items.map((i) => i.cards[0].name));
  beforeEach(() => {
    hall("16:00");
    for (const [b, n] of [["B11", ["9", "173"]], ["A8", ["169", "173"]], ["E4", ["6", "205"]], ["C2", ["200", "9", "150"]]] as const) table(b, [...n]);
  });
  it.each([1, 0])("leaves the walk, and a friend's table stays the friend's on both phones, before and after they were there (hole %i)", (hole) => {
    together(builds("6, 9, 150, 169, 173, 200, 205"), leo);
    // 0: put on the walk before that was written down.
    getDb().prepare("UPDATE walk_cards SET hole = ?").run(hole);
    look([jin, leo]);
    done(leo, "poor");
    const [heads] = booths(leo), id = tables.get(heads)!, n = Object.keys(id.id)[0];
    expect(nextOf(leo)).toBe(id.at);
    paste(n, { variant: "Reverse Holo" });
    const now = look([jin, leo]);
    expect(now.Leo[0]).toBe(heads);
    expect(now.Jin).not.toContain(heads);
    for (const u of [jin, leo]) expect(cardsOf(u)).not.toContain(`Card ${n}`);
    done(leo, null);
    expect(look([jin, leo]).Jin).not.toContain(heads);
    // Every number one after the other, wherever it is.
    for (const x of ["6", "9", "150", "169", "173", "200", "205"].filter((o) => o !== n)) {
      const before = booths(jin);
      paste(x);
      expect(before).toEqual(expect.arrayContaining(booths(jin)));
      for (const u of [jin, leo]) expect(cardsOf(u)).not.toContain(`Card ${x}`);
    }
    expect([booths(jin), booths(leo)]).toEqual([[], []]);
  });
  it("leaves it without a group too, however it came there, and is not told as gone", () => {
    named();
    createWant(jin.id, { query: "umbreon" });
    addManyToWalk(jin.id, show.id, [tables.get("E4")!.id["6"], tables.get("E4")!.id["205"]], clock);
    expect(cardsOf(jin).sort()).toEqual(["Card 205", "Card 6", "Umbreon"]);
    rememberWalk(jin.id, show.id, clock);
    paste("200"); paste("6", { variant: "Reverse Holo" });
    // The 6 is another printing than the one on the walk.
    expect(cardsOf(jin).sort()).toEqual(["Card 205", "Card 6"]);
    paste("6", { dedupe_key: "own-6-plain" });
    expect(cardsOf(jin)).toEqual(["Card 205"]);
    expect(getWalk(jin.id, show.id, clock).gone).toEqual([]);
    expect(walkOverview(jin.id, show.id, clock).cards).toEqual({ [tables.get("E4")!.id["205"]]: "saved" });
  });
  it("stays when they had one before they put it there, when they put it there again, and when they need several", () => {
    paste("6"); pass(1);
    const six = tables.get("E4")!.id["6"], nine = tables.get("B11")!.id["9"];
    addToWalk(jin.id, six, clock);
    addToWalk(jin.id, nine, clock);
    named();
    createWant(jin.id, { query: "umbreon", copies: 2 });
    paste("9"); paste("200");
    expect(cardsOf(jin).sort()).toEqual(["Card 6", "Umbreon"]);
    pass(1);
    addManyToWalk(jin.id, show.id, [nine], clock);
    expect(cardsOf(jin).sort()).toEqual(["Card 6", "Card 9", "Umbreon"]);
  });
  it("a number they took off the missing list, or was ticked, is off the walk, and no table comes to them for it", () => {
    const set = builds("6, 9, 150, 169, 173, 200, 205");
    together(set, leo);
    const start = look([jin, leo]);
    pass(1);
    tickSlot(jin.id, set, "173", true);
    updateSet(jin.id, set, { checklist: "6, 9, 150" });
    const now = look([jin, leo]);
    expect([...cardsOf(jin), ...cardsOf(leo)].filter((c) => !["Card 6", "Card 9", "Card 150"].includes(c))).toEqual([]);
    expect(start.Jin).toEqual(expect.arrayContaining(now.Jin));
  });
  it("a friend does not look for a want of theirs that they have now", () => {
    named();
    createWant(jin.id, { query: "umbreon" }); createWant(jin.id, { query: "lugia" });
    startHunt(jin.id, show.id, { name: "Jin", wants: (getDb().prepare("SELECT id FROM wants").all() as { id: number }[]).map((w) => w.id) }, clock);
    joinHunt(leo.id, show.id, getHunt(jin.id, show.id, clock)!.code!, { name: "Leo", wants: [] }, clock);
    expect([...cardsOf(jin), ...cardsOf(leo)].sort()).toEqual(["Lugia", "Umbreon"]);
    paste("200"); paste("205");
    expect(look([jin, leo])).toEqual({ Jin: [], Leo: [] });
  });
});
