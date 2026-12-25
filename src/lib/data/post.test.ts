import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, callOffShow, confirmReservation, createShow, createWant, getCase, getRegistration, hallDesk, keepPost, linkPicture, makeLot, openPost, pictureVersion, postDesk, postNews,
  putShowOn, recordAsk, registerForShow, removeFromCase, requestReservation, saveImport, setLocation, setStatus, startMissing, todayIso, updateRegistration,
} from "./index";
import { MAX_POST_LINKS } from "./post";
import { MAX_LINK_PICTURES } from "./preview";
import { freshDb, imported, makeUser } from "./testkit";

let org: User, vendor: User, fan: User, show: Show, reg: number;
const day = (n: number) => todayIso(new Date(Date.now() + n * 86_400_000), "America/New_York");
const NAMES = ["Charizard", "Blastoise", "Venusaur", "Lugia", "Gengar", "Mewtwo", "Raichu", "Zapdos"];
const sc = (name: string) => getCase(reg).find((c) => c.name === name)!.show_card_id;
const names = () => postDesk(vendor.id, show.id).cards.map((c) => c.name);
const openCase = (who: User, at: Show, cards: string[], booth = "A1") => {
  registerForShow(who.id, at.id, booth, "");
  addCardsToCase(who.id, at.id, saveImport(who.id, "generic", cards.map((name) => imported({ name, set_name: "Base Set", grader: "PSA", grade: "9", cert_number: name === "Raichu" ? "12345678" : "" }))).cardIds);
  return getRegistration(who.id, at.id)!.id;
};
const makeShow = (name: string, from: number, to: number) => createShow(org.id, { name, starts_on: day(from), ends_on: day(to), timezone: "America/New_York" });

beforeEach(() => {
  freshDb();
  [org, vendor, fan] = ["Org", "Vintage Vault", "Fan"].map((n) => makeUser(n));
  show = makeShow("Expo", 2, 3);
  reg = openCase(vendor, show, NAMES);
});

describe("which cards can be in the picture", () => {
  it("leaves out held cards, lots, missing slabs, sold ones and what stays home", () => {
    expect(names().sort()).toEqual([...NAMES].sort());
    confirmReservation(vendor.id, requestReservation(fan.id, sc("Charizard")).id);
    makeLot(vendor.id, show.id, { name: "Two", showCardIds: [sc("Blastoise"), sc("Venusaur")] });
    setLocation(vendor.id, sc("Lugia"), "off_site");
    setStatus(vendor.id, sc("Gengar"), "sold");
    getDb().prepare("UPDATE cards SET created_at = ? WHERE owner_id = ?").run(day(-60), vendor.id);
    startMissing(vendor.id, getCase(reg).find((c) => c.name === "Raichu")!.id, { last_on: day(-1), show_id: null, tell: false } as Parameters<typeof startMissing>[2]);
    expect(names().sort()).toEqual(["Mewtwo", "Zapdos"]);
  });
  it("is for the vendor of this show only", () => {
    expect(() => postDesk(fan.id, show.id)).toThrow(/Register/);
  });
  it("counts what people look for from three on, and tells nobody who", () => {
    const look = (n: number) => { for (let i = 0; i < n; i++) createWant(makeUser().id, { query: "Zapdos" } as Parameters<typeof createWant>[1]); };
    const wanted = () => postDesk(vendor.id, show.id).cards.find((c) => c.name === "Zapdos")!.wanted;
    look(2);
    for (const u of getDb().prepare("SELECT id FROM users WHERE name = 'User'").all() as { id: number }[]) recordAsk({ showId: show.id, visit: `u${u.id}`, q: "zapdos" });
    expect(wanted()).toBe(0);
    for (let i = 0; i < 3; i++) recordAsk({ showId: show.id, visit: `v${i}`, q: "zapdos" });
    expect(wanted()).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(postDesk(vendor.id, show.id))).not.toContain("@");
  });
  it("says that nobody else has a card only when there are cases to say it of", () => {
    const alone = () => postDesk(vendor.id, show.id).cards.filter((c) => c.alone).map((c) => c.name);
    openCase(makeUser("One"), show, ["Charizard"]);
    expect(alone()).toEqual([]);
    openCase(makeUser("Two"), show, ["Blastoise"]);
    openCase(makeUser("Three"), show, ["Venusaur"]);
    expect(alone().sort()).toEqual(["Gengar", "Lugia", "Mewtwo", "Raichu", "Zapdos"]);
  });
});

