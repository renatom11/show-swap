import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AwayTap } from "@/lib/away";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, answerAway, applyPackTicks, atEmptyTable, awayFor, breakAt, breaksAt, completeReservation, confirmReservation, createShow, createWant, finishStop,
  getCase, getRegistration, getWalk, goNext, listNotifications, myAway, registerForShow, rememberWalk, remindWhenBack, requestReservation, saveImport, saveShowMap, setShowHours, setStatus,
  setWalkHere, stampCode, stampWithCode, sweepBreaks, tapAway,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

// A Saturday, four hours behind UTC.
const T = (clock: string) => new Date(`2030-06-01T${clock}:00-04:00`);
const go = (clock: string) => { vi.setSystemTime(T(clock)); };
let organizer: User, casey: User, show: Show;
let vault: ReturnType<typeof vendor>;

function vendor(name: string, booth: string, cards: string[]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  addCardsToCase(user.id, show.id, saveImport(user.id, "generic", cards.map((c) => imported({ name: c }))).cardIds);
  const at = getRegistration(user.id, show.id)!.id;
  return { user, at, id: Object.fromEntries(getCase(at).map((e) => [e.name, e.show_card_id])) as Record<string, number> };
}
function withMap() {
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
}
let n = 0;
type Loose = { op: AwayTap["op"]; minutes?: number; name?: string; tap?: string; ageMs?: number };
const tap = (t: Loose, by: User = vault.user) => tapAway(by.id, show.id, { tap: `t${n++}`, ageMs: 0, ...t } as AwayTap);
const mine = () => myAway(vault.user.id, show.id)!;
const alerts = (u: User) => listNotifications(u.id).filter((x) => x.kind === "away").map((x) => x.text);
const hold = (u: User, card: number, eta: string) => {
  const id = requestReservation(u.id, card, "", eta).id;
  return confirmReservation(vault.user.id, id).id;
};
const wants = (name: string, ...queries: string[]) => {
  const u = makeUser(name);
  for (const query of queries) createWant(u.id, { query });
  return u;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb();
  organizer = makeUser("Org");
  casey = makeUser("Casey");
  show = createShow(organizer.id, { name: "Big Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(organizer.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
  vault = vendor("Vault", "A3", ["Gengar", "Umbreon", "Lugia"]);
});
afterEach(() => { vi.useRealTimers(); });

describe("one absence", () => {
  it("is what everybody sees until it is over, with or without a word from the vendor", () => {
    expect(breaksAt(show).size).toBe(0);
    tap({ op: "away", minutes: 10 });
    expect(breakAt(show, vault.at)).toMatchObject({ about: "1:10 PM", minute: 790, until: T("13:10").getTime(), stand_in: "" });
    expect(mine()).toMatchObject({ state: "away", about: "1:10 PM", more: [5, 10, 20], forecast: null });
    go("13:09");
    expect(breaksAt(show).size).toBe(1);
    go("13:10");
    expect(breaksAt(show).size).toBe(0);
    expect(mine()).toMatchObject({ state: "overdue" });
    go("13:26");
    expect(mine()).toMatchObject({ state: "here", missed: [] });
  });
  it("can be made longer, also just after it ran out, and ended", () => {
    tap({ op: "away", minutes: 10 });
    tap({ op: "more", minutes: 5 });
    expect(mine().about).toBe("1:15 PM");
    go("13:20");
    sweepBreaks(show.id);
    tap({ op: "more", minutes: 10 });
    expect(mine()).toMatchObject({ state: "away", about: "1:30 PM" });
    tap({ op: "back" });
    expect(mine().state).toBe("here");
    expect(breaksAt(show).size).toBe(0);
    expect(() => tap({ op: "more", minutes: 10 })).toThrow("marked as back");
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM booth_breaks").get()).toEqual({ n: 1 });
  });
  it("is only the vendor's to say", () => {
    expect(() => tap({ op: "away", minutes: 10 }, casey)).toThrow("not a vendor");
    expect(myAway(casey.id, show.id)).toBeNull();
    const other = vendor("Pulls", "C5", ["Magikarp"]);
    tap({ op: "away", minutes: 10 });
    tap({ op: "back" }, other.user);
    expect(breaksAt(show).has(vault.at)).toBe(true);
    expect(() => tap({ op: "away", minutes: 7 }, other.user)).toThrow("Choose how long");
  });
  it("shows who watches the table, as a plain name, for that absence only", () => {
    tap({ op: "away", minutes: 10 });
    tap({ op: "who", name: "  Riley\n " });
    expect(awayFor(null, show.id, vault.at)).toMatchObject({ stand_in: "Riley", mine: null, reminded: false });
    expect(() => tap({ op: "who", name: "x".repeat(31) })).toThrow("under 30");
    expect(() => tap({ op: "who", name: "www.example.com" })).toThrow("Just a name");
    tap({ op: "back" });
    go("13:05");
    tap({ op: "away", minutes: 5 });
    expect(breakAt(show, vault.at)!.stand_in).toBe("");
  });
});

describe("what a vendor can pick", () => {
  it("is 5, 15, 30 or 45 minutes, and half an hour is what visitors read", () => {
    go("12:00");
    expect(mine().forecast!.options.map((o) => o.minutes)).toEqual([5, 15, 30, 45]);
    tap({ op: "away", minutes: 30 });
    expect(breakAt(show, vault.at)!.about).toBe("12:30 PM");
  });
  it("still takes 10 and 20 from a phone that tapped them on an older page, and nothing else", () => {
    go("12:00");
    tap({ op: "away", minutes: 20 });
    expect(breakAt(show, vault.at)!.about).toBe("12:20 PM");
    tap({ op: "back" });
    go("13:00");
    expect(() => tap({ op: "away", minutes: 25 })).toThrow("Choose how long");
  });
});

describe("the doors and the day", () => {
  it("does not start outside opening hours or run past them", () => {
    go("08:00");
    expect(() => tap({ op: "away", minutes: 5 })).toThrow("while the doors are open");
    expect(myAway(vault.user.id, show.id)).toBeNull();
    go("16:45");
    expect(mine().forecast!.options.map((o) => o.minutes)).toEqual([5, 15]);
    expect(() => tap({ op: "away", minutes: 20 })).toThrow("The doors close in 15 min");
    tap({ op: "away", minutes: 10 });
    expect(mine().more).toEqual([5]);
    expect(() => tap({ op: "more", minutes: 20 })).toThrow("not past closing");
  });
  it("ends when the organizer closes earlier, and nobody is sent back to a closed hall", () => {
    tap({ op: "away", minutes: 20 });
    remindWhenBack(casey.id, show.id, vault.at, true);
    setShowHours(organizer.id, show.id, [{ opens: 540, closes: 790 }]);
    go("13:15");
    expect(breaksAt(show).size).toBe(0);
    go("13:30");
    sweepBreaks(show.id);
    expect(alerts(casey)).toEqual([]);
  });
  it("starts the next day with a clean slate", () => {
    go("16:40");
    tap({ op: "away", minutes: 20 });
    vi.setSystemTime(new Date("2030-06-02T10:00:00-04:00"));
    expect(mine()).toMatchObject({ state: "here", missed: null });
    tap({ op: "away", minutes: 45 });
    expect(mine().state).toBe("away");
  });
  it("is not something to do all day", () => {
    tap({ op: "away", minutes: 45 });
    tap({ op: "more", minutes: 10 });
    expect(mine().more).toEqual([5]);
    expect(() => tap({ op: "more", minutes: 10 })).toThrow("Up to 60 minutes at a time");
    go("14:00");
    tap({ op: "away", minutes: 45 });
    go("15:00");
    expect(() => tap({ op: "away", minutes: 45 })).toThrow("You have 20 minutes of breaks left today");
    expect(mine().forecast!.options.map((o) => o.minutes)).toEqual([5, 15]);
    tap({ op: "away", minutes: 20 });
    go("15:40");
    expect(mine()).toMatchObject({ forecast: null, closed: expect.stringContaining("away a lot today") });
    expect(() => tap({ op: "away", minutes: 5 })).toThrow("away a lot today");
  });
  it("counts how often as well", () => {
    for (let i = 0; i < 8; i++) {
      go(`14:${String(i * 5).padStart(2, "0")}`);
      tap({ op: "away", minutes: 5 });
      tap({ op: "back" });
    }
    go("15:00");
    expect(() => tap({ op: "away", minutes: 5 })).toThrow("away a lot today");
  });
});

describe("taps that come late or twice", () => {
  it("counts the same tap once", () => {
    tap({ op: "away", minutes: 10, tap: "x" });
    tap({ op: "away", minutes: 10, tap: "x" });
    tap({ op: "more", minutes: 5, tap: "y" });
    tap({ op: "more", minutes: 5, tap: "y" });
    expect(mine().about).toBe("1:15 PM");
  });
  it("counts from when it was tapped", () => {
    go("13:20");
    tap({ op: "away", minutes: 20, ageMs: 10 * 60_000 });
    expect(mine().about).toBe("1:30 PM");
    tap({ op: "back" });
    expect(tap({ op: "away", minutes: 5, ageMs: 30 * 60_000 }).note).toContain("nothing was changed");
    go("14:00");
    expect(tap({ op: "away", minutes: 5, ageMs: 30 * 60_000 }).note).toContain("nobody saw it");
    expect(mine().state).toBe("here");
  });
  it("lets the later of two phones win", () => {
    tap({ op: "away", minutes: 10 });
    expect(() => tap({ op: "away", minutes: 20 })).toThrow("already marked as away, back about 1:10 PM");
    go("13:05");
    // A "back" from before they left, out of a dead zone.
    tap({ op: "back", ageMs: 20 * 60_000 });
    expect(mine().state).toBe("away");
    tap({ op: "back" });
    tap({ op: "back" });
    expect(mine().state).toBe("here");
  });
});

describe("back without saying so", () => {
  const state = () => mine().state;
  beforeEach(() => { tap({ op: "away", minutes: 20 }); go("13:08"); });

  it("a sale ends it, and whoever waits is told", () => {
    remindWhenBack(casey.id, show.id, vault.at, true);
    setStatus(vault.user.id, vault.id.Umbreon, "sold");
    expect(state()).toBe("here");
    expect(alerts(casey)).toEqual(["Vault is back at booth A3."]);
  });
  it("a hold that is picked up ends it; answering one from the food court does not", () => {
    const r = hold(casey, vault.id.Gengar, "");
    expect(state()).toBe("away");
    completeReservation(vault.user.id, r, "sold");
    expect(state()).toBe("here");
  });
  it("a stamp ends it, because the code is on the vendor's screen", () => {
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE owner_id = ?").run(vault.user.id);
    const code = stampCode(vault.user.id, vault.id.Lugia);
    expect(state()).toBe("away");
    expect(stampWithCode(casey.id, { showCardId: vault.id.Lugia }, code.code).ok).toBe(true);
    expect(state()).toBe("here");
  });
  it("a stamp code from before they left, typed after, does not", () => {
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE owner_id = ?").run(vault.user.id);
    tap({ op: "back" });
    const { code } = stampCode(vault.user.id, vault.id.Lugia);
    go("13:09");
    tap({ op: "away", minutes: 10 });
    go("13:11");
    expect(stampWithCode(casey.id, { showCardId: vault.id.Lugia }, code).ok).toBe(true);
    expect(state()).toBe("away");
  });
  it("a sale from before they left, sent late, does not", () => {
    const [one, two] = getCase(vault.at);
    const sold = (cardId: number, clock: number, ageMs: number) => applyPackTicks(vault.user.id, show.id, [{ cardId, do: "sold", device: "phone", clock, ageMs }]);
    expect(sold(one.id, 1, 9 * 60_000)[0].outcome).toBe("saved");
    expect(state()).toBe("away");
    sold(two.id, 2, 60_000);
    expect(state()).toBe("here");
  });
  it("somebody else's sale does not", () => {
    const other = vendor("Pulls", "C5", ["Magikarp"]);
    setStatus(other.user.id, other.id.Magikarp, "sold");
    expect(state()).toBe("away");
  });
});

describe("who is on the way", () => {
  it("names a confirmed hold, counts walkers, and never says who they are", () => {
    withMap();
    hold(casey, vault.id.Gengar, "Saturday around 1:30pm");
    for (const name of ["Secret One", "Secret Two"]) setWalkHere(wants(name, "umbreon").id, show.id, "");
    const f = mine().forecast!;
    expect(f.line).toContain("wo people’s routes reach you any minute");
    expect(f.options.map((o) => o.cost)).toEqual(["2 on the way", "2 on the way", "Casey, 1:30 PM + 2", "Casey, 1:30 PM + 2"]);
    expect(JSON.stringify(mine())).not.toContain("Secret");
    go("13:20");
    expect(mine().forecast!.line).toBe("You have about 10 minutes. Casey is due at 1:30 PM for the Gengar.");
  });
  it("does not count a request without an answer, the vendor, or a walk nobody has touched for an hour", () => {
    withMap();
    requestReservation(casey.id, vault.id.Gengar, "", "Saturday around 1:10pm");
    setWalkHere(wants("Fan", "umbreon").id, show.id, "");
    go("14:05");
    expect(mine().forecast!.line).toBe("Good time: nobody is due for the next hour.");
  });
  it("forgets somebody who has been", () => {
    withMap();
    const fan = wants("Fan", "umbreon");
    setWalkHere(fan.id, show.id, "");
    expect(mine().forecast!.good).toBe(false);
    finishStop(fan.id, show.id, vault.at);
    expect(mine().forecast!.good).toBe(true);
  });
});

describe("people with a time during it", () => {
  it("are told once, and again when it moves, and can wait", () => {
    hold(casey, vault.id.Gengar, "Saturday around 1:15pm");
    const later = makeUser("Later");
    hold(later, vault.id.Umbreon, "Saturday around 4pm");
    tap({ op: "away", minutes: 20 });
    expect(alerts(casey)).toEqual(["Vault has stepped away from booth A3 and is back about 1:20 PM. You said “Saturday around 1:15pm” for the Gengar. It stays held: say whether you wait or come later."]);
    expect(alerts(later)).toEqual([]);
    tap({ op: "more", minutes: 5 });
    expect(alerts(casey)).toHaveLength(2);
    expect(awayFor(casey.id, show.id, vault.at)!.mine).toMatchObject({ answer: "", later: "2:00 PM" });
    answerAway(casey.id, show.id, vault.at, "wait");
    expect(mine().answers).toEqual(["Casey waits for you."]);
    expect(() => answerAway(later.id, show.id, vault.at, "wait")).toThrow("no time with them");
  });
  it("can come later: the hold says so", () => {
    const r = hold(casey, vault.id.Gengar, "Saturday around 1:15pm");
    tap({ op: "away", minutes: 20 });
    answerAway(casey.id, show.id, vault.at, "later");
    expect(getDb().prepare("SELECT eta, status FROM reservations WHERE id = ?").get(r)).toEqual({ eta: "Saturday after 2:00 PM", status: "confirmed" });
    expect(awayFor(casey.id, show.id, vault.at)!.mine).toMatchObject({ answer: "later", later: null });
    tap({ op: "back" });
    expect(mine().missed).toEqual(["Casey comes later: “Saturday after 2:00 PM”."]);
  });
  it("are not offered a time after closing", () => {
    go("16:20");
    hold(casey, vault.id.Gengar, "Saturday around 4:30pm");
    tap({ op: "away", minutes: 20 });
    expect(awayFor(casey.id, show.id, vault.at)!.mine!.later).toBeNull();
    expect(() => answerAway(casey.id, show.id, vault.at, "later")).toThrow("not enough of the day");
  });
});

describe("while you were away", () => {
  it("says who came for what, with names only of people the vendor deals with", () => {
    withMap();
    hold(casey, vault.id.Gengar, "whenever");
    const a = wants("Stranger", "umbreon"), b = wants("Other", "umbreon", "lugia");
    tap({ op: "away", minutes: 20 });
    go("13:05");
    for (const u of [a, b, casey]) setWalkHere(u.id, show.id, "A3");
    setWalkHere(a.id, show.id, "A3"); // twice is once
    const asked = requestReservation(b.id, vault.id.Lugia).id;
    getDb().prepare("UPDATE reservations SET created_at = ? WHERE id = ?").run(new Date().toISOString(), asked); // the column's default is SQLite's own clock
    setWalkHere(makeUser("Elsewhere").id, show.id, "C5");
    go("13:12");
    tap({ op: "back" });
    // Asking for a hold is telling them who you are.
    expect([...mine().missed!].sort()).toEqual(["1 other person came by for the Umbreon.", "Casey came by for the Gengar.", "Other asked you to hold the Lugia.", "Other came by for the Lugia."]);
    expect(JSON.stringify(mine())).not.toContain("Stranger");
    // The Umbreon is on Other's want list, and nobody is told whose list a card is on.
    expect(mine().missed!.filter((l) => l.includes("Umbreon"))).toEqual(["1 other person came by for the Umbreon."]);
    tap({ op: "read" });
    expect(mine().missed).toBeNull();
  });
  it("counts somebody at the table without a map, and not the vendor", () => {
    tap({ op: "away", minutes: 10 });
    atEmptyTable(wants("Stranger", "umbreon").id, show.id, vault.at);
    expect(() => atEmptyTable(vault.user.id, show.id, vault.at)).not.toThrow();
    tap({ op: "back" });
    expect(mine().missed).toEqual(["1 person came by for the Umbreon."]);
  });
});

describe("remind me", () => {
  it("tells them when the time is up too, but does not claim to know", () => {
    tap({ op: "away", minutes: 10 });
    remindWhenBack(casey.id, show.id, vault.at, true);
    expect(awayFor(casey.id, show.id, vault.at)!.reminded).toBe(true);
    go("13:11");
    sweepBreaks(show.id);
    sweepBreaks(show.id);
    expect(alerts(casey)).toEqual(["Vault said they would be back at booth A3 about now."]);
    expect(() => remindWhenBack(casey.id, show.id, vault.at, true)).toThrow("back at their table");
  });
  it("can be taken back, and is not for the vendor", () => {
    tap({ op: "away", minutes: 10 });
    remindWhenBack(casey.id, show.id, vault.at, true);
    remindWhenBack(casey.id, show.id, vault.at, false);
    expect(() => remindWhenBack(vault.user.id, show.id, vault.at, true)).toThrow("your own table");
    tap({ op: "back" });
    expect(alerts(casey)).toEqual([]);
  });
});

describe("walks", () => {
  let fan: User, near: ReturnType<typeof vendor>, far: ReturnType<typeof vendor>;
  const order = () => getWalk(fan.id, show.id).stops.map((s) => s.vendor_name);
  beforeEach(() => {
    withMap();
    near = vendor("Pulls", "F2", ["Magikarp"]);
    far = vendor("Hoops", "C10", ["Cade"]);
    fan = makeUser("Fan");
    for (const id of [vault.id.Gengar, near.id.Magikarp, far.id.Cade]) addToWalk(fan.id, id);
  });

  it("puts the empty table later and says why", () => {
    const plain = order();
    expect(plain[0]).toBe("Pulls");
    tap({ op: "away", minutes: 10 }, near.user);
    const w = getWalk(fan.id, show.id);
    expect(w.stops[0].vendor_name).not.toBe("Pulls");
    expect(w.stops.find((s) => s.vendor_name === "Pulls")!.away).toMatchObject({ about: "1:10 PM" });
    expect(w.note).toBe(`Pulls is back about 1:10 PM, so you’ll see ${w.stops[0].vendor_name} first.`);
    tap({ op: "back" }, near.user);
    expect(order()).toEqual(plain);
    expect(getWalk(fan.id, show.id).note).toBeNull();
  });
  it("does not wait at the empty table because of a hold hours away", () => {
    hold(fan, vault.id.Umbreon, "Saturday around 4:30pm");
    tap({ op: "away", minutes: 20 }, near.user);
    expect(order()).toEqual(["Hoops", "Pulls", "Vault"]);
  });
  it("does not change the stop they are walking to, says so, and lets them choose", () => {
    setWalkHere(fan.id, show.id, "");
    expect(order()[0]).toBe("Pulls");
    tap({ op: "away", minutes: 20 }, near.user);
    const w = getWalk(fan.id, show.id);
    expect(w.stops[0].vendor_name).toBe("Pulls");
    expect(w.left).toMatchObject({ away: { about: "1:20 PM" }, instead: { vendor_name: expect.stringMatching(/Vault|Hoops/) } });
    expect(w.note).toBeNull();
    const next = goNext(fan.id, show.id, w.left!.instead!.show_vendor_id);
    expect(next.stops[0].vendor_name).toBe(w.left!.instead!.vendor_name);
    expect(next.left).toBeNull();
    // And it stays that way when Pulls is back early.
    tap({ op: "back" }, near.user);
    expect(order()[0]).toBe(w.left!.instead!.vendor_name);
  });
  it("at the empty table: how long, what is near, and a reminder", () => {
    tap({ op: "away", minutes: 20 }, near.user);
    const w = setWalkHere(fan.id, show.id, "F2");
    expect(w.empty).toMatchObject({ stop: { vendor_name: "Pulls" }, reminded: false, instead: { steps: expect.any(Number) } });
    remindWhenBack(fan.id, show.id, near.at, true);
    expect(getWalk(fan.id, show.id).empty!.reminded).toBe(true);
  });
  it("does not offer another empty table instead", () => {
    for (const v of [vault, near, far]) tap({ op: "away", minutes: 20 }, v.user);
    const w = setWalkHere(fan.id, show.id, "F2");
    expect(w.empty!.instead).toBeNull();
    expect(w.stops).toHaveLength(3);
  });
  it("works without a map", () => {
    getDb().prepare("DELETE FROM show_maps").run();
    expect(order()).toEqual(["Vault", "Hoops", "Pulls"]);
    tap({ op: "away", minutes: 10 });
    expect(order()).toEqual(["Hoops", "Pulls", "Vault"]);
    expect(getWalk(fan.id, show.id).note).toBe("Vault is back about 1:10 PM, so you’ll see Hoops first.");
  });
  it("tells the vendors about the new route", () => {
    setWalkHere(fan.id, show.id, "");
    const due = () => (getDb().prepare("SELECT due_at FROM walk_dues WHERE show_vendor_id = ?").get(vault.at) as { due_at: string }).due_at;
    const before = due();
    tap({ op: "away", minutes: 45 });
    rememberWalk(fan.id, show.id);
    expect(due() > before).toBe(true);
    expect(Date.parse(due())).toBeGreaterThanOrEqual(T("13:45").getTime());
  });
  it("and writes nothing when the walk is only opened again", () => {
    setWalkHere(fan.id, show.id, "");
    const db = getDb();
    db.exec("CREATE TEMP TABLE writes (n); CREATE TEMP TRIGGER w1 AFTER INSERT ON walk_dues BEGIN INSERT INTO writes VALUES (1); END; CREATE TEMP TRIGGER w2 AFTER DELETE ON walk_dues BEGIN INSERT INTO writes VALUES (1); END; CREATE TEMP TRIGGER w3 AFTER UPDATE ON walk_dues BEGIN INSERT INTO writes VALUES (1); END");
    const written = () => (db.prepare("SELECT COUNT(*) AS n FROM writes").get() as { n: number }).n;
    rememberWalk(fan.id, show.id);
    rememberWalk(fan.id, show.id);
    expect(written()).toBe(0);
    tap({ op: "away", minutes: 45 });
    rememberWalk(fan.id, show.id);
    expect(written()).toBeGreaterThan(0);
  });
});
