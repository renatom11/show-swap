import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import type { Show, User } from "@/lib/types";
import {
  acceptInvite, addCardsToCase, blockPerson, createShow, createWant, declineInvite, deleteAccount, getRegistration, hallGaps, inviteFor, inviteVendor, invitesOff, leaveShow, listNotifications,
  planShow, recordAsk, registerForShow, saveImport, setInvites, whoToInvite,
} from ".";
import { NotAllowedError, NotFoundError } from "./errors";
import { sweepHallGaps } from "./hall-gaps";
import { sweepInvites } from "./invites";
import { PausedError } from "./standing";
import { freshDb, imported, makeNewcomer, makeUser } from "./testkit";

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY), day = (days: number) => at(days).toISOString().slice(0, 10);
const mkShow = (who: User, name: string, from: number, to = from): Show => createShow(who.id, { name, starts_on: day(from), ends_on: day(to), region: "MI" });
const HOCKEY = ["Connor McDavid", "Connor Bedard", "Steve Yzerman", "Wayne Gretzky"].map((name) => ({ name, category: "Hockey", set_name: "Upper Deck" }));

let organizer: User, north: User, show: Show, past: Show;
let visit = 0;

function table(who: User, where: Show, cards: (Partial<ImportedCard> & { name: string })[], location: "on_floor" | "off_site" = "on_floor", when = -11): number {
  const reg = getRegistration(who.id, where.id) ?? registerForShow(who.id, where.id, "A1");
  const ids = saveImport(who.id, "generic", cards.map((c, i) => imported({ ...c, dedupe_key: `${where.id}-${c.name}-${i}` }))).cardIds;
  addCardsToCase(who.id, where.id, ids, location);
  // It was put in while that show was on.
  if (where === past) getDb().prepare("UPDATE show_cards SET added_at = ? WHERE show_vendor_id = ?").run(at(when).toISOString(), reg.id);
  return reg.id;
}
const comes = (name: string, query: string, form: "any" | "graded" | "raw" = "any", who = makeUser(name)): User => { planShow(who.id, show.id, "going"); createWant(who.id, { query, form }); return who; };
const search = (n: number, q: string, where = show, when = new Date()) => { for (let i = 0; i < n; i++) recordAsk({ showId: where.id, visit: `visit-${++visit}`, q }, when); };
const gaps = (when = new Date()) => hallGaps(organizer.id, show.id, when).gaps;
const again = () => getDb().prepare("DELETE FROM hall_gaps").run();
/** Three people want hockey cards, and North showed some at the past show. */
const hockeyGap = () => { for (const [i, q] of ["mcdavid hockey", "yzerman hockey", "gretzky hockey"].entries()) comes(`Fan ${i}`, q); return table(north, past, HOCKEY); };
const status = () => getDb().prepare("SELECT status FROM show_invites").pluck().all();

beforeEach(() => {
  freshDb();
  organizer = makeUser("Olive"); north = makeUser("North");
  show = mkShow(organizer, "Big Show", 20, 21);
  past = mkShow(makeUser("Somebody else"), "Small Show", -12, -10);
});

