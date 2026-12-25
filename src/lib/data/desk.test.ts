import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import {
  acceptTrade, addCardsToCase, claimDesk, countWaiting, createCard, createShow, createUser, decide, getCaseEntry, getDesk, getDeskPhoto, getMyCard, getOrCreateThread, getReservation, getShowBySlug, getStories,
  getThread, getUser, getVendor, isOwner, leaveShow, listMyShows, listNotifications, listShows, listVendors, myOpenReports, pauseOf, pausePerson, proposeTrade, registerForShow, report,
  requestReservation, getRegistration, saveImport, searchAllShows, searchShow, sendMessage, setStory, todayIso, undoDecision, unpausePerson, updateCard, updateProfile,
  MAX_REPORTS_DAY, type ReportKind,
} from "./index";
import { MAX_WRONG_KEYS } from "./desk";
import { MAX_REPORTS_OPEN, REMOVED_MESSAGE } from "./reports";
import { freshDb, imported, makeUser } from "./testkit";

const KEY = "0123456789abcdef0123456789abcdef";
let owner: User, vendor: User, fan: User;
let show: number, reg: number, slug: string;
const alerts = (u: User) => listNotifications(u.id).map((n) => n.text);
const entryOf = (card: number) => (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(card) as { id: number }).id;
function carded(name: string, intent: "pc" | "sale_or_trade" = "sale_or_trade", image_url = "https://tcgplayer.com/x.jpg"): number {
  const id = createCard(vendor.id, { name, intent, image_url }).id;
  addCardsToCase(vendor.id, show, [id]);
  return id;
}

beforeEach(() => {
  freshDb();
  owner = createUser({ email: "Boss@Example.com", name: "Boss", password: "password1" });
  vendor = makeUser("Vault"); fan = makeUser("Casey");
  const s = createShow(vendor.id, { name: "Hall", starts_on: todayIso(), description: "Come by" });
  show = s.id; slug = s.slug;
  reg = registerForShow(vendor.id, show, "A1", "Best cards").id;
  process.env.SHOWSWAP_OWNERS = `boss@example.com=${KEY}`;
  claimDesk(owner.id, KEY);
});
afterEach(() => { delete process.env.SHOWSWAP_OWNERS; vi.restoreAllMocks(); });

describe("who the owner is", () => {
  it("is not whoever signs up with the owner's email first", () => {
    process.env.SHOWSWAP_OWNERS = `me@real.com=${KEY}`;
    const squatter = createUser({ email: "me@real.com", name: "Squatter", password: "password1" });
    expect(isOwner(squatter.id)).toBe(false);
    expect(() => claimDesk(squatter.id, "")).toThrow(/not the key/);
    expect(() => claimDesk(squatter.id, "0123456789abcdef0123456789abcdee")).toThrow(/not the key/);
    expect(isOwner(squatter.id)).toBe(false);
  });
  it("is not somebody who has the key but another email", () => {
    expect(() => claimDesk(fan.id, KEY)).toThrow("That is not the key for this account");
    expect(isOwner(fan.id)).toBe(false);
  });
  it("ends when the setting changes, and comes back with it", () => {
    expect(isOwner(owner.id)).toBe(true);
    process.env.SHOWSWAP_OWNERS = `boss@example.com=${KEY.replace("0", "f")}`;
    expect(isOwner(owner.id)).toBe(false);
    delete process.env.SHOWSWAP_OWNERS;
    expect(isOwner(owner.id)).toBe(false);
    expect(() => getDesk(owner.id)).toThrow("Not found");
    process.env.SHOWSWAP_OWNERS = `someone@else.com=${KEY}, boss@example.com=${KEY}`;
    expect(isOwner(owner.id)).toBe(true);
  });
  it("is never a demo account, and never opens with a short key or none", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const demo = createUser({ email: "fan@showswap.test", name: "Fan", password: "password1" });
    process.env.SHOWSWAP_OWNERS = `fan@showswap.test=${KEY} boss@example.com=short vault boss@example.com`;
    expect(() => claimDesk(demo.id, KEY)).toThrow(/not the key/);
    for (const k of ["short", "", "undefined"]) expect(() => claimDesk(owner.id, k)).toThrow();
    expect(isOwner(owner.id)).toBe(false);
    // The log says that something is wrong with the setting, and not what is in it.
    const said = warn.mock.calls.flat().join(" ");
    expect(said).toMatch(/4 entries/);
    for (const secret of [KEY, "short", "boss", "fan@"]) expect(said).not.toContain(secret);
  });
  it("cannot be guessed for long, not even with the right key after that", () => {
    const at = Date.now();
    for (let i = 0; i < MAX_WRONG_KEYS; i++) expect(() => claimDesk(fan.id, `guess ${i}`, at)).toThrow(/not the key/);
    expect(() => claimDesk(fan.id, KEY, at)).toThrow(/Too many/);
    expect(() => claimDesk(fan.id, KEY, at + 11 * 60_000)).toThrow(/not the key/);
  });
  it("is stored without the key", () => {
    for (const { name } of getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]) {
      expect(JSON.stringify(getDb().prepare(`SELECT * FROM "${name}"`).all()), name).not.toContain(KEY);
    }
  });
  it("is the only one who can use anything of the desk", () => {
    const c = carded("Lugia");
    report(fan.id, "photo", c);
    for (const u of [fan, vendor]) {
      for (const go of [
        () => getDesk(u.id), () => countWaiting(u.id), () => getDeskPhoto(u.id, 1), () => decide(u.id, "photo", c, "removed"), () => undoDecision(u.id, "photo", c),
        () => pausePerson(u.id, vendor.id), () => unpausePerson(u.id, vendor.id),
      ]) expect(go).toThrow("Not found");
    }
    expect(getDesk(owner.id).waiting).toHaveLength(1);
  });
});

