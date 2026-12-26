// VICTOR-25, VICTOR-26: another slab than agreed, said after a yes, and an account that is deleted while a trade is not settled.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const at = vi.hoisted(() => ({ me: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/trades", useSearchParams: () => new URLSearchParams(), redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), requireUser: async () => at.me, getCurrentUser: async () => at.me }));
vi.mock("@/app/_lib/prices", () => ({ refreshPricesLater: () => {} }));
import * as D from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import AccountPage from "@/app/account/page";
import HelpPage from "@/app/shows/[slug]/help/page";
import LoopsPage from "@/app/shows/[slug]/loops/page";
import { loopAction } from "@/app/shows/[slug]/loops/actions";
import TradesPage from "./page";
import { answerTrade } from "./actions";
import CopyPage from "./copy/page";
import { TradeCard } from "./_components/TradeCard";
import { PassportPanel } from "@/app/cards/_components/PassportPanel";
import { wrongAsk } from "@/components/Compare";

let org: User, vault: User, casey: User, paldea: User, show: number;
const slab = (u: User, name: string, cert: string) => D.createCard(u.id, { name, category: "Pokemon", set_name: "Jungle", intent: "for_trade", grader: "PSA", grade: "9", cert_number: cert }).id;
const entry = (id: number) => (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id;
const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ (?=[,.])/g, "").trim();
const steps = (html: string) => words(/<section[^>]*data-disagree.*?<\/section>/.exec(html)?.[0] ?? "");
const alerts = (u: User) => D.listNotifications(u.id).map((n) => n.text).filter((x) => /agreed on|another card/.test(x));
const daysAgo = (n: number) => getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ?").run(...Array(2).fill(showToday(null, new Date(Date.now() - n * 86_400_000))));
beforeEach(() => {
  freshDb();
  [org, vault, casey, paldea] = ["Org", "Vault", "Casey", "Paldea"].map((n) => makeUser(n));
  show = D.createShow(org.id, { name: "Hall", starts_on: showToday(null), help_desk: "Beside the entrance" }).id;
  D.registerForShow(vault.id, show, "A12"); D.registerForShow(paldea.id, show, "B7");
});