describe("what a hall is missing", () => {
  it("is for its organizer, and nobody else", () => {
    hockeyGap();
    for (const who of [north, makeUser()]) {
      expect(() => hallGaps(who.id, show.id)).toThrow(NotAllowedError);
      expect(() => whoToInvite(who.id, show.id)).toThrow(NotAllowedError);
    }
    expect(() => hallGaps(organizer.id, 999)).toThrow(NotFoundError);
  });
  it("adds different wants up by kind, from three people on", () => {
    comes("A", "mcdavid hockey"); comes("B", "yzerman hockey");
    expect(hallGaps(organizer.id, show.id)).toMatchObject({ heard: false, gaps: [] });
    again(); comes("C", "gretzky hockey");
    expect(gaps()).toEqual([{ kind: "hockey", form: "", coming: 3, asked: 0, before: 0, tables: 0 }]);
  });
  it("counts neither the organizer, nor new accounts, nor people who are not coming", () => {
    comes("A", "mcdavid hockey"); comes("B", "yzerman hockey");
    comes("", "gretzky hockey", "any", organizer);
    comes("", "gretzky hockey", "any", makeNewcomer());
    createWant(makeUser().id, { query: "gretzky hockey" });
    expect(gaps()).toEqual([]);
  });
  it("counts one person once, whatever they want", () => {
    const a = comes("A", "mcdavid hockey"); createWant(a.id, { query: "yzerman hockey" }); createWant(a.id, { query: "gretzky hockey" });
    comes("B", "bedard hockey");
    expect(gaps()).toEqual([]);
  });
  it("shows nothing new until the next day, so two looks cannot be compared", () => {
    hockeyGap(); expect(gaps()[0].coming).toBe(3);
    comes("D", "bedard hockey"); comes("E", "bedard hockey");
    expect(gaps()[0].coming).toBe(3);
    expect(gaps(at(1))[0].coming).toBe(5);
    // And then in steps: a sixth person is not seen at all.
    comes("F", "bedard hockey");
    expect(gaps(at(2))[0].coming).toBe(5);
  });
  it("leaves out what a table has listed, and says how many list others of the kind", () => {
    hockeyGap();
    const here = makeUser("Here");
    table(here, show, [HOCKEY[1]]);
    expect(gaps()[0]).toMatchObject({ kind: "hockey", tables: 1 });
    again(); table(here, show, [HOCKEY[0]]);
    expect(gaps()).toEqual([]);
    expect(hallGaps(organizer.id, show.id).heard).toBe(true);
  });
  it("still misses a card that stays at home or is not to be had", () => {
    hockeyGap();
    table(makeUser("Here"), show, [HOCKEY[0]], "off_site");
    table(makeUser("There"), show, [{ ...HOCKEY[0], intent: "pc" } as never]);
    expect(gaps()[0]).toMatchObject({ kind: "hockey", tables: 0 });
  });
  it("tells slabs from raw cards when most people do", () => {
    for (const q of ["mcdavid hockey", "yzerman hockey", "gretzky hockey"]) comes(q, q, "graded");
    table(north, past, HOCKEY);
    const slabs = makeUser("Slabs"); table(slabs, past, HOCKEY.map((c) => ({ ...c, grader: "PSA", grade: "10" })));
    expect(gaps()[0].form).toBe("slab");
    expect(whoToInvite(organizer.id, show.id).gaps.get("hockey")!.map((v) => v.vendor)).toEqual(["Slabs"]);
  });
  it("takes the larger of want lists and searches, and the show before from its organizer only", () => {
    hockeyGap(); search(5, "bedard young guns hockey");
    const mine = mkShow(organizer, "Last Show", -6), theirs = past;
    search(3, "lemieux hockey", mine, at(-6)); search(9, "crosby hockey", theirs, at(-11));
    expect(hallGaps(organizer.id, show.id)).toMatchObject({ before: "Last Show", gaps: [{ kind: "hockey", coming: 3, asked: 5, before: 3 }] });
  });
  it("shows three at most, and no words anybody typed", () => {
    hockeyGap(); search(4, "shohei ohtani baseball"); search(5, "patrick mahomes football"); search(6, "lebron james basketball"); search(7, "one piece luffy manga");
    const all = hallGaps(organizer.id, show.id);
    expect(all.gaps.map((g) => g.kind)).toHaveLength(3);
    expect(JSON.stringify([all, getDb().prepare("SELECT gaps FROM hall_gaps").pluck().get()])).not.toMatch(/luffy|ohtani|lebron|mcdavid|Fan/i);
  });
});

describe("after the show", () => {
  it("says what was not found, once and for good, also when nobody looked", () => {
    search(3, "bedard hockey"); hockeyGap();
    sweepHallGaps(at(24));
    expect(getDb().prepare("SELECT final FROM hall_gaps WHERE show_id = ?").pluck().get(show.id) ?? null).toBeNull(); // the other show came first
    sweepHallGaps(at(24));
    expect(getDb().prepare("SELECT final FROM hall_gaps WHERE show_id = ?").pluck().get(show.id)).toBe(1);
    getDb().prepare("DELETE FROM show_asks").run(); comes("D", "bedard hockey"); comes("E", "bedard hockey");
    expect(gaps(at(300))).toMatchObject([{ kind: "hockey", coming: 3, asked: 3 }]);
    expect(whoToInvite(organizer.id, show.id, at(24))).toEqual({ left: 0, gaps: new Map(), invited: [] });
  });
  it("counts a card that was sold there as listed", () => {
    hockeyGap(); table(makeUser("Here"), show, HOCKEY);
    getDb().prepare("UPDATE show_cards SET status = 'sold'").run();
    expect(gaps(at(24))).toEqual([]);
  });
  it("does not make a count up months later", () => {
    hockeyGap();
    expect(hallGaps(organizer.id, show.id, at(120))).toMatchObject({ heard: false, gaps: [], madeAt: "" });
  });
});

