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
  it("a disagreement stays readable for whoever stays, and a statement of somebody who left asks nothing any more", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false); leave(casey);
    expect(steps(html(vault))).toMatch(/This person has left ShowSwap\. They cannot answer here or read this\. You can still change your own answer/);
    getDb().prepare("DELETE FROM trade_messages WHERE event = 'did_not'").run(); getDb().prepare("UPDATE trades SET status = 'completed', says = 'yes'").run();
    D.sayTrade(casey.id, D.getTrade(vault.id, t), "wrong", "x");
    expect(html(vault)).not.toContain("data-disagree"); expect(words(html(vault))).toContain("Somebody who left says that Lugia is not the card you agreed on");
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
    await press(casey, "settled");
    for (const u of [casey, vault, paldea]) expect(await page(u)).not.toContain("data-disagree");
    daysAgo(15); expect((await press(casey, "wrong")).error).toMatch(/14 days/);
  });
});