describe("reporting", () => {
  it("keeps the one thing and where it was, and tells its author nothing", () => {
    const thread = getOrCreateThread(fan.id, vendor.id, { showId: show });
    sendMessage(fan.id, thread.id, "My secret other words");
    const bad = sendMessage(vendor.id, thread.id, "Something nasty");
    const before = alerts(vendor);
    report(fan.id, "message", bad.id, "  He is\nrude ");
    expect(alerts(vendor)).toEqual(before);
    const [r] = getDesk(owner.id).waiting;
    expect(r).toMatchObject({ kind: "message", shown: { text: "Something nasty", where: "In a conversation about Hall" }, about: { name: "Vault", removed: 0 }, said: [{ name: "Casey", words: "He is rude" }], hidden: false });
    expect(JSON.stringify(getDesk(owner.id))).not.toContain("secret other");
    expect(myOpenReports(fan.id, "message")).toEqual(new Set([bad.id]));
    expect(alerts(owner)).toEqual([expect.stringMatching(/waiting on your desk/)]);
  });
  it("is only for what somebody can see, and not for their own", () => {
    const outsider = makeUser("Outsider");
    const thread = getOrCreateThread(fan.id, vendor.id);
    const m = sendMessage(vendor.id, thread.id, "Hi");
    expect(() => report(outsider.id, "message", m.id)).toThrow(/not here/);
    expect(() => report(vendor.id, "message", m.id)).toThrow(/your own/);
    const home = createCard(vendor.id, { name: "Private", image_url: "https://tcgplayer.com/p.jpg", intent: "pc" }).id;
    setStory(vendor.id, home, "Mine");
    expect(() => report(fan.id, "photo", home)).toThrow(/not here/);
    expect(() => report(fan.id, "story", home)).toThrow(/not here/);
    expect(() => report(vendor.id, "show", show)).toThrow(/your own/);
    expect(() => report(vendor.id, "vendor", reg)).toThrow(/your own/);
    for (const kind of ["want", "set", "list", "__proto__"]) expect(() => report(fan.id, kind as ReportKind, 1)).toThrow(/cannot be reported/);
    expect(() => report(fan.id, "show", show, "x".repeat(301))).toThrow(/under 300/);
    expect(getDesk(owner.id).waiting).toEqual([]);
  });
  it("counts one person once, and lets nobody flood the desk", () => {
    const cards = Array.from({ length: MAX_REPORTS_DAY + 1 }, (_, i) => carded(`Card ${i}`));
    report(fan.id, "photo", cards[0]);
    report(fan.id, "photo", cards[0], "again");
    expect(getDesk(owner.id).waiting[0].said).toHaveLength(1);
    for (const c of cards.slice(1, MAX_REPORTS_DAY)) report(fan.id, "photo", c);
    expect(() => report(fan.id, "photo", cards[MAX_REPORTS_DAY])).toThrow(/the most/);
    for (let i = 0; i < MAX_REPORTS_OPEN + 3; i++) report(makeUser(`P${i}`).id, "show", show);
    const waiting = getDesk(owner.id).waiting;
    expect(waiting.map((w) => w.kind).at(-1)).toBe("show"); // oldest first
    expect(waiting.at(-1)!.said).toHaveLength(MAX_REPORTS_OPEN);
    expect(countWaiting(owner.id)).toBe(MAX_REPORTS_DAY + 1);
    expect(alerts(owner)).toHaveLength(1);
  });
  it("may be sent again only when the thing has changed since it was left", () => {
    report(fan.id, "show", show);
    decide(owner.id, "show", show, "left");
    report(fan.id, "show", show);
    expect(countWaiting(owner.id)).toBe(0);
    getDb().prepare("UPDATE shows SET description = 'Worse' WHERE id = ?").run(show);
    report(fan.id, "show", show);
    expect(getDesk(owner.id).waiting[0].shown.text).toBe("Worse");
  });
});