describe("between two", () => {
  let lugia: number, jordan: number, t: number;
  const html = (u: User) => renderToStaticMarkup(createElement(TradeCard, { trade: D.getTrade(u.id, t), me: u.id, values: {} }));
  const press = (u: User, op: string) => { at.me = u; const f = new FormData(); f.set("tradeId", String(t)); f.set("op", op); return answerTrade({}, f); };
  const show_ = async (u: User, Page: () => Promise<React.ReactElement> | React.ReactElement) => { at.me = u; return renderToStaticMarkup(await Page()); };
  const SAY = "This is not the slab we agreed on";
  beforeEach(() => {
    lugia = slab(vault, "Lugia", "49430966"); D.addCardsToCase(vault.id, show, [lugia]);
    jordan = slab(casey, "Jordan", "48123456");
    t = D.proposeTrade(casey.id, { attendeeCards: [jordan], vendorCards: [entry(lugia)], note: "" }).id;
    D.acceptTrade(vault.id, t);
  });
  const state = () => JSON.stringify([D.getCaseEntry(entry(lugia))!.status, D.getTrade(casey.id, t).status, D.getTrade(casey.id, t).says, D.unavailableCollectionCards([jordan]).get(jordan), D.promisedBy(casey.id).get(jordan), D.listMyCards(casey.id).map((c) => c.id)]);

  it("names the number to compare before the yes, to each the one they get, and nothing for raw cards", () => {
    expect(words(html(casey))).toContain("Compare first: the label on the slab you get must say 49430966.");
    expect(words(html(vault))).toContain("Compare first: the label on the slab you get must say 48123456.");
    D.completeTrade(vault.id, t);
    expect(words(html(casey))).toMatch(/Did you swap the cards, as Vault says\?.*must say 49430966\..*Yes, we swapped/);
    D.tradeHappened(casey.id, t, true);
    expect(html(casey)).not.toContain("data-compare");
    getDb().prepare("UPDATE trade_cards SET grader = '', cert_number = ''").run(); getDb().prepare("UPDATE cards SET grader = '', cert_number = ''").run();
    getDb().prepare("UPDATE trades SET status = 'accepted', says = ''").run();
    expect(html(casey)).not.toContain("data-compare");
  });
  it("can be said after their own yes, the vendor's, both, and with the card in My cards; before a yes and after a no it cannot", async () => {
    expect(html(casey)).not.toContain(SAY); expect((await press(casey, "wrong")).error).toMatch(/You can say that of a card you got/);
    D.saySwapped(casey.id, t, true); expect([html(casey), html(vault)].every((x) => x.includes(SAY))).toBe(true);
    D.completeTrade(vault.id, t); expect(html(casey)).toContain(SAY);
    const [deal] = D.dealCards(casey.id); D.claimDeal(casey.id, deal.deal);
    expect(D.getTrade(casey.id, t).added).toBe(true);
    const before = state();
    expect(await press(casey, "wrong")).toMatchObject({ at: `trade-${t}` });
    expect(steps(html(casey))).toContain("Not the card you agreed on? What now?");
    expect(state()).toBe(before);
  });
  it("leads both to the same page with numbers, steps and times, tells the other one once, and nobody else", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true);
    await press(casey, "wrong"); await press(casey, "wrong");
    for (const u of [casey, vault]) {
      const p = html(u);
      for (const x of ["49430966", "48123456"]) expect(p).toContain(x);
      expect(steps(p)).toMatch(/Vault says you swapped the cards, \d.*Casey says that Lugia is not the card you agreed on, \d+:\d\d [AP]M on .*Vault has not answered/);
      expect(steps(p)).toMatch(/does not decide who is right\. The trade stays as it is\. Only you two can read this\..*help desk now: Beside the entrance\..*Compare the numbers\..*Report it to the police\. They will want the cert number\. Tell the grading company too\./);
      expect(steps(p)).not.toMatch(/thief|victim|stole|scam|cheat/i);
    }
    expect(alerts(vault)).toEqual(["Casey says about your trade: Lugia is not the card you agreed on. See what to do now."]);
    expect(D.newsOf(vault.id).holds[0]).toMatchObject({ apart: true });
    expect([D.listNotifications(org.id), D.listNotifications(paldea.id)]).toEqual([[], []]);
    expect(JSON.stringify([D.getVendor(D.getRegistration(vault.id, show)!.id), D.searchShow(show)])).not.toMatch(/agreed on|wrong/);
    expect(words(await show_(casey, TradesPage))).toContain("Not the card you agreed on?");
  });
  it("lets the other one answer and change it, and ends with “It is settled”; once more, and then no more", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true); await press(casey, "wrong");
    expect((await press(casey, "wrong_no")).error).toMatch(/Nobody says/); expect((await press(vault, "settled")).error).toMatch(/nothing to take back/);
    await press(vault, "wrong_no"); expect(steps(html(casey))).toMatch(/Vault says no, it was the right card, .*You two do not agree\. What now\?/);
    await press(vault, "wrong_yes"); expect(steps(html(casey))).toContain("Not the card you agreed on? What now?");
    expect(alerts(casey)).toHaveLength(2);
    expect((await press(casey, "settled")).error).toBeUndefined();
    for (const u of [casey, vault]) { expect(html(u)).not.toContain("data-disagree"); expect(words(html(u))).toContain("Casey says that it is settled"); expect(D.newsOf(u.id).holds.filter((h) => h.apart)).toEqual([]); }
    await press(casey, "wrong"); expect(D.newsOf(vault.id).holds.filter((h) => h.apart)).toHaveLength(1);
    await press(casey, "settled"); expect((await press(casey, "wrong")).error).toBeDefined(); expect(html(casey)).not.toContain(SAY);
  });
  it("the vendor can say it of the card they got", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true); await press(vault, "wrong");
    expect(steps(html(casey))).toMatch(/Vault says that Jordan is not the card you agreed on.*Is that right\? Answer here\. Yes, it was another card No, it was the right card/);
    expect(D.getTrade(vault.id, t).status).toBe("completed");
  });
  it("two weeks after the show it is over, and settling it is not", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true);
    daysAgo(15); expect(html(casey)).not.toContain(SAY); expect((await press(casey, "wrong")).error).toMatch(/14 days/);
    daysAgo(14); expect(html(casey)).toContain(SAY); expect((await press(casey, "wrong")).error).toBeUndefined();
    expect(steps(html(casey))).toContain("The show is over. Write to the organizer"); expect(D.newsOf(vault.id).holds.filter((h) => h.apart)).toHaveLength(1);
    daysAgo(30); expect((await press(casey, "settled")).error).toBeUndefined();
  });
  it("the help page says where", async () => {
    at.me = casey;
    const p = words(renderToStaticMarkup(await HelpPage({ params: Promise.resolve({ slug: D.getShow(show)!.slug }), searchParams: Promise.resolve({}) })));
    expect(p).toMatch(/Not happy with something you bought .*You got a wrong or a false slab in a trade\? Open the trade and tap “This is not the slab we agreed on”, until 14 days/);
  });

  const leave = (u: User) => { const c = D.createUser({ email: "x@example.com", name: "x", password: "password1" }); getDb().prepare("UPDATE users SET password_hash = (SELECT password_hash FROM users WHERE id = ?) WHERE id = ?").run(c.id, u.id); D.deleteAccount(u.id, "password1"); };
  it("before an account is deleted, says what is not settled and offers a copy; nothing when all is settled", async () => {
    expect(await show_(casey, AccountPage)).not.toContain("data-unsettled");
    D.completeTrade(vault.id, t);
    const p = await show_(casey, AccountPage);
    expect(words(p)).toContain("A trade is not settled. After you delete your account you can’t open its page any more"); expect(p).toContain('href="/trades/copy"');
    expect(p.indexOf("data-unsettled")).toBeLessThan(p.lastIndexOf('name="password"'));
    D.tradeHappened(casey.id, t, false);
    const copy = await show_(casey, CopyPage);
    for (const x of ["49430966", "48123456", "data-disagree", "Print or save"]) expect(copy).toContain(x);
    expect(await show_(vault, CopyPage)).toContain("49430966");
    expect(await show_(paldea, CopyPage)).toContain("All your trades are settled");
    D.tradeHappened(casey.id, t, true);
    expect(await show_(casey, AccountPage)).not.toContain("data-unsettled");
    await press(casey, "wrong"); expect(await show_(casey, AccountPage)).toContain("data-unsettled");
    leave(casey); expect(D.isGoneAccount(casey.id)).toBe(true);
  });
  it("whoever stays is not told to ask somebody who left, but what they can do", async () => {
    const said = () => D.whatNow(D.getShow(show)!, vault.id).suggestions.some((s) => s.key.startsWith("said:"));
    D.completeTrade(vault.id, t); expect(said()).toBe(true); expect(html(vault)).toContain("data-ask-them");
    leave(casey);
    expect(said()).toBe(false);
    const p = words(html(vault));
    expect(p).not.toMatch(/ask Somebody who left|has not answered yet|once Somebody who left/i);
    expect(p).toMatch(/This person has left ShowSwap and cannot answer any more\. Your card stays marked as traded\. If you have Jordan, add it to My cards yourself\./);
    expect(words(await show_(vault, AccountPage))).not.toContain("not settled");
  });
  it("a disagreement stays readable for whoever stays, and a statement of somebody who left can still be answered", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false); leave(casey);
    expect(steps(html(vault))).toMatch(/This person has left ShowSwap\. They cannot answer here or read this\. You can still give or change your own answer/);
    getDb().prepare("DELETE FROM trade_messages WHERE event = 'did_not'").run(); getDb().prepare("UPDATE trades SET status = 'completed', says = 'yes'").run();
    D.sayTrade(casey.id, D.getTrade(vault.id, t), "wrong", "x");
    // VICTOR-28: what the one who stays has to say about it is written down too.
    expect(steps(html(vault))).toMatch(/Somebody who left says that Lugia is not the card you agreed on.*Vault has not answered.*Yes, it was another card/);
    expect(words(await show_(vault, TradesPage))).toContain("Not the card you agreed on?");
    expect((await press(vault, "wrong_no")).error).toBeUndefined();
    expect(steps(html(vault))).toMatch(/Vault says no, it was the right card/); expect(D.unsettled(vault.id).trades).toEqual([]);
    expect(words(await show_(vault, TradesPage))).toMatch(/Earlier .*Somebody who left/); expect(D.listNotifications(casey.id)).toEqual([]);
  });

  const added = () => { D.completeTrade(vault.id, t); D.claimDeal(casey.id, D.dealCards(casey.id)[0].deal); return D.listMyCards(casey.id).find((c) => c.name === "Lugia")!; };
  it("VICTOR-27: giving the card back asks first, says what becomes of both, and stands on the trade and the copy for both", async () => {
    const got = added(); await press(casey, "wrong");
    const panel = words(renderToStaticMarkup(createElement(PassportPanel, { card: got, userId: casey.id })));
    expect(panel).toMatch(/Give it back Only when Vault has the card in their hands again\. Vault is asked whether they have it again\. Only their yes makes it theirs\. Until then nobody can sell it\. Your Jordan does not come back with this\./);
    expect(panel).not.toContain("stays marked traded");
    expect(renderToStaticMarkup(createElement(PassportPanel, { card: got, userId: casey.id }))).toMatch(/<details[^>]*data-give-back.*<button.*<\/details>/);
    expect(D.giveBack(casey.id, got.id)).toBe(`/inbox/${D.getTrade(casey.id, t).thread_id}#trade-${t}`);
    // One side's word (VICTOR-31): nothing is on sale by it, and what was given for it stays where it is.
    expect(D.getCaseEntry(entry(lugia))!.status).toBe("traded"); expect(D.wentOf(casey.id, [jordan]).get(jordan)?.as).toBe("traded");
    for (const u of [casey, vault]) for (const p of [html(u), await show_(u, CopyPage)]) expect(words(p)).toMatch(/Casey says that Lugia was given back, \d+:\d\d [AP]M on .* Vault has not answered/);
    expect(words(html(casey))).toMatch(/You say that you gave Lugia back\. Vault is asked\. Only their yes makes it so\. Your Jordan stays marked traded until Vault says that it was given back, and you say yes\./);
    expect(steps(html(vault))).toMatch(/Has everybody their own card again\?.*Casey says that your Lugia was given back\. Do you have your Lugia again\? .*Yes, I have it again No, I do not have it/);
    expect(words(renderToStaticMarkup(createElement(PassportPanel, { card: D.listMyCards(casey.id).find((c) => c.id === got.id)!, userId: casey.id })))).toContain("You say that you gave this card back. Vault is asked");
    expect(words(await show_(vault, TradesPage))).toContain("Casey says so. You can answer below.");
    expect((await press(vault, "not_again")).error).toBeUndefined();
    for (const u of [casey, vault]) { expect(steps(html(u))).toMatch(/Vault says no, they do not have it again, \d.*You two do not agree\. What now\?.*Report it to the police/); expect(await show_(u, AccountPage)).toContain("data-unsettled"); }
    expect((await press(vault, "have_again")).error).toBeUndefined(); expect(D.getCaseEntry(entry(lugia))!.status).toBe("available");
    // VICTOR-30: "We both have our own again" asks the other one, and the trade is open until their yes.
    expect((await press(vault, "both_back")).error).toBeUndefined();
    expect(D.getTrade(casey.id, t)).toMatchObject({ status: "completed", undone: false });
    expect(steps(html(casey))).toMatch(/Vault says that you both have your own cards again\. Do you have your Jordan again\?.*Yes, we both have our own.*Jordan|Vault says that you both have your own cards again\. Do you have your Jordan again\?/);
    expect(D.wentOf(casey.id, [jordan]).get(jordan)?.as).toBe("traded"); expect(await show_(vault, AccountPage)).toContain("data-unsettled");
    expect((await press(casey, "have_again")).error).toBeUndefined();
    for (const u of [casey, vault]) { expect(words(html(u))).toMatch(/Given back You both have your own cards again\. This trade does not count\..*Vault says that you both have your own cards again.*Casey says yes, you both have your own cards again/); expect(html(u)).not.toContain("data-disagree"); expect(D.newsOf(u.id).holds.filter((h) => h.apart)).toEqual([]); }
    expect(D.wentOf(casey.id, [jordan]).get(jordan)?.as).toBeFalsy(); expect(D.listMyCards(casey.id).filter((c) => c.quantity > 0).map((c) => c.name)).toEqual(["Jordan"]);
    expect(D.listMyCards(vault.id).filter((c) => c.quantity > 0).map((c) => c.name)).toEqual(["Lugia"]); expect(D.unsettled(vault.id).trades).toEqual([]);
  });
  it("the vendor's card of it comes back out of their cards too, and two times “Give it back” is no yes: each says that they have their own", () => {
    const got = added(); D.claimDeal(vault.id, D.dealCards(vault.id)[0].deal);
    const theirs = D.listMyCards(vault.id).find((c) => c.name === "Jordan")!;
    D.giveBack(casey.id, got.id); expect(D.returnAsk(vault.id, theirs.id)).toMatchObject({ who: "Casey", gave: ["Lugia"], left: false, said: false });
    D.giveBack(vault.id, theirs.id);
    expect(D.getTrade(casey.id, t)).toMatchObject({ status: "completed", undone: false });
    D.haveAgain(vault.id, t, true); D.haveAgain(casey.id, t, true);
    expect(D.getTrade(casey.id, t)).toMatchObject({ status: "cancelled", undone: true });
    expect([vault, casey].map((u) => D.listMyCards(u.id).filter((c) => c.quantity > 0).map((c) => c.name))).toEqual([["Lugia"], ["Jordan"]]);
  });
  it("VICTOR-29: once both say that it was another card, both read what to do, and nobody is asked for a yes or told that they do not agree", async () => {
    const WHAT = "You both say that it was another card. Bring both slabs back to the table, or swap the right one. Then say here which it was.";
    D.completeTrade(vault.id, t); await press(casey, "wrong"); await press(vault, "wrong_yes");
    for (const u of [casey, vault]) { expect(steps(html(u))).toContain(WHAT); expect(html(u)).not.toContain("data-ask-them"); expect(steps(html(u))).not.toMatch(/does not know|do not agree/); }
    expect(D.tradesTheySaid(vault.id, D.getShow(show)!)).toEqual([]);
    expect(steps(html(casey))).toMatch(/It is settled I gave it back/);
    await press(casey, "did_not");
    for (const u of [casey, vault]) { expect(steps(html(u))).toContain(WHAT); expect(words(html(u))).not.toMatch(/You two do not agree|as long as you do not agree/); }
    await press(casey, "did");
    expect((await press(casey, "gave_back")).error).toBeUndefined(); expect(D.getCaseEntry(entry(lugia))!.status).toBe("traded");
    await press(vault, "both_back"); expect(D.getCaseEntry(entry(lugia))!.status).toBe("available"); expect(D.getTrade(casey.id, t).undone).toBe(false);
    await press(casey, "both_back"); expect(D.getTrade(casey.id, t).undone).toBe(true);
  });
  it("the second time says that it is the last one", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true);
    expect(D.getTrade(casey.id, t).wrong.last).toBeUndefined(); await press(casey, "wrong"); await press(casey, "settled");
    expect(D.getTrade(casey.id, t).wrong).toMatchObject({ ask: true, last: true });
    expect(wrongAsk([{ name: "Lugia", cert: "1" }], "Vault", true).text).toMatch(/this is the last time you can say it\.$/);
  });
});

