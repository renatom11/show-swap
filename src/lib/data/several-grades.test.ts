// "PSA 9 or 10" and two sports, in the show, over all shows and in the copy without signal: the same cards each time.
import { beforeAll, expect, it } from "vitest";
import { addCardsToCase, askEveryShow, askingAt, countShowSearch, createShow, narrowSearch, pocketUpdate, registerForShow, saveImport, searchShow } from "@/lib/data";
import { askPocket } from "@/lib/pocket/find";
import { unpack, type PocketShow, type PocketUpdate } from "@/lib/pocket/format";
import { searchFor, understand } from "@/lib/search/ask";
import { hasWish, readWishes } from "@/lib/search/wishes";
import type { Show } from "@/lib/types";
import { freshDb, imported, makeUser } from "./testkit";

let show: Show, copy: PocketShow;
beforeAll(() => {
  freshDb();
  show = createShow(makeUser("Org").id, { name: "Expo", starts_on: "2030-01-10" });
  const ann = makeUser("Ann");
  registerForShow(ann.id, show.id, "A05");
  const rows = [
    ["B8", "Basketball", "PSA", "8", "33"], ["B9", "Basketball", "PSA", "9", "33"], ["B10", "Basketball", "PSA", "10", "33"], ["Bb95", "Basketball", "BGS", "9.5", "33"], ["Braw", "Basketball", "", "", "9"],
    ["F8", "Football", "PSA", "8", "33"], ["F9", "Football", "PSA", "9", "33"], ["F10", "Football", "PSA", "10", "33"], ["Fc10", "Football", "CGC", "10", "33"],
    ["P9", "Pokemon", "PSA", "9", "10/102"], ["Pno9", "Pokemon", "PSA", "7", "9/10"], ["Pikachu", "Pokemon", "", "", "9/10"], ["Charizard", "Pokemon", "", "", "4"],
  ];
  addCardsToCase(ann.id, show.id, saveImport(ann.id, "collectr", rows.map(([name, category, grader, grade, card_number]) => imported({ name, category, grader, grade, card_number, dedupe_key: name }))).cardIds);
  copy = unpack((JSON.parse(pocketUpdate(show.slug, "", new Date("2030-01-09T12:00:00Z").getTime())!.body!) as PocketUpdate).parts);
});
const list = (cards: readonly { name: string }[]) => cards.map((c) => c.name).sort().join(" ");
/** What the page of the show lists, as the page works it out. */
function here(q: string, address = "") {
  const p = new URLSearchParams(address), chosen = readWishes((n) => p.get(n) ?? ""), category = p.get("category") ?? "", kinds = category ? category.split(",") : undefined;
  const base = { q, category: kinds?.length === 1 ? category : "" }, at = askingAt(show.id), first = narrowSearch(show.id, base, { ...chosen, ...(kinds && kinds.length > 1 && { kinds }) });
  const u = understand(q, countShowSearch(show.id, first.filters) > 0 || (hasWish(chosen) && at.finds(q)), at);
  return list(searchShow(show.id, narrowSearch(show.id, { ...base, q: searchFor(u) }, { ...chosen, ...(kinds && kinds.length > 1 && { kinds }), ...u.wishes }).filters));
}
const phone = (q: string, address = "") => { const p = new URLSearchParams(address); return list(askPocket(copy, { q, category: p.get("category") ?? "" }, false, readWishes((n) => p.get(n) ?? "")).cards); };
const everywhere = (q: string) => list(askEveryShow(q, 50, { today: "2030-01-09", now: new Date("2030-01-09T12:00:00Z") } as never).found.flatMap((f) => f.entries));

it.each([
  ...["psa 9 or 10", "psa 9 10", "psa 9/10", "psa 9+", "psa 9 and up"].map((q) => [q, "B10 B9 F10 F9 P9"]),
  ["basketball football psa 9 or 10", "B10 B9 F10 F9"], ["basketball psa 9+", "B10 B9"], ["basketball football 9+", "B10 B9 Bb95 F10 F9 Fc10"], ["graded 10", "B10 F10 Fc10"],
  ["pikachu or charizard", "Charizard Pikachu"], ["pikachu 9/10", "Pikachu"], ["9/10", "P9 Pikachu Pno9"],
])("%s", (q, cards) => expect([here(q), phone(q), everywhere(q)]).toEqual([cards, cards, cards]));
it("is what the sports and the grades find one by one", () => {
  const each = ["basketball psa 9", "basketball psa 10", "football psa 9", "football psa 10"].flatMap((q) => here(q).split(" "));
  expect(here("basketball football psa 9 or 10")).toBe(each.sort().join(" "));
});
it("holds with the filters of the page, the old address too", () => {
  for (const [address, cards] of [
    ["graded=1", "B10 B8 B9 Bb95 F10 F8 F9 Fc10 P9 Pno9"], ["graded=9-up", "B10 B9 Bb95 F10 F9 Fc10 P9"], ["graded=10", "B10 F10 Fc10"], ["category=Basketball,Football&graded=10", "B10 F10 Fc10"], ["category=Basketball&graded=psa-9-10", "B10 B9"],
  ]) expect([here("", address), phone("", address)], address).toEqual([cards, cards]);
});