describe("deciding", () => {
  it("takes a message down for both, and puts it back", () => {
    const thread = getOrCreateThread(fan.id, vendor.id);
    const m = sendMessage(vendor.id, thread.id, "Nasty");
    report(fan.id, "message", m.id);
    decide(owner.id, "message", m.id, "removed");
    decide(owner.id, "message", m.id, "removed");
    for (const u of [fan, vendor]) expect(getThread(u.id, thread.id).messages[0].body).toBe(REMOVED_MESSAGE);
    expect(alerts(vendor)[0]).toBe("A message you sent was taken down by the people who run ShowSwap.");
    expect(alerts(vendor).join()).not.toContain("Casey");
    expect(getDesk(owner.id)).toMatchObject({ waiting: [], decided: [{ status: "removed", about: { removed: 1 } }] });
    undoDecision(owner.id, "message", m.id);
    expect(getThread(fan.id, thread.id).messages[0].body).toBe("Nasty");
    expect(countWaiting(owner.id)).toBe(1);
    decide(owner.id, "message", m.id, "left");
    expect(getThread(fan.id, thread.id).messages[0].body).toBe("Nasty");
    expect(getDesk(owner.id).log.map((l) => l.action)).toEqual(["left", "undone", "removed", "claimed"]);
  });
  it("takes the note of a proposal down with its message", () => {
    const c = carded("Lugia"), mine = createCard(fan.id, { name: "Eevee", intent: "sale_or_trade" }).id;
    const t = proposeTrade(fan.id, { attendeeCards: [mine], vendorCards: [entryOf(c)], note: "You crook" });
    const { id } = getDb().prepare("SELECT message_id AS id FROM trade_messages WHERE trade_id = ?").get(t.id) as { id: number };
    report(vendor.id, "message", id);
    expect(getDesk(owner.id).waiting[0].shown.text).toBe("You crook");
    decide(owner.id, "message", id, "removed");
    const note = () => (getDb().prepare("SELECT note FROM trades WHERE id = ?").get(t.id) as { note: string }).note;
    expect(note()).toBe("");
    acceptTrade(vendor.id, t.id); // the trade itself goes on
    undoDecision(owner.id, "message", id);
    expect(note()).toBe("You crook");
  });
  it("takes the words off a hold and leaves the hold, for the vendor who was asked only", () => {
    const hold = requestReservation(fan.id, entryOf(carded("Umbreon")), "Are you there alone?", "around noon");
    const bare = requestReservation(fan.id, entryOf(carded("Eevee")));
    expect(() => report(makeUser("Other").id, "hold_note", hold.id)).toThrow(/not here/);
    expect(() => report(fan.id, "hold_note", hold.id)).toThrow(/not here/);
    // Without a note there is still the name (judge 7, B5): src/lib/data/hall-names.test.ts.
    expect(() => report(fan.id, "hold_note", bare.id)).toThrow(/not here/);
    report(vendor.id, "hold_note", hold.id, "creepy");
    expect(myOpenReports(vendor.id, "hold_note")).toEqual(new Set([hold.id]));
    expect(getDesk(owner.id).waiting).toMatchObject([{ kind: "hold_note", about: { name: "Casey" }, shown: { text: "around noon\nAre you there alone?", where: "Sent with a request to hold Umbreon, Hall" } }]);
    decide(owner.id, "hold_note", hold.id, "removed");
    expect(getReservation(hold.id)).toMatchObject({ note: "", eta: "", status: "pending" });
    expect(alerts(fan)).toEqual(["What you wrote with a hold was taken down by the people who run ShowSwap."]);
    undoDecision(owner.id, "hold_note", hold.id);
    expect(getReservation(hold.id)).toMatchObject({ note: "Are you there alone?", eta: "around noon" });
  });
  it("takes a photo off every card of theirs, and an import does not bring it back", () => {
    const url = "https://tcgplayer.com/bad.jpg";
    const c = carded("Lugia", "sale_or_trade", url), twin = createCard(vendor.id, { name: "Twin", image_url: url }).id;
    const others = createCard(fan.id, { name: "Same picture", image_url: url }).id;
    report(fan.id, "photo", c);
    decide(owner.id, "photo", c, "removed");
    expect(getCaseEntry(entryOf(c))?.image_url).toBe("");
    updateCard(vendor.id, c, { image_url: url });
    saveImport(vendor.id, "generic", [imported({ name: "New", image_url: url })]);
    createCard(vendor.id, { name: "By hand", image_url: url });
    expect(getDb().prepare("SELECT name FROM cards WHERE image_url = ?").all(url)).toEqual([{ name: "Same picture" }]);
    expect(getMyCard(fan.id, others).image_url).toBe(url);
    undoDecision(owner.id, "photo", c);
    expect([getMyCard(vendor.id, c).image_url, getMyCard(vendor.id, twin).image_url]).toEqual([url, url]);
  });
  it("takes a story down, and does not write over a new one when it is put back", () => {
    const c = carded("Lugia", "pc");
    setStory(vendor.id, c, "Bad words");
    report(fan.id, "story", c);
    decide(owner.id, "story", c, "removed");
    expect(getStories([c]).size).toBe(0);
    undoDecision(owner.id, "story", c);
    expect(getStories([c]).get(c)).toBe("Bad words");
    decide(owner.id, "story", c, "removed");
    setStory(vendor.id, c, "Better");
    undoDecision(owner.id, "story", c);
    expect(getStories([c]).get(c)).toBe("Better");
  });
  it("takes a case with its profile off every public list, and leaving and coming back does not help", () => {
    updateProfile(vendor.id, { bio: "Bad bio" });
    const c = entryOf(carded("Lugia"));
    report(fan.id, "vendor", reg);
    expect(getDesk(owner.id).waiting[0].shown.text).toBe("Best cards\nBad bio");
    decide(owner.id, "vendor", reg, "removed");
    const nowhere = () => {
      expect(getVendor(reg)).toBeNull();
      expect(listVendors(show)).toEqual([]);
      expect(searchShow(show)).toEqual([]);
      expect(searchAllShows("lugia")).toEqual([]);
      expect(getCaseEntry(c)).toBeNull();
      expect(getShowBySlug(slug)).toMatchObject({ vendor_count: 0, card_count: 0 });
    };
    nowhere();
    expect(getUser(vendor.id)!.bio).toBe("");
    expect(() => requestReservation(fan.id, c)).toThrow();
    expect(getRegistration(vendor.id, show)?.removed_at).toBeTruthy();
    undoDecision(owner.id, "vendor", reg);
    expect(getVendor(reg)).toMatchObject({ bio: "Bad bio", card_count: 1 });
    decide(owner.id, "vendor", reg, "removed");
    leaveShow(vendor.id, show);
    registerForShow(vendor.id, show, "B2", "Back again");
    carded("Mew");
    expect(listVendors(show)).toEqual([]);
    expect(searchShow(show)).toEqual([]);
  });
  it("takes a show down with everything at it, and puts back all but what was down before", () => {
    const second = makeUser("Second");
    const reg2 = registerForShow(second.id, show, "B2").id;
    carded("Lugia");
    report(fan.id, "vendor", reg2);
    decide(owner.id, "vendor", reg2, "removed");
    report(fan.id, "show", show);
    decide(owner.id, "show", show, "removed");
    expect(getShowBySlug(slug)).toBeNull();
    expect(listShows()).toEqual([]);
    expect(searchAllShows("lugia")).toEqual([]);
    expect(listMyShows(vendor.id)).toEqual([]);
    expect(() => registerForShow(fan.id, show)).toThrow(/not found/i);
    // Decided the other way round meanwhile: that case is still at a show nobody sees.
    undoDecision(owner.id, "vendor", reg2);
    expect(getVendor(reg2)).toBeNull();
    undoDecision(owner.id, "show", show);
    expect(getShowBySlug(slug)).not.toBeNull();
    expect(listVendors(show).map((v) => v.name).sort()).toEqual(["Second", "Vault"]);
  });
  it("copes with what is gone already", () => {
    const c = carded("Lugia");
    report(fan.id, "photo", c);
    getDb().prepare("DELETE FROM cards WHERE id = ?").run(c);
    decide(owner.id, "photo", c, "removed");
    undoDecision(owner.id, "photo", c);
    decide(owner.id, "photo", c, "left");
    expect(() => decide(owner.id, "photo", 999, "left")).toThrow(/not here/);
  });
});