describe("who can be invited", () => {
  const names = () => [...whoToInvite(organizer.id, show.id).gaps.values()].flat().map((v) => v.vendor);
  it("is who showed three or more of the kind in public at a show that has begun, and is not coming", () => {
    hockeyGap();
    table(makeUser("Two"), past, HOCKEY.slice(0, 2));
    table(makeUser("At home"), past, HOCKEY, "off_site");
    table(makeUser("Private"), past, HOCKEY.map((c) => ({ ...c, intent: "pc" }) as never));
    table(makeUser("Too late"), past, HOCKEY, "on_floor", -5);
    table(makeUser("Not yet"), mkShow(makeUser(), "Next Show", 5), HOCKEY);
    const both = makeUser("Both"); table(both, past, HOCKEY); registerForShow(both.id, show.id, "B2");
    saveImport(makeUser("Collection").id, "generic", HOCKEY.map((c) => imported({ ...c, dedupe_key: c.name })));
    expect(whoToInvite(organizer.id, show.id).gaps.get("hockey")).toEqual([{ show_vendor_id: getRegistration(north.id, past.id)!.id, vendor: "North", cards: 4, show_name: "Small Show", show_slug: past.slug }]);
  });
  it("leaves out whoever is paused, blocked either way, has switched it off or lost the case", () => {
    hockeyGap();
    const [a, b, c, d] = ["A", "B", "C", "D"].map((n) => { const u = makeUser(n); table(u, past, HOCKEY); return u; });
    expect(names()).toHaveLength(3);
    getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '')").run(a.id);
    blockPerson(b.id, organizer.id); blockPerson(organizer.id, c.id); setInvites(d.id, false);
    expect(names()).toEqual(["North"]);
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE user_id = ?").run(north.id);
    expect(names()).toEqual([]);
  });
});

