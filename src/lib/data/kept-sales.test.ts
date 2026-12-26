// A sold card stays sold when its place in the case goes, and the day's list of sales: ./kept-sales.ts, ./sold-list.ts.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { matchImport, rowsByKey } from "./import-match";
import * as D from "./index";
import { freshDb, imported, makeUser } from "./testkit";
import { unavailableCollectionCards } from "./trades";

let sam: User, lena: User, boss: User, show: Show, next: Show, own: Show, slab: number, line: number;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const reg = (s = show) => D.getRegistration(sam.id, s.id)!.id;
const entry = (card: number, s = show) => D.getCase(reg(s)).find((e) => e.id === card)!.show_card_id;
const status = (card: number, s = show) => D.getCase(reg(s)).find((e) => e.id === card)?.status;
const left = () => D.getCard(line)!.quantity;
const csv = (who = sam, s = show) => D.soldCsv(who.id, s)?.replace("\uFEFF", "").trimEnd().split("\r\n") ?? null;
const pickable = (s = next) => D.listMyCards(sam.id, { notAtShow: s.id }).map((c) => c.id).sort();

beforeEach(() => {
  freshDb();
  sam = makeUser("Sam"); lena = makeUser("Lena"); boss = makeUser("Priya");
  show = D.createShow(boss.id, { name: "Hall", starts_on: day(0), ends_on: day(1), timezone: "UTC" });
  next = D.createShow(boss.id, { name: "Next", starts_on: day(20), ends_on: day(20), timezone: "UTC" });
  own = D.createShow(sam.id, { name: "Sam's own", starts_on: day(0), ends_on: day(0), timezone: "UTC" });
  for (const s of [show, next, own]) D.registerForShow(sam.id, s.id, "A1");
  slab = D.createCard(sam.id, { name: "Jordan", category: "Basketball", set_name: "Fleer", card_number: "57", grader: "PSA", grade: "8", cert_number: "12345678" }).id;
  line = D.createCard(sam.id, { name: "Griffey", category: "Baseball", set_name: "Upper Deck", card_number: "1", condition: "NM", quantity: 8 }).id;
});