describe("the link", () => {
  const keep = (...n: string[]) => keepPost(vendor.id, show.id, n.map(sc), true);
  it("is the same for the same cards, and refuses other people's and held ones", () => {
    const code = keep("Charizard", "Lugia");
    expect(keep("Charizard", "Lugia")).toBe(code);
    expect(openPost(code)).toEqual({ slug: show.slug, show_vendor_id: reg });
    const other = openCase(fan, show, ["Muk"]);
    expect(() => keepPost(vendor.id, show.id, [getCase(other)[0].show_card_id])).toThrow(/sold, held or moved/);
    expect(() => keepPost(vendor.id, show.id, [])).toThrow();
    expect(() => keepPost(org.id, show.id, [sc("Lugia")])).toThrow(/Register/);
  });
  it("says what is gone, held or home, and what is nearest", () => {
    addCardsToCase(vendor.id, show.id, saveImport(vendor.id, "generic", [imported({ name: "Dark Charizard", set_name: "Team Rocket" }), imported({ name: "Muk", set_name: "Fossil" })]).cardIds);
    const code = keep("Charizard", "Lugia", "Gengar", "Mewtwo");
    expect(postNews(code, reg)).toEqual({ size: 4, there: ["Charizard", "Lugia", "Gengar", "Mewtwo"].map(sc), left: [], next: null });
    setStatus(vendor.id, sc("Charizard"), "sold");
    confirmReservation(vendor.id, requestReservation(fan.id, sc("Lugia")).id);
    const gengar = sc("Gengar");
    removeFromCase(vendor.id, gengar);
    setLocation(vendor.id, sc("Mewtwo"), "off_site");
    const news = postNews(code, reg)!;
    expect(news.left.map((l) => l.how)).toEqual(["gone", "held", "gone", "home"]);
    expect(news.there).toEqual([]);
    expect(news.left[0].nearest).toEqual({ show_card_id: sc("Dark Charizard"), how: "the closest to it" });
    // Each of them points to another card.
    expect(new Set(news.left.map((l) => l.nearest?.show_card_id)).size).toBe(4);
    expect(JSON.stringify(news)).not.toContain(fan.name);
    expect(postNews(code, reg + 1)).toBeNull();
  });
  it("knows a card that was taken out and put back, wherever it is now", () => {
    const code = keep("Charizard", "Lugia"), was = sc("Charizard"), { id } = getCase(reg).find((c) => c.name === "Charizard")!;
    const back = (forgotten = false) => { removeFromCase(vendor.id, sc("Charizard")); if (forgotten) getDb().prepare("DELETE FROM case_out").run(); addCardsToCase(vendor.id, show.id, saveImport(vendor.id, "generic", [imported({ name: `Between ${Math.random()}` })]).cardIds); addCardsToCase(vendor.id, show.id, [id], "behind_case"); };
    back();
    expect(sc("Charizard")).toBe(was);
    expect(postNews(code, reg)).toMatchObject({ there: [was, sc("Lugia")], left: [] });
    // Taken out before its number was kept: it has another one.
    back(true);
    expect(sc("Charizard")).not.toBe(was);
    expect(postNews(code, reg)).toMatchObject({ there: [sc("Charizard"), sc("Lugia")], left: [] });
    // A picture from before the card itself was written down.
    getDb().prepare("UPDATE post_pictures SET cards = (SELECT json_group_array(json_remove(value, '$.card')) FROM json_each(cards))").run();
    expect(postNews(code, reg)).toMatchObject({ there: [expect.any(Number), sc("Lugia")] });
    setStatus(vendor.id, sc("Charizard"), "sold");
    expect(postNews(code, reg)!.there).not.toContain(sc("Charizard"));
  });
  it("opens nothing once the case or the show is closed", () => {
    const code = keep("Lugia");
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?").run(reg);
    expect(openPost(code)).toBeNull();
    expect(postNews(code, reg)).toBeNull();
    expect(() => keep("Lugia")).toThrow();
    expect(openPost("' OR 1=1")).toBeNull();
  });
  it("leads to the next show once this one is over", () => {
    const code = keep("Lugia"), next = makeShow("Later Expo", 20, 21);
    const there = openCase(vendor, next, ["Snorlax"], "B2");
    expect(postNews(code, reg, new Date(Date.now() + 6 * 86_400_000))!.next).toMatchObject({ slug: next.slug, show_vendor_id: there, booth: "B2" });
  });
  it("keeps the links that went out when many pictures are tried", () => {
    const code = keep("Lugia"), all = getCase(reg).map((c) => c.show_card_id);
    for (let i = 0; i < MAX_POST_LINKS + 5; i++) keepPost(vendor.id, show.id, [all[i % 8], all[(i + 1 + Math.floor(i / 8)) % 8]].filter((x, j, a) => a.indexOf(x) === j));
    expect(openPost(code)).not.toBeNull();
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM post_pictures WHERE shared = 0").get() as { n: number }).n).toBeLessThanOrEqual(20);
  });
});