describe("an invitation", () => {
  const send = (reg: number, who = organizer, kind = "hockey") => inviteVendor(who.id, show.id, kind, reg);
  it("is sent by the organizer's tap, says why, and names nobody who wants anything", () => {
    const reg = hockeyGap();
    expect(() => send(reg, north)).toThrow(NotAllowedError);
    send(reg);
    const [alert] = listNotifications(north.id);
    expect(alert).toMatchObject({ kind: "invite", href: `/my-shows/${show.slug}` });
    expect(alert.text).toBe("Olive invites you to bring a table to Big Show. At least three people coming to Big Show want hockey cards, and no table there has listed the ones they want. You showed 4 cards of that kind at Small Show.");
    expect(inviteFor(north.id, show)).toMatchObject({ from: { id: organizer.id, name: "Olive" } });
    expect(inviteFor(makeUser().id, show)).toBeNull();
    expect(whoToInvite(organizer.id, show.id)).toMatchObject({ left: 9, invited: [{ vendor: "North", kind: "hockey", state: "waiting" }] });
  });
  it("goes only to vendors who were suggested, for a gap there is, and once", () => {
    const reg = hockeyGap(), stranger = table(makeUser("Stranger"), past, [{ name: "Pikachu" }]);
    expect(() => send(stranger)).toThrow(/can’t be invited/);
    expect(() => send(reg, organizer, "baseball")).toThrow(/can’t be invited/);
    send(reg);
    expect(() => send(reg)).toThrow(/can’t be invited/);
    expect(listNotifications(north.id)).toHaveLength(1);
  });
  it("signs a vendor up in one tap, and tells the organizer", () => {
    send(hockeyGap());
    acceptInvite(north.id, show);
    expect(getRegistration(north.id, show.id)).toMatchObject({ booth: "" });
    expect(listNotifications(organizer.id)[0].text).toBe("North accepted your invitation and has a table at Big Show.");
    expect(whoToInvite(organizer.id, show.id).invited[0].state).toBe("joined");
    expect(inviteFor(north.id, show)).toBeNull();
    // The answer to the first tap was lost on the way.
    expect(() => acceptInvite(north.id, show)).not.toThrow();
    expect(listNotifications(organizer.id)).toHaveLength(1);
    leaveShow(north.id, show.id);
    expect(whoToInvite(organizer.id, show.id).invited[0].state).toBe("no");
    expect(() => acceptInvite(north.id, show)).toThrow(NotFoundError);
  });
  it("keeps the booth of somebody who joined by themselves first, and needs an invitation", () => {
    expect(() => acceptInvite(north.id, show)).toThrow(NotFoundError);
    send(hockeyGap()); registerForShow(north.id, show.id, "C7"); acceptInvite(north.id, show);
    expect(getRegistration(north.id, show.id)!.booth).toBe("C7");
  });
  it("ends with No thanks, for the organizer's next show too, for ninety days", () => {
    const reg = hockeyGap(); send(reg); declineInvite(north.id, show.id);
    expect(inviteFor(north.id, show)).toBeNull();
    expect(() => acceptInvite(north.id, show)).toThrow(NotFoundError);
    expect(whoToInvite(organizer.id, show.id).invited[0].state).toBe("no");
    expect(() => send(reg)).toThrow(/can’t be invited/);
    const next = mkShow(organizer, "Next Show", 120);
    for (const q of ["mcdavid hockey", "yzerman hockey", "gretzky hockey"]) planShow(comes(q, q).id, next.id, "going");
    expect(() => inviteVendor(organizer.id, next.id, "hockey", reg)).toThrow(/can’t be invited/);
    expect(() => inviteVendor(organizer.id, next.id, "hockey", reg, at(91))).not.toThrow();
  });
  it("is taken back by a block or by switching invitations off, and the organizer is not told", () => {
    const reg = hockeyGap(); send(reg);
    blockPerson(north.id, organizer.id);
    expect([inviteFor(north.id, show), listNotifications(north.id), status()]).toEqual([null, [], ["ended"]]);
    expect(whoToInvite(organizer.id, show.id).invited[0].state).toBe("waiting");
    const west = makeUser("West"); again(); send(table(west, past, HOCKEY));
    setInvites(west.id, false);
    expect([invitesOff(west.id), inviteFor(west.id, show), listNotifications(west.id)]).toEqual([true, null, []]);
    setInvites(west.id, true);
    expect([invitesOff(west.id), inviteFor(west.id, show)]).toEqual([false, null]);
  });
  it("switching your own invitations off leaves alone what you sent", () => {
    send(hockeyGap()); setInvites(organizer.id, false);
    expect(status()).toEqual(["open"]);
  });
  it("does not come from, or show for, an organizer who is paused, nor from a new account", () => {
    const reg = hockeyGap(); send(reg);
    getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '')").run(organizer.id);
    expect(inviteFor(north.id, show)).toBeNull();
    expect(() => send(reg)).toThrow(PausedError);
    getDb().prepare("DELETE FROM accounts_off").run(); getDb().prepare("DELETE FROM show_invites").run();
    getDb().prepare("UPDATE users SET created_at = ? WHERE id = ?").run(new Date().toISOString(), organizer.id);
    expect(() => send(reg)).toThrow(/3 days old/);
  });
  it("is not sent once the show has begun", () => {
    const reg = hockeyGap();
    expect(() => inviteVendor(organizer.id, show.id, "hockey", reg, at(20.5))).toThrow(/before a show/);
  });
  it("has a cap for a show, for an organizer and for a vendor", () => {
    let made = 0;
    const reg = hockeyGap(), fake = (n: number, over: { show?: number; vendor?: number; organizer?: number }) => {
      for (let i = 0; i < n; i++, made++) getDb().prepare("INSERT INTO show_invites (show_id, vendor_id, organizer_id, why, made_at) VALUES (?, ?, ?, '{\"kind\":\"hockey\",\"form\":\"\"}', ?)")
        .run(over.show ?? mkShow(makeUser(), `Hall ${made}`, 9).id, over.vendor ?? makeUser().id, over.organizer ?? makeUser().id, new Date().toISOString());
    };
    const clear = () => getDb().prepare("DELETE FROM show_invites").run();
    fake(10, { show: show.id }); expect(() => send(reg)).toThrow(/sent 10 invitations/); expect(whoToInvite(organizer.id, show.id).left).toBe(0); clear();
    fake(20, { organizer: organizer.id }); expect(() => send(reg)).toThrow(/20 invitations in 30 days/); clear();
    fake(5, { vendor: north.id }); expect(() => send(reg)).toThrow(/can’t be invited/); clear();
    send(reg);
  });
  it("goes with the account of either side, and with time", () => {
    const reg = hockeyGap(); send(reg);
    deleteAccount(organizer.id, "password1");
    expect([status(), listNotifications(north.id)]).toEqual([[], []]);
    setInvites(north.id, false); deleteAccount(north.id, "password1");
    expect(getDb().prepare("SELECT COUNT(*) FROM invite_optouts").pluck().get()).toBe(0);
  });
  it("is forgotten a while after the show", () => {
    send(hockeyGap()); declineInvite(north.id, show.id);
    sweepInvites(at(60)); expect(status()).toEqual(["no"]);
    sweepInvites(at(95)); expect(status()).toEqual([]);
  });
});
