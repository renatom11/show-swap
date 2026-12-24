// getCaseEntries keeps what it has read of a case. It must still say what the tables say.
import { beforeEach, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, createShow, getCaseEntries, getCaseEntry, getRegistration, registerForShow, removeFromCase, saveImport, setLocation, setStatus, updateCard, updateProfile, updateRegistration,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";
import { tx } from "./util";

let show: Show, ann: User, bo: User, ids: number[], cards: number[];
const read = () => getCaseEntries(ids);
const truth = () => ids.flatMap((id) => getCaseEntry(id) ?? []);

beforeEach(() => {
  freshDb();
  show = createShow(makeUser("Org").id, { name: "S", starts_on: "2026-07-01", ends_on: "2026-07-02" });
  [ann, bo] = ["Ann", "Bo"].map((n) => makeUser(n));
  cards = [ann, bo].flatMap((v) => {
    registerForShow(v.id, show.id, `${v.name}1`);
    const c = saveImport(v.id, "generic", [imported({ name: `Mew of ${v.name}` }), imported({ name: `Abra of ${v.name}` })]).cardIds;
    addCardsToCase(v.id, show.id, c);
    return c;
  });
  ids = (getDb().prepare("SELECT id FROM show_cards ORDER BY id DESC").all() as { id: number }[]).map((r) => r.id);
  expect(read()).toHaveLength(4);
});

it("says what the tables say after every kind of change", () => {
  const reg = getRegistration(ann.id, show.id)!.id, annsLast = ids[2];
  const changes: Record<string, () => unknown> = {
    sale: () => setStatus(ann.id, annsLast, "sold"),
    move: () => setLocation(bo.id, ids[0], "behind_case"),
    "card edited": () => updateCard(ann.id, cards[0], { name: "Muk", notes: "new" }),
    "new name": () => updateProfile(bo.id, { name: "Bob" }),
    "new booth": () => updateRegistration(ann.id, reg, { booth: "Z9" }),
    "card out": () => removeFromCase(ann.id, annsLast),
    "case taken down": () => getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?").run(reg),
    "and back": () => getDb().prepare("UPDATE show_vendors SET removed_at = '' WHERE id = ?").run(reg),
    "account gone": () => getDb().prepare("DELETE FROM users WHERE id = ?").run(bo.id),
  };
  for (const [what, change] of Object.entries(changes)) {
    const before = JSON.stringify(read());
    change();
    expect(read(), what).toEqual(truth());
    expect(JSON.stringify(read()), what).not.toBe(before);
  }
});

it("keeps nothing of a change that was taken back, nor of a caller's own changes", () => {
  expect(() => tx(() => { setStatus(ann.id, ids[2], "sold"); expect(read()[2].status).toBe("sold"); throw new Error("no"); })).toThrow("no");
  expect(read()[2].status).toBe("available");
  read()[2].name = "mine";
  expect(read()).toEqual(truth());
  expect(getCaseEntries([ids[1], 9999, ids[1]]).map((e) => e.show_card_id)).toEqual([ids[1], ids[1]]);
});