describe("pictures for links", () => {
  const rows = () => (getDb().prepare("SELECT COUNT(*) AS n FROM link_pictures").get() as { n: number }).n;
  it("are drawn once, and again when something on them changes", () => {
    const first = linkPicture("case", reg)!;
    expect([...first.png.slice(1, 4)]).toEqual([80, 78, 71]);
    expect(first.png.length).toBeLessThan(400_000);
    expect(linkPicture("case", reg)!.tag).toBe(first.tag);
    const v = pictureVersion("case", reg);
    updateRegistration(vendor.id, reg, { booth: "C9", blurb: "" });
    expect(linkPicture("case", reg)!.tag).not.toBe(first.tag);
    expect(pictureVersion("case", reg)).not.toBe(v);
    expect(rows()).toBe(1);
  });
  it("of a show that is called off say so, for its cases and cards too, until it is put back on", () => {
    const kinds = [["show", show.id], ["case", reg], ["card", sc("Lugia")]] as const;
    const look = () => kinds.map(([k, id]) => [linkPicture(k, id)!.tag, pictureVersion(k, id)]);
    const before = look();
    callOffShow(org.id, show.id);
    const off = look();
    off.flat().forEach((t, i) => expect(t).not.toBe(before.flat()[i]));
    expect(new Set(off.map(([tag]) => tag)).size).toBe(1);
    expect(hallDesk(org.id, show.id)).toMatchObject({ off: true, vendors: 0, cards: 0, names: [], map: null });
    putShowOn(org.id, show.id);
    expect(look()).toEqual(before);
    expect(hallDesk(org.id, show.id)).not.toHaveProperty("off");
  });
  it("are gone, stored ones too, when the case is closed or the card has left it", () => {
    const lugia = sc("Lugia"), muk = sc("Raichu");
    linkPicture("case", reg); linkPicture("card", lugia); linkPicture("card", muk); linkPicture("show", show.id);
    expect(rows()).toBe(4);
    removeFromCase(vendor.id, lugia);
    expect(linkPicture("card", lugia)).toBeNull();
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?").run(reg);
    expect(linkPicture("case", reg)).toBeNull();
    expect(linkPicture("card", muk)).toBeNull();
    expect(rows()).toBe(1);
    getDb().prepare("UPDATE shows SET removed_at = 'x' WHERE id = ?").run(show.id);
    expect(linkPicture("show", show.id)).toBeNull();
    expect(rows()).toBe(0);
  });
  it("are drawn but not stored for somebody who goes through every card", () => {
    const db = getDb(), at = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
    const put = db.prepare("INSERT INTO link_pictures (key, show_id, facts, png, at) VALUES (?, ?, '', '', ?)");
    for (let i = 0; i < MAX_LINK_PICTURES; i++) put.run(`card:${9000 + i}`, show.id, at(1));
    expect(linkPicture("card", sc("Lugia"))!.png.length).toBeGreaterThan(100);
    expect(db.prepare("SELECT 1 FROM link_pictures WHERE key = ?").get(`card:${sc("Lugia")}`)).toBeUndefined();
    db.prepare("UPDATE link_pictures SET at = ? WHERE key = 'card:9000'").run(at(5));
    linkPicture("card", sc("Lugia"));
    expect(db.prepare("SELECT 1 FROM link_pictures WHERE key = ?").get(`card:${sc("Lugia")}`)).toBeDefined();
    expect(rows()).toBe(MAX_LINK_PICTURES);
  });
  it("the hall counts what is open at that moment, for its organizer", () => {
    expect(hallDesk(org.id, show.id)).toMatchObject({ vendors: 1, cards: 8, kinds: [{ label: "Pokémon", tables: 1 }], names: ["Vintage Vault"] });
    setStatus(vendor.id, sc("Lugia"), "sold");
    expect(hallDesk(org.id, show.id).cards).toBe(7);
    expect(() => hallDesk(vendor.id, show.id)).toThrow(/organizer/);
  });
});
