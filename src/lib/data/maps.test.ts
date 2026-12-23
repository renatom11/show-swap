import { beforeEach, describe, expect, it } from "vitest";
import {
  MapChangedError, NotAllowedError, NotFoundError, ValidationError, addCardsToCase, bulkUpdateCase, createShow, getCase, getMapForEdit, getShowMap, mapVersion,
  registerForShow, saveImport, saveShowMap, searchShowBooths,
} from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, imported, makeUser } from "./testkit";

const LAYOUT = { cols: 10, rows: 8, booths: [{ label: "A1", x: 1, y: 1 }, { label: "A2", x: 2, y: 1 }, { label: "B14", x: 1, y: 3 }], landmarks: [] };

beforeEach(freshDb);

function setUp() {
  const organizer = makeUser("Org");
  const show = createShow(organizer.id, { name: "Map Show", starts_on: "2027-01-02" });
  return { organizer, show };
}

describe("saving a map", () => {
  it("stores the checked layout, and replaces it", () => {
    const { organizer, show } = setUp();
    expect(getShowMap(show.id)).toBeNull();
    saveShowMap(organizer.id, show.id, { ...LAYOUT, junk: "<script>" });
    expect(getShowMap(show.id)).toEqual(LAYOUT);
    saveShowMap(organizer.id, show.id, { ...LAYOUT, booths: LAYOUT.booths.slice(0, 1) });
    expect(getShowMap(show.id)?.booths).toHaveLength(1);
  });
  it("is for the organizer only", () => {
    const { organizer, show } = setUp();
    const other = makeUser("Other");
    expect(() => saveShowMap(other.id, show.id, LAYOUT)).toThrow(NotAllowedError);
    expect(() => getMapForEdit(other.id, show.id)).toThrow(NotAllowedError);
    expect(() => saveShowMap(organizer.id, 999, LAYOUT)).toThrow(NotFoundError);
    expect(getShowMap(show.id)).toBeNull();
  });
  it("keeps the old map when the new one is refused", () => {
    const { organizer, show } = setUp();
    saveShowMap(organizer.id, show.id, LAYOUT);
    expect(() => saveShowMap(organizer.id, show.id, { ...LAYOUT, cols: 9999 })).toThrow(ValidationError);
    expect(getShowMap(show.id)).toEqual(LAYOUT);
  });
  it("does not write over what somebody else saved since it was opened, unless told to", () => {
    const { organizer, show } = setUp();
    const mine = { ...LAYOUT, booths: LAYOUT.booths.slice(0, 1) };
    const [a, b] = [mapVersion(organizer.id, show.id), mapVersion(organizer.id, show.id)];
    saveShowMap(organizer.id, show.id, LAYOUT, a);
    expect(() => saveShowMap(organizer.id, show.id, mine, b)).toThrow(MapChangedError);
    expect(getShowMap(show.id)).toEqual(LAYOUT);
    // Both drew the same thing: nothing to warn about.
    expect(saveShowMap(organizer.id, show.id, LAYOUT, b)).toEqual(LAYOUT);
    expect(saveShowMap(organizer.id, show.id, mine, mapVersion(organizer.id, show.id))).toEqual(mine);
    expect(() => saveShowMap(organizer.id, show.id, { ...LAYOUT, booths: [] }, a + "x")).toThrow(MapChangedError);
    expect(saveShowMap(organizer.id, show.id, LAYOUT)).toEqual(LAYOUT);
    expect(() => mapVersion(makeUser("Other").id, show.id)).toThrow(NotAllowedError);
  });
  it("without booths it is not public yet, and an empty layout removes it", () => {
    const { organizer, show } = setUp();
    saveShowMap(organizer.id, show.id, { ...LAYOUT, booths: [], landmarks: [{ kind: "stage", x: 0, y: 0, w: 5, h: 2 }] });
    expect(getShowMap(show.id)).toBeNull();
    expect(getMapForEdit(organizer.id, show.id)?.landmarks).toHaveLength(1);
    expect(saveShowMap(organizer.id, show.id, { ...LAYOUT, booths: [] })).toBeNull();
    expect(getMapForEdit(organizer.id, show.id)).toBeNull();
  });
  it("a stored layout that cannot be read counts as no map", () => {
    const { show } = setUp();
    for (const layout of ["{oops", '{"cols":1}']) {
      getDb().prepare("INSERT OR REPLACE INTO show_maps (show_id, layout, updated_at) VALUES (?, ?, '')").run(show.id, layout);
      expect(getShowMap(show.id)).toBeNull();
    }
  });
});

describe("searchShowBooths", () => {
  it("counts cards at each booth, however the vendor wrote it", () => {
    const { organizer, show } = setUp();
    const map = saveShowMap(organizer.id, show.id, LAYOUT)!;
    const vendor = (booth: string, names: string[]) => {
      const u = makeUser(booth || "none");
      const reg = registerForShow(u.id, show.id, booth);
      const { cardIds } = saveImport(u.id, "generic", names.map((name, i) => imported({ name, dedupe_key: `${name}${i}` })));
      addCardsToCase(u.id, show.id, cardIds);
      return { u, entries: getCase(reg.id) };
    };
    const a = vendor("booth b-14", ["Pikachu", "Pikachu", "Pikachu", "Mew"]);
    vendor("A1/A2", ["Pikachu"]);
    vendor("Z9", ["Pikachu"]);
    vendor("", ["Pikachu", "Pikachu"]);
    const pikachu = a.entries.filter((e) => e.name === "Pikachu");
    bulkUpdateCase(a.u.id, [pikachu[0].show_card_id], { status: "sold" });
    bulkUpdateCase(a.u.id, [pikachu[1].show_card_id], { location: "off_site" });
    expect(searchShowBooths(show.id, map, { q: "pikachu" })).toEqual({ booths: { B14: 1, A1: 1, A2: 1 }, elsewhere: 3 });
    expect(searchShowBooths(show.id, map, { q: "mew" })).toEqual({ booths: { B14: 1 }, elsewhere: 0 });
    expect(searchShowBooths(show.id, map, { q: "zzz" })).toEqual({ booths: {}, elsewhere: 0 });
  });
});