describe("pausing", () => {
  it("needs a report about that person, keeps the reason for them, and can be undone", () => {
    expect(() => pausePerson(owner.id, vendor.id)).toThrow(/Nothing was reported/);
    report(fan.id, "vendor", reg);
    pausePerson(owner.id, vendor.id, " Please  write to us ");
    pausePerson(owner.id, vendor.id, "Another");
    expect(pauseOf(vendor.id)?.note).toBe("Please write to us");
    expect(() => updateProfile(vendor.id, { name: "X" })).toThrow(/paused/);
    expect(getDesk(owner.id).paused).toMatchObject([{ name: "Vault" }]);
    unpausePerson(owner.id, vendor.id);
    updateProfile(vendor.id, { name: "Vault" });
    expect(getDesk(owner.id).log.map((l) => l.action).slice(0, 2)).toEqual(["unpaused", "paused"]);
  });
  it("takes back what they were still asking, and leaves what was agreed", () => {
    const a = entryOf(carded("Lugia")), b = entryOf(carded("Mew"));
    const eevee = createCard(fan.id, { name: "Eevee", intent: "sale_or_trade" }).id, ditto = createCard(fan.id, { name: "Ditto", intent: "sale_or_trade" }).id;
    const agreed = proposeTrade(fan.id, { attendeeCards: [eevee], vendorCards: [a] });
    acceptTrade(vendor.id, agreed.id);
    const asked = proposeTrade(fan.id, { attendeeCards: [ditto], vendorCards: [b] });
    const { id } = getDb().prepare("SELECT message_id AS id FROM trade_messages WHERE trade_id = ?").get(asked.id) as { id: number };
    report(vendor.id, "message", id);
    pausePerson(owner.id, fan.id);
    const status = (t: number) => (getDb().prepare("SELECT status FROM trades WHERE id = ?").get(t) as { status: string }).status;
    expect([status(agreed.id), status(asked.id)]).toEqual(["accepted", "withdrawn"]);
  });
  it("is never for an owner", () => {
    const thread = getOrCreateThread(owner.id, vendor.id);
    report(vendor.id, "message", sendMessage(owner.id, thread.id, "Hi").id);
    expect(() => pausePerson(owner.id, owner.id)).toThrow(/owner/);
  });
});