describe("between three", () => {
  let mine: number, gengar: number, umbreon: number, id: number, key: string;
  const page = async (u: User) => { at.me = u; return renderToStaticMarkup(await LoopsPage({ params: Promise.resolve({ slug: D.getShow(show)!.slug }), searchParams: Promise.resolve({}) })); };
  const press = (u: User, op: string) => { at.me = u; const f = new FormData(); f.set("op", op); return loopAction(show, { id, key }, {}, f); };
  beforeEach(() => {
    mine = slab(casey, "Typhlosion", "48123456"); gengar = slab(vault, "Gengar", "49430966"); umbreon = slab(paldea, "Umbreon", "50111222");
    getDb().prepare("UPDATE cards SET market_cents = 20000, source = 'collectr'").run();
    D.createWant(vault.id, { query: "typhlosion" }); D.createWant(paldea.id, { query: "gengar" }); D.createWant(casey.id, { query: "umbreon" });
    D.addCardsToCase(vault.id, show, [gengar]); D.addCardsToCase(paldea.id, show, [umbreon]);
    D.saveLoopOffers(casey.id, show, [mine]);
    const l = D.joinLoop(casey.id, show, D.loopBoard(casey.id, show).found[0].key);
    [id, key] = [l.id!, l.key];
    D.acceptLoop(vault.id, id); D.acceptLoop(paldea.id, id);
  });

  it("each speaks of the card they got; the giver answers; nothing moves; settled by whoever said it", async () => {
    expect(words(await page(casey))).toContain("Compare first: the label on the slab you get must say 50111222.");
    expect(await page(casey)).not.toContain('value="wrong"');
    D.finishLoop(casey.id, id);
    expect(await page(casey)).toContain('value="wrong"'); expect(await page(vault)).toContain('value="wrong"');
    D.finishLoop(vault.id, id); D.finishLoop(paldea.id, id);
    expect(D.getLoop(casey.id, id).status).toBe("done");
    expect((await press(casey, "wrong")).error).toBeUndefined();
    for (const u of [casey, vault, paldea]) {
      const p = await page(u);
      expect(steps(p)).toMatch(/Casey says that .*Umbreon.* is not the card you agreed on, .*Paldea has not answered Not the card you agreed on\? What now\?/);
      expect(steps(p)).toContain("Only you three can read this."); expect(p).toContain("50111222");
    }
    expect([steps(await page(paldea)).includes("Yes, it was another card"), steps(await page(vault)).includes("Yes, it was another card")]).toEqual([true, false]);
    expect([alerts(vault).length, alerts(paldea).length]).toEqual([1, 1]);
    expect(D.loopShows(vault.id)).toMatchObject([{ wrong: 1, out: 0 }]);
    at.me = vault; expect(renderToStaticMarkup(await CopyPage())).toContain("50111222");
    await press(paldea, "wrong_no"); expect(steps(await page(vault))).toContain("You three do not agree");
    expect(D.getLoop(casey.id, id).status).toBe("done");
    expect((await press(vault, "settled")).error).toMatch(/nothing to take back/);
    await press(paldea, "wrong_yes");
    for (const u of [casey, vault, paldea]) expect(steps(await page(u))).toMatch(/You agree that it was another card\. Bring the slabs back to the table, or swap the right one\./);
    const got = D.claimDeal(casey.id, D.dealCards(casey.id)[0].deal).card_id;
    expect(D.returnAsk(casey.id, got)).toMatchObject({ who: "Paldea", said: false }); expect(D.giveBack(casey.id, got)).toMatch(/\/loops#loop-/);
    for (const u of [casey, vault, paldea]) expect(steps(await page(u))).toMatch(/Casey says that .*Umbreon.* was given back, \d.*Paldea has not answered/);
    expect(D.getCaseEntry(entry(umbreon))!.status).toBe("traded"); expect(steps(await page(paldea))).toContain("Yes, I have it again"); expect(steps(await page(vault))).not.toContain("Yes, I have it again");
    expect(() => D.setStatus(paldea.id, entry(umbreon), "available")).toThrow(/not settled/); expect((await press(vault, "have_again")).error).toMatch(/Nobody says/);
    await press(paldea, "not_again"); expect(steps(await page(vault))).toContain("You three do not agree"); expect(D.loopShows(vault.id)).toMatchObject([{ wrong: 1 }]);
    await press(casey, "claim_off"); expect(D.backMarks(casey.id, [got]).size).toBe(0); D.giveBack(casey.id, got); expect(D.backMarks(paldea.id, [umbreon]).get(umbreon)?.words).toBe("Casey says it was given back");
    await press(paldea, "have_again"); await press(paldea, "have_again"); expect(D.getCaseEntry(entry(umbreon))!.status).toBe("available"); expect(D.listMyCards(casey.id).filter((c) => c.name === "Umbreon")).toEqual([]);
    for (const u of [casey, vault, paldea]) expect(steps(await page(u))).toMatch(/Paldea says yes, they have it again, \d/);
    // From before anybody was asked: the card had moved with the word, and it reads as it did.
    getDb().prepare("UPDATE loop_legs SET back_says = '', back_says_at = ''").run(); expect(steps(await page(vault))).toMatch(/Casey gave .*Umbreon.* back, \d/); expect(steps(await page(paldea))).not.toContain("Yes, I have it again");
    await press(casey, "settled");
    for (const u of [casey, vault, paldea]) expect(await page(u)).not.toContain("data-disagree");
    daysAgo(15); expect((await press(casey, "wrong")).error).toMatch(/14 days/);
  });
});
