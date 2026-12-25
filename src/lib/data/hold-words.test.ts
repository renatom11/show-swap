// Every sentence that an answer to a hold or a trade can be, read back as a sign: src/lib/hold-words.ts goes by the words of ./hold-news.ts and ./trades.ts.
import { beforeEach, describe, expect, it } from "vitest";
import { signsOf } from "@/lib/hold-words";
import type { User } from "@/lib/types";
import {
  acceptTrade, addCardsToCase, answerTogether, cancelTrade, completeTrade, confirmReservation, createShow, declineReservation, declineTrade, getCase, getThread, leaveShow, listNotifications, markNotificationsRead, newsOf, proposeTrade, registerForShow, requestReservation,
  requestTogether, removeFromCase, saveImport, setStatus, todayIso,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

let fan: User, vendor: User, show: number, id: (name: string) => number;
beforeEach(() => {
  freshDb();
  fan = makeUser("Omar"); vendor = makeUser("Hardwood Slabs");
  show = createShow(makeUser("Org").id, { name: "Hall for You", starts_on: todayIso() }).id;
  const reg = registerForShow(vendor.id, show, "C03").id;
  addCardsToCase(vendor.id, show, saveImport(vendor.id, "generic", ["Cade", "Barry", "Jordan"].map((name) => imported({ name, grader: "PSA", grade: "10", intent: "sale_or_trade" }))).cardIds);
  id = (name) => getCase(reg).find((c) => c.name === name)!.show_card_id;
});
const last = () => listNotifications(fan.id)[0], signs = () => signsOf(last().text).map((s) => `${s.yes ? "yes" : "no"}, ${s.label}: ${s.card}`);
const ask = (name: string) => requestReservation(fan.id, id(name)).id;

it("tells a yes from a no, each with its card, and both in one answer", () => {
  confirmReservation(vendor.id, ask("Cade"));
  expect(signs()).toEqual(["yes, On hold for you: Cade PSA 10"]);
  declineReservation(vendor.id, ask("Barry"));
  expect(signs()).toEqual(["no, Not held: Barry PSA 10"]);
  // What the line on every page has: both.
  expect(newsOf(fan.id).holds.map((h) => signsOf(h.text)[0].yes)).toEqual([false, true]);
  declineReservation(vendor.id, ask("Cade"));
  expect(signs()).toEqual(["no, Hold ended: Cade PSA 10"]);
  const both = requestTogether(fan.id, [id("Barry"), id("Jordan")]).map((r) => r.id);
  answerTogether(vendor.id, both, [both[1]]);
  expect(signs()).toEqual(["yes, On hold for you: Jordan PSA 10", "no, Not held: Barry PSA 10"]);
});
it("reads what became of a card in every other way", () => {
  confirmReservation(vendor.id, ask("Cade")); ask("Barry"); ask("Jordan");
  setStatus(vendor.id, id("Cade"), "sold");
  expect(signs()).toEqual(["no, Hold ended: Cade PSA 10"]);
  removeFromCase(vendor.id, id("Barry"));
  expect(signs()).toEqual(["no, Not held: Barry PSA 10"]);
  leaveShow(vendor.id, show);
  expect(signs()).toEqual(["no, Not held: Jordan PSA 10"]);
  expect(signsOf("Cade is not gone after all. Vault has your question about it again: Hall, booth C03.")).toEqual([]);
});
it("announces a refused trade the same way, until it is put away, and not to whoever refused", () => {
  const [mine] = saveImport(fan.id, "generic", [imported({ name: "Luka", intent: "for_trade" })]).cardIds;
  const t = proposeTrade(fan.id, { showId: show, vendorId: vendor.id, attendeeCards: [mine], vendorCards: [id("Cade")] } as never);
  declineTrade(vendor.id, t.id);
  expect(signs()).toEqual(["no, Trade refused: Cade PSA 10"]);
  expect(last()).toMatchObject({ kind: "trade", href: `/inbox/${t.thread_id}`, text: "Hardwood Slabs said no to your trade for Cade PSA 10." });
  expect(newsOf(fan.id).holds.map((h) => h.text)).toEqual([last().text]);
  expect(newsOf(vendor.id).holds).toEqual([]);
  getThread(fan.id, t.thread_id);
  expect(newsOf(fan.id).holds).toHaveLength(1);
  markNotificationsRead(fan.id, [last().id]);
  expect(newsOf(fan.id).holds).toEqual([]);
});

describe("a trade that is agreed", () => {
  const offer = (name: string) => proposeTrade(fan.id, { attendeeCards: saveImport(fan.id, "generic", [imported({ name: `My ${name}`, intent: "for_trade" })]).cardIds, vendorCards: [id(name)] });
  const about = (u: User) => listNotifications(u.id).filter((n) => /your trade/.test(n.text)).map((n) => n.text);
  it("is told once, with its booth, in Alerts and in the line on every page, beside one that was refused", () => {
    const yes = offer("Cade");
    acceptTrade(vendor.id, yes.id);
    expect(signs()).toEqual(["yes, Trade agreed: Cade PSA 10, booth C03"]);
    expect(last()).toMatchObject({ kind: "trade", href: `/inbox/${yes.thread_id}`, read_at: null });
    declineTrade(vendor.id, offer("Barry").id);
    expect(newsOf(fan.id).holds.map((h) => signsOf(h.text)[0].label)).toEqual(["Trade refused", "Trade agreed"]);
    // The hold that comes with it says nothing of its own, and whoever agreed hears nothing.
    expect(listNotifications(fan.id).filter((n) => n.kind === "hold")).toEqual([]);
    expect(newsOf(vendor.id).holds).toEqual([]);
    markNotificationsRead(fan.id, listNotifications(fan.id).map((n) => n.id));
    expect(newsOf(fan.id).holds).toEqual([]);
  });
  it("takes the place of an earlier no to a hold on the same card, and of no other", () => {
    declineReservation(vendor.id, ask("Cade")); declineReservation(vendor.id, ask("Jordan"));
    const t = offer("Cade");
    expect(newsOf(fan.id).holds).toHaveLength(2);
    acceptTrade(vendor.id, t.id);
    expect(newsOf(fan.id).holds.map((h) => signsOf(h.text)[0]).map((s) => `${s.label}: ${s.card}`).sort()).toEqual(["Not held: Jordan PSA 10", "Trade agreed: Cade PSA 10, booth C03"]);
  });
  it("does not go on saying so when it was called off or is done", () => {
    const off = offer("Cade");
    acceptTrade(vendor.id, off.id); cancelTrade(vendor.id, off.id);
    expect(about(fan)).toEqual(["Hardwood Slabs stopped your trade for Cade PSA 10."]);
    expect(signsOf("Hardwood Slabs called off your trade for Cade PSA 10.")[0].label).toBe("Trade stopped"); // an alert from before the easier word
    expect(signs()).toEqual(["no, Trade stopped: Cade PSA 10"]);
    const mine = offer("Barry");
    acceptTrade(vendor.id, mine.id); cancelTrade(fan.id, mine.id);
    expect(about(fan)).toHaveLength(1);
    expect(newsOf(vendor.id).holds.map((h) => signsOf(h.text)[0].label)).toEqual(["Trade stopped"]);
    const done = offer("Jordan");
    acceptTrade(vendor.id, done.id); completeTrade(vendor.id, done.id);
    expect(listNotifications(fan.id).filter((n) => /said yes/.test(n.text))).toEqual([]);
  });
});