const WAYS: [string, () => void, () => Show][] = [
  ["leaving the show", () => D.leaveShow(sam.id, show.id), () => show],
  ["leaving after the organizer took the table off", () => { D.takeOff(boss.id, reg()); D.leaveShow(sam.id, show.id); D.letBack(boss.id, (getDb().prepare("SELECT id FROM show_vendors WHERE user_id = ? AND show_id = ?").get(sam.id, show.id) as { id: number }).id); }, () => show],
  ["taking the cards out", () => { for (const e of D.getCase(reg())) D.removeFromCase(sam.id, e.show_card_id); }, () => show],
  ["taking many out at once", () => void D.removeManyFromCase(sam.id, D.getCase(reg()).map((e) => e.show_card_id)), () => show],
  ["deleting the show", () => D.deleteShow(sam.id, own.id), () => own],
];
describe("a sale outlives its place in the case", () => {
  for (const [how, go, where] of WAYS) {
    it(`${how}: still sold everywhere, seven left, and it can be undone`, () => {
      const at = where();
      D.addCardsToCase(sam.id, at.id, [slab, line]);
      D.setStatus(sam.id, entry(slab, at), "sold"); D.setStatus(sam.id, entry(line, at), "sold");
      const before = pickable();
      go();
      expect([pickable(), left()]).toEqual([before, 7]);
      expect(before).toEqual([line]);
      expect(D.wentOf(sam.id, [slab, line])).toEqual(new Map([[slab, { as: "sold", sold: 1, traded: 0 }], [line, { as: null, sold: 1, traded: 0 }]]));
      expect(D.addCardsToCase(sam.id, next.id, [slab])).toMatchObject({ added: 0, skippedSold: 1 });
      expect(unavailableCollectionCards([slab]).get(slab)).toBe("has been sold");
      expect(D.sellableIds(sam.id)).toEqual([line]);
      // Undone in My cards, one after the other.
      expect([D.outOfCase(sam.id, slab), D.outOfCase(sam.id, line)]).toEqual([slab, expect.any(Number)]);
      expect(() => D.notSold(lena.id, slab)).toThrow(/someone else/);
      D.notSold(sam.id, slab); D.notSold(sam.id, line);
      expect([left(), pickable(), D.wentOf(sam.id, [slab, line]).size]).toEqual([8, [slab, line], 0]);
      expect(D.addCardsToCase(sam.id, next.id, [slab, line])).toMatchObject({ added: 2 });
      expect(() => D.notSold(sam.id, slab)).toThrow(/not marked sold/);
    });
  }
  it("joining again: the sold cards are in the case as they were, and Undo works there", () => {
    D.addCardsToCase(sam.id, show.id, [slab, line]);
    D.setStatus(sam.id, entry(slab), "sold"); D.setStatus(sam.id, entry(line), "traded");
    const was = csv();
    D.leaveShow(sam.id, show.id);
    expect(D.salesKept(sam.id, show.id)).toBe(2);
    expect(csv()).toEqual(was);
    D.registerForShow(sam.id, show.id, "A1");
    expect(status(slab)).toBe("sold");
    // The line itself waits to be put in again, as every card that was for sale.
    expect(D.getCase(reg()).filter((e) => e.copy_of === line).map((e) => e.status)).toEqual(["traded"]);
    expect([left(), csv()]).toEqual([7, was]);
    expect(D.listVendors(show.id).find((v) => v.user_id === sam.id)!.card_count).toBe(1);
    for (const e of D.getCase(reg())) D.setStatus(sam.id, e.show_card_id, "available");
    expect([status(slab), left(), D.wentOf(sam.id, [slab, line]).size]).toEqual(["available", 8, 0]);
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM sales_kept").get() as { n: number }).n).toBe(0);
  });
  it("marked in two cases it is one sale: undone in the one that is left, it is undone", () => {
    for (const s of [show, next]) D.addCardsToCase(sam.id, s.id, [slab]);
    D.setStatus(sam.id, entry(slab), "sold");
    expect(status(slab, next)).toBe("sold");
    D.leaveShow(sam.id, show.id);
    expect([status(slab, next), D.outOfCase(sam.id, slab)]).toEqual(["sold", null]);
    expect([csv()!.length, csv(sam, next)!.length]).toEqual([4, 3]);
    D.setStatus(sam.id, entry(slab, next), "available");
    expect([D.wentOf(sam.id, [slab]).size, pickable(own)]).toEqual([0, [slab, line]]);
  });
  it("an import does not bring it back", () => {
    const file = [imported({ name: "Pikachu", quantity: 1 })];
    const { cardIds: [id] } = D.saveImport(sam.id, "manual", file);
    D.addCardsToCase(sam.id, show.id, [id]);
    D.setStatus(sam.id, entry(id), "sold");
    const gone = () => [...rowsByKey(sam.id, "manual").values()].find((r) => r.id === id)!.gone;
    expect(gone()).toBe(1);
    D.leaveShow(sam.id, show.id);
    expect(gone()).toBe(1);
    expect(matchImport(rowsByKey(sam.id, "manual"), file).length).toBe(1);
  });
});

