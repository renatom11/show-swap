import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { find } from "@/lib/home/scene";
import type { CardLocation, Show, User } from "@/lib/types";
import { HOME_CARDS, HOME_HALL_MS, HOME_SHOWS_MS, homeHall, homeShowFor, homeShows } from "./home";
import { addCardsToCase, addToWalk, createShow, getCase, planShow, registerForShow, saveImport, saveShowMap, setStatus } from "./index";
import { freshDb, imported, makeUser } from "./testkit";

const T0 = Date.parse("2026-06-06T15:00:00Z");
const at = (ms = 0) => new Date(T0 + ms);
const MAP = {
  cols: 12, rows: 6, landmarks: [{ kind: "entrance", x: 0, y: 5, w: 3, h: 1 }],
  booths: [{ label: "A1", x: 2, y: 2 }, { label: "A2", x: 5, y: 2 }, { label: "A3", x: 9, y: 2 }],
};
let organizer: User;
let n = 0;
const mkShow = (name: string, starts_on = "2026-06-06", owner = organizer) => createShow(owner.id, { name, starts_on, ends_on: starts_on, timezone: "UTC" });
function vendor(show: Show, booth: string, names: string[], location: CardLocation = "on_floor"): User {
  const user = makeUser(`Table ${booth} ${++n}`);
  registerForShow(user.id, show.id, booth, "");
  const { cardIds } = saveImport(user.id, "collectr", names.map((name) => imported({ name, category: name, dedupe_key: `h${n++}` })));
  addCardsToCase(user.id, show.id, cardIds, location);
  return user;
}
function openShow(): Show {
  const show = mkShow("Open Show");
  saveShowMap(organizer.id, show.id, MAP);
  vendor(show, "A1", ["Mew"], "behind_case");
  vendor(show, "A2", ["Onix"]);
  vendor(show, "A3", ["Abra"]);
  return show;
}
const queries = (work: () => void) => {
  const spy = vi.spyOn(getDb(), "prepare");
  work();
  const count = spy.mock.calls.length;
  spy.mockRestore();
  return count;
};

beforeEach(() => { vi.useFakeTimers({ now: T0, toFake: ["Date"] }); freshDb(); organizer = makeUser("Organizer"); });
afterEach(() => { vi.useRealTimers(); });

describe("homeHall", () => {
  it("is the example while nothing is open, or the open show has no map", () => {
    expect(homeHall(at()).show).toBeNull();
    mkShow("Later", "2026-07-01");
    expect(homeHall(at(HOME_SHOWS_MS)).show).toBeNull();
    vendor(mkShow("No map"), "A1", ["Mew"]);
    expect(homeHall(at(HOME_SHOWS_MS * 2)).show).toBeNull();
  });

  it("is the open show, without what is at home or gone", () => {
    const show = openShow();
    vendor(show, "A1", ["Lapras"], "off_site");
    const seller = vendor(show, "A2", ["Gengar"]);
    const entry = getDb().prepare("SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ?").get(seller.id) as { id: number };
    setStatus(seller.id, entry.id, "sold");
    const scene = homeHall(at());
    expect(scene).toMatchObject({ show: { slug: show.slug }, complete: true });
    expect(find(scene, "mew")[0].card).toMatchObject({ hidden: true, pc: false });
    expect(find(scene, "lapras")).toEqual([]);
    expect(find(scene, "gengar")).toEqual([]);
  });

  it("asks the database nothing while what it has is fresh, and looks again after that", () => {
    const show = openShow();
    homeHall(at());
    expect(queries(() => { homeHall(at(1000)); homeShows(at(1000)); })).toBe(0);
    vendor(show, "A2", ["Gengar"]);
    expect(find(homeHall(at(HOME_SHOWS_MS)), "gengar")).toEqual([]);
    expect(find(homeHall(at(HOME_HALL_MS)), "gengar")).toHaveLength(1);
  });

  it("a show that was taken down is gone with the list of shows", () => {
    const show = openShow();
    expect(homeHall(at()).show).not.toBeNull();
    getDb().prepare("UPDATE shows SET removed_at = 'x' WHERE id = ?").run(show.id);
    expect(homeHall(at(HOME_SHOWS_MS)).show).toBeNull();
    expect(homeShows(at(HOME_SHOWS_MS))).toEqual([]);
  });

  it("a big show sends some cards from every table and does not say that it is all of them", () => {
    const show = openShow();
    vendor(show, "A1", Array.from({ length: HOME_CARDS + 5 }, (_, i) => `Card ${i}`));
    const scene = homeHall(at());
    expect(scene.cards).toHaveLength(HOME_CARDS);
    expect(scene.complete).toBe(false);
    for (const q of ["mew", "onix", "abra"]) expect(find(scene, q)).toHaveLength(1);
  });
});

describe("homeShowFor", () => {
  it("is null without a show, and what is on for somebody new", () => {
    const fan = makeUser();
    expect(homeShowFor(fan.id, at())).toBeNull();
    const later = mkShow("Later", "2026-07-01");
    expect(homeShowFor(fan.id, at(HOME_SHOWS_MS))!.show.id).toBe(later.id);
    const now = mkShow("Now");
    const got = homeShowFor(fan.id, at(HOME_SHOWS_MS * 2))!;
    expect(got.show.id).toBe(now.id);
    expect(got.others.map((s) => s.id)).toEqual([later.id]);
  });

  it("goes by what they have at a show: their own live one, else their next one", () => {
    const first = mkShow("Now A");
    for (const booth of ["1", "2"]) registerForShow(makeUser(`Shop ${booth}`).id, first.id, booth, ""); // Without tables it would stand last.
    const second = openShow();
    const later = mkShow("Later", "2026-07-01");
    const seller = makeUser();
    registerForShow(seller.id, later.id, "", "");
    const fan = makeUser();
    const table = getDb().prepare("SELECT id FROM show_vendors WHERE show_id = ? AND booth = 'A1'").get(second.id) as { id: number };
    addToWalk(fan.id, getCase(table.id)[0].show_card_id);
    expect(homeShowFor(makeUser().id, at())!.show.id).toBe(first.id);
    expect(homeShowFor(fan.id, at())!.show.id).toBe(second.id);
    expect(homeShowFor(seller.id, at())!.show.id).toBe(later.id);
    registerForShow(seller.id, second.id, "", "");
    expect(homeShowFor(seller.id, at())!.show.id).toBe(second.id);
  });

  it("goes by where they said they are going, and offers a show that is too far only when there is no other", () => {
    const near = mkShow("Near", "2026-07-01"), next = mkShow("Next", "2026-08-01");
    const fan = makeUser();
    planShow(fan.id, next.id, "going", at());
    expect(homeShowFor(fan.id, at())!.show.id).toBe(next.id);
    planShow(fan.id, next.id, null, at());
    planShow(fan.id, near.id, "far", at());
    expect(homeShowFor(fan.id, at())!.show.id).toBe(next.id);
    planShow(fan.id, next.id, "far", at());
    expect(homeShowFor(fan.id, at())!.show.id).toBe(near.id);
  });
});
