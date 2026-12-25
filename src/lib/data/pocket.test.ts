import { gzipSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { boothCounts, searchPocket } from "@/lib/pocket/find";
import { applyUpdate, readToken, unpack, type Parts, type PocketUpdate } from "@/lib/pocket/format";
import type { CardLocation, Intent, Show, ShowCardStatus, User } from "@/lib/types";
import {
  POCKET_FRESH_MS, addCardsToCase, addToWalk, bulkSetIntent, createShow, createWant, finishStop, forgetPocket, getCase, getShowMap, isPocketable, makeLot, pocketMine, pocketUpdate, registerForShow, removeFromCase,
  requestReservation, saveImport, saveShowMap, searchShow, searchShowBooths, setLocation, setStatus, todayPath, updateRegistration,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

const T0 = Date.parse("2026-06-06T15:00:00Z");
let organizer: User, vendor: User, rival: User, fan: User;
let show: Show;
let clock = T0;

const mkShow = (over = {}) => createShow(organizer.id, { name: "Big Show", starts_on: "2026-06-06", ends_on: "2026-06-07", timezone: "UTC", ...over });
let n = 0;
const cards = (owner: User, ...rows: Parameters<typeof imported>[0][]) =>
  saveImport(owner.id, "collectr", rows.map((r) => imported({ dedupe_key: `k${n++}`, ...r }))).cardIds;
/** What a phone does: ask with what it has, put the answer on top. Always late enough for the server to look again. */
function phone() {
  let token = "";
  let parts: Parts | null = null;
  return {
    sync(at = (clock += POCKET_FRESH_MS)): string[] {
      const a = pocketUpdate(show.slug, token, at)!;
      if (a.body === null) return [];
      const update = JSON.parse(a.body) as PocketUpdate;
      parts = applyUpdate(parts, update);
      token = update.token;
      return Object.keys(update.parts);
    },
    get show() { return unpack(parts!); },
  };
}

beforeEach(() => {
  freshDb();
  forgetPocket();
  clock = T0;
  organizer = makeUser("Organizer");
  vendor = makeUser("Vendor \"Quote\" \\ Slash");
  rival = makeUser("Rival");
  fan = makeUser("Fan");
  show = mkShow();
  registerForShow(vendor.id, show.id, "A1 / A2", "blurb");
  registerForShow(rival.id, show.id, "B2");
});

describe("the same answers with and without signal", () => {
  const ROWS: Parameters<typeof imported>[0][] = [
    { name: "Charizard", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo", grader: "PSA", grade: "9", cert_number: "48012345" },
    { name: "charizard ex", set_name: "Obsidian Flames", card_number: "125/197", condition: "NM" },
    { name: "Farfetch’d", set_name: "Base Set", card_number: "27/102" },
    { name: "Luka Dončić", category: "Basketball", set_name: "Prizm", year: 2018, card_number: "#280", variant: "Silver Prizm", grader: "BGS", grade: "9.5" },
    { name: "Éclair", category: "Magic", set_name: "", variant: "Foil" },
    { name: "Zapdos", set_name: "Fossil", year: 1999, card_number: "15" },
    { name: "Mr. Mime", set_name: "Jungle", card_number: "9" },
    { name: "Ångström", category: "basketball" },
    { name: "Łukasz", category: "Soccer" },
    { name: "_odd [name]", set_name: "zeta" },
    { name: "リザードン", set_name: "ポケモン" },
  ];
  const QUERIES = [
    "", " ", "charizard", "CHAR", "zard", "9", "9.5", "psa9", "psa 9", "psa-10", "1999", "199", "4/102", "102", "#280", "280", "doncic", "Dončić", "farfetchd", "farfetch'd",
    "eclair foil", "base set 4", "set base charizard", "48012345", "4801234", "mr. mime", "...", "!!", "holo 1999 psa", "リザードン", "nm", "lukasz", "odd name", "bgs 9.5 silver",
    "one two three four five six seven eight nine ten eleven",
  ];
  beforeEach(() => {
    addCardsToCase(vendor.id, show.id, cards(vendor, ...ROWS));
    addCardsToCase(rival.id, show.id, cards(rival, ...ROWS.slice(0, 6)), "behind_case");
    const all = searchShow(show.id, { limit: 500 });
    const status: ShowCardStatus[] = ["available", "reserved", "sold", "traded"];
    const place: CardLocation[] = ["on_floor", "behind_case", "off_site"];
    const intent: Intent[] = ["for_sale", "for_trade", "sale_or_trade", "pc"];
    all.forEach((c, i) => {
      setLocation(c.vendor_id, c.show_card_id, place[i % 3]);
      if (i % 5 < 4) setStatus(c.vendor_id, c.show_card_id, status[i % 4]);
      bulkSetIntent(c.vendor_id, [c.id], intent[(i >> 1) % 4]);
    });
  });

  it("finds the same cards in the same order, with every field a result shows", () => {
    const p = phone();
    p.sync();
    const copy = p.show;
    const pick = (c: { show_card_id: number } & Record<string, unknown>) =>
      Object.fromEntries(["show_card_id", "show_vendor_id", "name", "category", "set_name", "card_number", "year", "variant", "condition", "grader", "grade", "cert_number", "status", "location", "intent", "vendor_name", "booth"].map((k) => [k, c[k]]));
    for (const q of QUERIES) {
      expect(searchPocket(copy, { q }).map((c) => pick({ ...c })), `“${q}”`).toEqual(searchShow(show.id, { q, limit: 500 }).map((c) => pick({ ...c })));
    }
    expect(searchPocket(copy, { q: "charizard" }).length).toBeGreaterThan(2);
  });

  it("applies the same filters, and counts the same booths", () => {
    const p = phone();
    const map = { cols: 10, rows: 6, booths: [{ label: "A1", x: 1, y: 1 }, { label: "A2", x: 2, y: 1 }, { label: "B2", x: 1, y: 3 }], landmarks: [{ kind: "entrance", x: 0, y: 5, w: 4, h: 1 }] };
    saveShowMap(organizer.id, show.id, map);
    p.sync();
    const ids = (l: { show_card_id: number }[]) => l.map((c) => c.show_card_id);
    for (const f of [{ category: "Basketball" }, { intent: "pc" as const }, { location: "off_site" as const }, { q: "1999", intent: "for_sale" as const, location: "on_floor" as const }]) {
      expect(ids(searchPocket(p.show, f))).toEqual(ids(searchShow(show.id, { ...f, limit: 500 })));
    }
    expect(p.show.map).toEqual(getShowMap(show.id));
    for (const q of ["charizard", "1999", ""]) expect(boothCounts(p.show.map!, searchPocket(p.show, { q }))).toEqual(searchShowBooths(show.id, p.show.map!, { q }).booths);
  });
});

describe("updates", () => {
  let ids: number[];
  beforeEach(() => {
    addCardsToCase(vendor.id, show.id, cards(vendor, { name: "Lugia", market_cents: 12_345 }, { name: "Ho-Oh" }, { name: "Celebi" }));
    addCardsToCase(rival.id, show.id, cards(rival, { name: "Mew" }));
    ids = searchShow(show.id).map((c) => c.show_card_id);
  });
  const find = (p: ReturnType<typeof phone>, name: string) => p.show.cards.find((c) => c.name === name);

  it("costs nothing when nothing changed, one part when a card sells, and one case when a vendor adds to it", () => {
    const p = phone();
    expect(p.sync()).toHaveLength(34);
    expect(p.sync()).toEqual([]);
    const lugia = getCase(p.show.vendors[0].id).find((c) => c.name === "Lugia")!;
    setStatus(vendor.id, lugia.show_card_id, "sold");
    expect(p.sync()).toEqual(["live"]);
    expect(find(p, "Lugia")).toMatchObject({ status: "sold", value: { cents: 12_345, source: "import" } });
    const reg = p.show.vendors[1].id;
    addCardsToCase(rival.id, show.id, cards(rival, { name: "Mewtwo" }));
    expect(p.sync().sort()).toEqual([`c${reg % 16}`, "live", `v${reg % 16}`].sort());
    expect(find(p, "Mewtwo")?.vendor_name).toBe("Rival");
    removeFromCase(vendor.id, lugia.show_card_id);
    p.sync();
    expect(find(p, "Lugia")).toBeUndefined();
    updateRegistration(rival.id, reg, { booth: "C3" });
    expect(p.sync()).toEqual(["hall"]);
    expect(find(p, "Mew")?.booth).toBe("C3");
  });

  it("notices a new market value, and one that is withdrawn", () => {
    const p = phone();
    p.sync();
    const mew = getCase(p.show.vendors[1].id)[0];
    const value = (cents: number | null, at: string) => getDb().prepare("UPDATE cards SET market_cents = ?, updated_at = ? WHERE id = ?").run(cents, at, mew.id);
    value(700, "2099-01-01T00:00:00.000Z");
    expect(p.sync()).toEqual([`v${p.show.vendors[1].id % 16}`]);
    expect(find(p, "Mew")?.value).toEqual({ cents: 700, source: "import", day: "2099-01-01" });
    value(null, "2099-01-01T00:00:01.000Z");
    p.sync();
    expect(find(p, "Mew")?.value).toBeNull();
  });

  it("answers from memory for a minute, and says how old the answer is", () => {
    const first = pocketUpdate(show.slug, null, T0)!;
    expect(first.age).toBe(0);
    setStatus(vendor.id, ids.find((id) => searchShow(show.id).find((c) => c.show_card_id === id)!.vendor_id === vendor.id)!, "sold");
    const prepare = vi.spyOn(getDb(), "prepare");
    expect(pocketUpdate(show.slug, first.token, T0 + 40_000)).toEqual({ body: null, token: first.token, age: 40 });
    expect(prepare).not.toHaveBeenCalled();
    prepare.mockRestore();
    expect(pocketUpdate(show.slug, first.token, T0 + POCKET_FRESH_MS)!.body).toContain('"live"');
  });

  it("sends everything to a phone with a copy in another format, or nonsense", () => {
    const { token } = pocketUpdate(show.slug, null, T0)!;
    expect(readToken(token)).not.toBeNull();
    for (const have of ["", "x", token.replace(/^\d+/, "0"), token.slice(1), `${token}x`]) {
      expect(Object.keys((JSON.parse(pocketUpdate(show.slug, have, T0)!.body!) as PocketUpdate).parts), have).toHaveLength(34);
    }
  });

  it("says which cards go together, and only the hall's part is sent for it", () => {
    const mine = cards(vendor, { name: "Mew" }, { name: "Muk" }, { name: "Onix" });
    addCardsToCase(vendor.id, show.id, mine, "on_floor");
    const p = phone();
    p.sync();
    const entries = getCase(p.show.vendors[0].id).filter((e) => mine.includes(e.id));
    makeLot(vendor.id, show.id, { name: "Two of them", showCardIds: entries.slice(0, 2).map((e) => e.show_card_id) }, new Date(T0));
    expect(p.sync()).toEqual(["hall"]);
    expect(entries.map((e) => p.show.cards.find((c) => c.show_card_id === e.show_card_id)!.lot)).toEqual([2, 2, 0]);
  });

  it("holds nothing private", () => {
    const id = cards(vendor, { name: "Noted", notes: "paid 40 at the last show", market_cents: 5 })[0];
    addCardsToCase(vendor.id, show.id, [id]);
    requestReservation(fan.id, ids[0], "SECRET-NOTE", "Saturday");
    const body = pocketUpdate(show.slug, null, (clock += POCKET_FRESH_MS))!.body!;
    for (const secret of ["example.com", "SECRET-NOTE", "paid 40", "Fan", "Organizer"]) expect(body).not.toContain(secret);
  });

  it("keeps only shows that are on or start within a week", () => {
    const at = (iso: string) => isPocketable(show, new Date(iso));
    expect([at("2026-05-29T12:00:00Z"), at("2026-05-30T12:00:00Z"), at("2026-06-07T23:00:00Z"), at("2026-06-08T01:00:00Z")]).toEqual([false, true, true, false]);
    expect(pocketUpdate("no-such-show")).toBeNull();
    expect(pocketUpdate(show.slug, null, Date.parse("2026-06-09T12:00:00Z"))).toBeNull();
  });
});

it("fits a few thousand cards in far less than a megabyte", () => {
  const names = ["Charizard", "Blastoise", "Michael Jordan", "Patrick Mahomes", "Black Lotus", "Pikachu", "Umbreon VMAX", "Ken Griffey Jr."];
  const sets = ["Base Set", "Evolving Skies", "Fleer", "Prizm", "Alpha", "Upper Deck", "Neo Genesis"];
  for (let v = 0; v < 40; v++) {
    const who = makeUser(`Vendor ${v}`);
    registerForShow(who.id, show.id, `C${v}`);
    addCardsToCase(who.id, show.id, cards(who, ...Array.from({ length: 100 }, (_, i) => ({
      name: `${names[(i * 7 + v) % 8]} ${(i * 7919 + v * 104729) % 9973}`, set_name: sets[(i + v) % 7], card_number: `${(i * 31 + v) % 250}/250`, year: 1980 + ((i * v) % 45),
      grader: i % 2 ? "PSA" : "", grade: i % 2 ? String(1 + (i % 10)) : "", cert_number: i % 2 ? String(40_000_000 + ((i * 7919 + v * 1_299_709) % 9_999_991)) : "", market_cents: 100 + ((i * 7907 + v * 611) % 90_000),
    }))));
  }
  const t = performance.now();
  const { body, token } = pocketUpdate(show.slug, null, T0)!;
  const took = performance.now() - t;
  const size = gzipSync(body!).length;
  const [sold] = searchShow(show.id, { limit: 1 });
  setStatus(sold.vendor_id, sold.show_card_id, "sold");
  const t2 = performance.now();
  const delta = pocketUpdate(show.slug, token, T0 + POCKET_FRESH_MS)!.body!;
  console.info(`4,000 cards: ${body!.length} bytes, ${size} compressed, built in ${took.toFixed(0)} ms; one sale: ${gzipSync(delta).length} bytes, ${(performance.now() - t2).toFixed(0)} ms`);
  expect(size).toBeLessThan(150_000);
  expect(gzipSync(delta).length).toBeLessThan(3_000);
}, 60_000);

describe("one person's own part", () => {
  it("has the walk and the holds of whoever asks, and nobody else's", () => {
    addCardsToCase(vendor.id, show.id, cards(vendor, { name: "Lugia" }, { name: "Celebi" }));
    const [celebi, lugia] = searchShow(show.id);
    addToWalk(fan.id, celebi.show_card_id, new Date(T0));
    requestReservation(fan.id, lugia.show_card_id, "", "Saturday");
    const mine = pocketMine(fan.id, show.slug, new Date(T0))!;
    expect(mine.owner).toBe(fan.id);
    expect(mine.stops).toHaveLength(1);
    expect(mine.stops[0].items.map((i) => i.show_card_id).sort()).toEqual([celebi.show_card_id, lugia.show_card_id].sort());
    expect(mine.holds).toEqual([{ show_card_id: lugia.show_card_id, confirmed: false, eta: "Saturday" }]);
    expect(pocketMine(rival.id, show.slug, new Date(T0))).toMatchObject({ owner: rival.id, stops: [], holds: [], wants: [], done: [] });
    // What they look for and where they have been, for the pages without signal: theirs only.
    createWant(fan.id, { query: "mew", min_grade: 8 });
    finishStop(fan.id, show.id, mine.stops[0].show_vendor_id, new Date(T0));
    const { show_vendor_id, vendor_name, booth, number } = mine.stops[0];
    expect(pocketMine(fan.id, show.slug, new Date(T0))).toMatchObject({ stops: [], wants: [{ query: "mew", detail: "Graded 8 or better" }], done: [{ show_vendor_id, vendor_name, booth, number }] });
    expect(pocketMine(rival.id, show.slug, new Date(T0))).toMatchObject({ wants: [], done: [] });
    expect(pocketMine(fan.id, show.slug, "2026-07-01")).toBeNull();
  });

  it("opens the installed app at the show that is on", () => {
    const at = new Date(T0);
    expect(todayPath(null, at)).toBe("/shows/big-show");
    const other = mkShow({ name: "Other Show" });
    expect(todayPath(null, at)).toBe("/shows");
    expect(todayPath(fan.id, at)).toBe("/shows");
    registerForShow(fan.id, other.id, "A1");
    expect(todayPath(fan.id, at)).toBe("/shows/other-show");
    expect(todayPath(null, "2026-08-01")).toBe("/shows");
  });
});

it("the copy on the phone says whose figure it is, as the page does", () => {
  const named = saveImport(vendor.id, "collectr", [imported({ name: "Mew", market_cents: 500, dedupe_key: "m1" })], "collectr 2026-06-01").cardIds;
  addCardsToCase(vendor.id, show.id, [...named, ...cards(vendor, { name: "Abra", market_cents: 700 }, { name: "Ditto" })]);
  const p = phone(); p.sync();
  expect(p.show.cards.map((c) => [c.name, c.value?.cents, c.value?.from]).sort()).toEqual([["Abra", 700, undefined], ["Ditto", undefined, undefined], ["Mew", 500, "collectr 2026-06-01"]]);
});
