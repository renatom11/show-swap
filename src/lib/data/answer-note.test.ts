// "Ask about corners, creases, centering and back": the question, and the answer in the note only when the vendor puts it there.
import { beforeEach, describe, expect, it } from "vitest";
import { asksCondition, conditionAsk, withQuestion } from "@/lib/condition-ask";
import type { User } from "@/lib/types";
import * as D from "./index";
import { freshDb, makeUser } from "./testkit";

let vendor: User, nina: User, reg: number, show: number;
const ANSWER = "Corners sharp, one light crease on the back.";
const entry = (name: string) => D.getCase(reg).find((e) => e.name === name)!;
/** Nina asks about a card, and the vendor answers. */
function talk(name: string, question = conditionAsk(name), answers = [ANSWER]) {
  const t = D.getOrCreateThread(nina.id, vendor.id, { showId: show, showCardId: entry(name).show_card_id }).id;
  D.sendMessage(nina.id, t, question);
  return { t, ids: answers.map((a) => D.sendMessage(vendor.id, t, a).id) };
}
const offers = (t: number, name: string, who = vendor) => [...D.answersForNote(who.id, entry(name), D.getThread(who.id, t).messages)];

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vault"); nina = makeUser("Nina");
  const s = D.createShow(vendor.id, { name: "Hall", starts_on: D.todayIso() });
  show = s.id;
  reg = D.registerForShow(vendor.id, show, "A1").id;
  D.addCardsToCase(vendor.id, show, [D.createCard(vendor.id, { name: "Mewtwo", notes: "From my own binder" }).id, D.createCard(vendor.id, { name: "Lugia", grader: "PSA", grade: "9" }).id]);
});

describe("the question in the field", () => {
  const q = conditionAsk("Mays");
  it("is there every time, under what was begun there and never instead of it", () => {
    expect(withQuestion("", q)).toBe(q);
    expect(withQuestion("Is it still", q)).toBe(`Is it still\n${q}`);
    expect(withQuestion(`${q} And the back?`, q)).toBe(`${q} And the back?`);
    expect(withQuestion("Is it still ")).toBe("Is it still ");
  });
});

describe("an answer about a raw card", () => {
  it("stands in the note only once the vendor puts it there, and goes out again", () => {
    expect(asksCondition(conditionAsk("Mewtwo"))).toBe(true);
    const { t, ids: [id] } = talk("Mewtwo");
    expect(entry("Mewtwo").notes).toBe("From my own binder");
    expect(offers(t, "Mewtwo")).toEqual([[id, false]]);
    expect(offers(t, "Mewtwo", nina)).toEqual([]);
    D.putInNote(vendor.id, id, true); D.putInNote(vendor.id, id, true);
    expect(entry("Mewtwo").notes).toBe(`From my own binder\n\n${ANSWER}`);
    expect(offers(t, "Mewtwo")).toEqual([[id, true]]);
    // A later answer is offered as well.
    const later = D.sendMessage(vendor.id, t, "Centering is 60/40.").id;
    expect(offers(t, "Mewtwo")).toEqual([[id, true], [later, false]]);
    D.putInNote(vendor.id, id, false);
    expect(entry("Mewtwo").notes).toBe("From my own binder");
  });
  it("is not offered on a graded card, without such a question, with a price in it, or once the card went", () => {
    const graded = talk("Lugia");
    expect(offers(graded.t, "Lugia")).toEqual([]);
    expect(() => D.putInNote(vendor.id, graded.ids[0], true)).toThrow("graded");
    const hello = talk("Mewtwo", "When are you there?", ["All day"]);
    expect(offers(hello.t, "Mewtwo")).toEqual([]);
    const { t, ids: [priced, id] } = talk("Mewtwo", "Any creases?", ["None, $40", ANSWER]);
    expect(() => D.putInNote(vendor.id, priced, true)).toThrow("Leave out the price");
    D.setStatus(vendor.id, entry("Mewtwo").show_card_id, "sold");
    expect(offers(t, "Mewtwo")).toEqual([]);
    expect(() => D.putInNote(vendor.id, id, true)).toThrow();
  });
  it("takes nobody else's words", () => {
    const { t, ids: [id] } = talk("Mewtwo"), question = D.getThread(nina.id, t).messages[0].id;
    expect(() => D.putInNote(nina.id, id, true)).toThrow();
    expect(() => D.putInNote(vendor.id, question, true)).toThrow();
    expect(entry("Mewtwo").notes).toBe("From my own binder");
  });
});