describe("the day's list", () => {
  const cells = (r: string) => r.split(",");
  const help = () => {
    D.openHelp(sam.id, show.id);
    D.joinHelp(lena.id, show.id, D.myHelp(sam.id, show.id)!.code!.code);
  };
  const helpId = () => D.helpDesk(lena.id, show.id)!.id;
  const lenaSells = (tap: string) => D.helpAct(lena.id, { help: helpId(), act: "sold", ref: entry(line), sure: false, say: String(left()), tap, ageMs: 0 });
  it("two by Lena and one by Sam: the right copies and names, and one undone is not in it", () => {
    D.addCardsToCase(sam.id, show.id, [slab, line]);
    help();
    lenaSells("t1"); lenaSells("t2");
    D.setStatus(sam.id, entry(line), "sold");
    const wrong = D.setStatus(sam.id, entry(line), "sold").id;
    D.setStatus(sam.id, wrong, "available");
    const rows = csv()!, head = cells(rows[0]);
    expect(head).toEqual(["Date", "Time", "Card", "Set", "Number", "Grade or condition", "Copies", "Sold or traded", "Marked by", "Date and time to sort by"]);
    // The time as it is read, and a column that a spreadsheet sorts rightly.
    for (const r of rows.slice(1).map(cells).filter((c) => c[0])) { expect(r[1]).toMatch(/^\d{1,2}:\d\d [AP]M$/); expect(r[9]).toMatch(new RegExp(`^${r[0]} \\d\\d:${r[1].split(/[: ]/)[1]}$`)); }
    const by = new Map<string, number>();
    for (const r of rows.slice(1).map(cells).filter((c) => c[0])) { expect([r[2], r[3], r[4], r[5], r[7]]).toEqual(["Griffey", "Upper Deck", "1", "NM", "Sold"]); by.set(r[8], (by.get(r[8]) ?? 0) + Number(r[6])); }
    expect(by).toEqual(new Map([["Lena", 2], ["Sam", 1]]));
    expect(rows.at(-1)).toBe(",,Copies in all,,,,3,,,");
    // Sold by Lena, undone, and sold again by Sam: it is Sam's.
    for (const e of D.getCase(reg()).filter((e) => e.copy_of)) D.setStatus(sam.id, e.show_card_id, "available");
    D.setStatus(sam.id, entry(line), "sold");
    expect(cells(csv()![1])[8]).toBe("Sam");
    // Only the vendor's, also for whoever helps, and helped.
    expect([csv(lena), csv(boss)]).toEqual([null, null]);
    D.stopHelp(sam.id, helpId());
    expect(D.helpDesk(lena.id, show.id)).toBeNull();
    expect(csv(lena)).toBeNull();
  });
  it("a text that starts like a formula is only a text", () => {
    const bad = D.createCard(sam.id, { name: "=HYPERLINK(\"http://x\",\"y\")", category: "Baseball", set_name: "+1", card_number: "@A1", condition: "-2" }).id;
    D.addCardsToCase(sam.id, show.id, [bad]);
    D.setStatus(sam.id, entry(bad), "traded");
    expect(csv()![1].split(",").slice(2, -1).join(",")).toBe(`"'=HYPERLINK(""http://x"",""y"")",'+1,'@A1,'-2,1,Traded,Sam`);
  });
  it("the booth is in it for a shop with several tables only", () => {
    D.addCardsToCase(sam.id, show.id, [slab]);
    D.setStatus(sam.id, entry(slab), "sold");
    for (const [booth, column] of [["A1", false], ["", false], ["Table 12", false], ["Card-King 4", false], ["B14 / B15", true], ["B14 and B15", true], ["B14-B16", true]] as const) {
      getDb().prepare("UPDATE show_vendors SET booth = ? WHERE id = ?").run(booth, reg());
      expect(cells(csv()![0]).includes("Booth"), booth).toBe(column);
      if (column) expect(cells(csv()![1])[cells(csv()![0]).indexOf("Booth")]).toBe(booth);
    }
  });
  it("another day's sales are on that day's list, and after the show there is one of all days", () => {
    D.addCardsToCase(sam.id, show.id, [slab, line]);
    D.setStatus(sam.id, entry(slab), "sold"); D.setStatus(sam.id, entry(line), "sold");
    const at = (n: number) => D.soldCsv(sam.id, show, new Date(Date.now() + n * 86_400_000))!.trimEnd().split("\r\n").length - 3;
    expect([at(0), at(1), at(5)]).toEqual([2, 0, 2]);
  });
});
