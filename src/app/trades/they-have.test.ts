// VICTOR-23: an agreed trade is stopped by the other side while they hold a card. What stays readable, "They have my card", and what a plain stop must not become.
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
import { promisedMark } from "@/app/cards/_lib/went";
import LoopsPage from "@/app/shows/[slug]/loops/page";
import { loopAction } from "@/app/shows/[slug]/loops/actions";
import TradesPage from "./page";
import { answerTrade } from "./actions";
import { TradeCard } from "./_components/TradeCard";

let org: User, vault: User, casey: User, paldea: User, show: number;
const slab = (u: User, name: string, cert: string) => D.createCard(u.id, { name, category: "Pokemon", set_name: "Jungle", intent: "for_trade", grader: "PSA", grade: "9", cert_number: cert }).id;
const entry = (id: number) => (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id;
const status = (id: number) => D.getCaseEntry(entry(id))!.status;
const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ (?=[,.])/g, "").trim();
const steps = (html: string) => words(/<section[^>]*data-disagree.*?<\/section>/.exec(html)?.[0] ?? "");
const common = (html: string) => words((/<section[^>]*data-disagree.*?<\/section>/.exec(html)?.[0] ?? "").replace(/<form.*?<\/form>/g, "").replace(/<p><b>(?:Do you have it again|Is that right|Pressed the wrong).*?<\/p>/g, ""));
const alerts = (u: User) => D.listNotifications(u.id).map((n) => n.text).filter((x) => /you have their|do not have|they have your|has their card/.test(x));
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
  const list = async (u: User) => { at.me = u; return words(renderToStaticMarkup(await TradesPage())); };
  beforeEach(() => {
    lugia = slab(vault, "Lugia", "49430966"); D.addCardsToCase(vault.id, show, [lugia]);
    jordan = slab(casey, "Jordan", "48123456");
    t = D.proposeTrade(casey.id, { attendeeCards: [jordan], vendorCards: [entry(lugia)], note: "" }).id;
    D.acceptTrade(vault.id, t);
  });

  it("keeps the cards, the numbers, and who agreed and who stopped it and when, whoever stopped it", () => {
    for (const who of [vault, casey]) {
      if (who === casey) { t = D.proposeTrade(casey.id, { attendeeCards: [jordan], vendorCards: [entry(lugia)], note: "" }).id; D.acceptTrade(vault.id, t); }
      D.cancelTrade(who.id, t);
      for (const p of [html(vault), html(casey)].map(words)) {
        for (const x of ["Lugia", "Jordan", "49430966", "48123456"]) expect(p).toContain(x);
        expect(p).toMatch(/Vault agreed to the trade, \d+:\d\d [AP]M on /); expect(p).toMatch(new RegExp(`${who.name} stopped the trade, \\d+:\\d\\d [AP]M on `));
      }
    }
  });
  it("asks the other one quietly after a stop, and whoever stopped it nothing", () => {
    D.cancelTrade(vault.id, t);
    expect(words(html(casey))).toContain("Do they have your card already? They have my card");
    expect(html(vault)).not.toContain("data-they-have");
    for (const u of [vault, casey]) { expect(html(u)).not.toContain("data-disagree"); expect(words(html(u))).not.toMatch(/help desk|police|do not agree/); }
    expect([alerts(vault), alerts(casey)]).toEqual([[], []]);
  });
  it("leads both to the same steps, tells the other one once, and calls nobody guilty", async () => {
    D.cancelTrade(vault.id, t);
    expect((await press(casey, "they_have")).error).toBeUndefined();
    expect((await press(casey, "they_have")).error).toBeUndefined();
    const [a, b] = [html(vault), html(casey)];
    expect(common(a)).toBe(common(b));
    expect(steps(a)).toMatch(/Vault stopped the trade, .* Casey says that Vault has their card, \d.* Vault has not answered A card is not back yet\. What now\? ShowSwap does not know where the card is and does not decide who is right\./);
    expect(steps(a)).toContain("Go to the help desk now: Beside the entrance.");
    expect([steps(a).includes("Yes, I have it"), steps(b).includes("I have it back")]).toEqual([true, true]);
    expect(steps(a) + steps(b)).not.toMatch(/thief|victim|stole/i);
    expect(alerts(vault)).toEqual([expect.stringMatching(/^Casey says that you have their Jordan, from the trade that was stopped\. See what to do now\.$/)]);
    expect(D.listNotifications(org.id)).toEqual([]);
    expect(await list(casey)).toContain("A card is not back yet");
  });
  it("lets the other one answer and change it, and the claim end once: not to be said again", async () => {
    D.cancelTrade(vault.id, t); await press(casey, "they_have");
    expect((await press(casey, "have_it")).error).toMatch(/Nobody says/);
    await press(vault, "have_not");
    expect(steps(html(casey))).toContain("You two do not agree. What now?");
    await press(vault, "have_it");
    expect(steps(html(casey))).toContain("A card is not back yet");
    expect(alerts(casey)).toHaveLength(2);
    expect((await press(vault, "got_back")).error).toMatch(/nothing to take back/);
    expect((await press(casey, "got_back")).error).toBeUndefined();
    expect(html(casey) + html(vault)).not.toMatch(/data-disagree|data-they-have/);
    expect((await press(casey, "they_have")).error).toMatch(/once/);
  });
  it("does not leave the card for sale: not in My cards, not in a new trade, until it is back", async () => {
    D.cancelTrade(vault.id, t);
    expect(D.promisedBy(casey.id).get(jordan)).toBeUndefined();
    await press(casey, "they_have");
    expect(promisedMark(D.promisedBy(casey.id).get(jordan), 1)).toBe("Not with you");
    expect(D.unavailableCollectionCards([jordan]).get(jordan)).toMatch(/is with somebody else/);
    expect(D.unavailableCollectionCards([jordan], { receiverId: vault.id }).get(jordan)).toBeUndefined();
    await press(casey, "got_back");
    expect([D.promisedBy(casey.id).get(jordan), D.unavailableCollectionCards([jordan]).get(jordan)]).toEqual([undefined, undefined]);
  });
  it("the same for the vendor when the visitor stopped it, with the card in the case on hold until it is back", async () => {
    D.cancelTrade(casey.id, t);
    expect(status(lugia)).toBe("available");
    await press(vault, "they_have"); expect(status(lugia)).toBe("reserved");
    await press(vault, "got_back"); expect(status(lugia)).toBe("available");
  });
  it("is open until two days after the show, and taking it back always", async () => {
    D.cancelTrade(vault.id, t);
    daysAgo(3); expect(D.getTrade(casey.id, t).out.ask).toBe(false); expect((await press(casey, "they_have")).error).toBeTruthy();
    daysAgo(2); expect((await press(casey, "they_have")).error).toBeUndefined();
    daysAgo(30); expect((await press(vault, "have_it")).error).toBeUndefined(); expect((await press(casey, "got_back")).error).toBeUndefined();
  });
  it("also when they stop it by blocking", async () => {
    D.blockPerson(vault.id, casey.id);
    expect(D.getTrade(casey.id, t)).toMatchObject({ status: "cancelled", out: { ask: true } });
    expect((await press(casey, "they_have")).error).toBeUndefined();
    expect((await press(vault, "have_it")).error).toBeUndefined();
  });
  it("stopped over a second “We swapped the cards”: the disagreement stays, and nothing more can be asked", async () => {
    D.saySwapped(casey.id, t, true); D.answerSwapped(vault.id, t, false); D.saySwapped(casey.id, t, true);
    D.cancelTrade(vault.id, t);
    expect(D.getTrade(casey.id, t)).toMatchObject({ split: true, out: { ask: false } });
    expect(promisedMark(D.promisedBy(casey.id).get(jordan), 1)).toBe("Not with you");
    expect((await press(casey, "they_have")).error).toBeTruthy();
  });
});

describe("news that cannot wait (OMAR-12)", () => {
  let lugia: number, t: number;
  const bar = (u: User) => D.newsOf(u.id).holds.map((h) => h.text), first = (u: User) => D.whatNow(D.getShow(show)!, u.id).suggestions[0];
  beforeEach(() => {
    lugia = slab(vault, "Lugia", "1"); D.addCardsToCase(vault.id, show, [lugia]);
    t = D.proposeTrade(casey.id, { attendeeCards: [slab(casey, "Jordan", "2")], vendorCards: [entry(lugia)], note: "" }).id;
    D.acceptTrade(vault.id, t);
  });
  it("a no stands in the bar and first in What now?, above a trade that is agreed later, until it is opened or settled", () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false);
    const said = "Casey says you did not swap Jordan for Lugia. See what to do now.";
    expect(bar(vault)).toEqual([said]);
    expect(first(vault)).toMatchObject({ text: "Casey says you did not swap Jordan for Lugia.", action: "See what to do now", href: expect.stringMatching(new RegExp(`#trade-${t}$`)) });
    const mew = slab(paldea, "Mew", "3"); D.addCardsToCase(paldea.id, show, [mew]);
    D.acceptTrade(paldea.id, D.proposeTrade(vault.id, { attendeeCards: [slab(vault, "Onix", "4")], vendorCards: [entry(mew)], note: "" }).id);
    expect(bar(vault)).toEqual([said, expect.stringMatching(/^Paldea said yes to your trade/)]);
    const [h] = D.newsOf(vault.id).holds; expect(h.apart).toBe(true);
    D.markNotificationsRead(vault.id, [h.id]);
    expect([bar(vault).length, first(vault).key.startsWith("apart:")]).toEqual([1, false]);
  });
  it("goes for both when it is settled", () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false); D.stillMine(vault.id, t);
    expect(bar(vault)).toEqual([]);
  });
  it("the vendor's no, and “They have my card”, also two days after the show", () => {
    D.saySwapped(casey.id, t, true); D.answerSwapped(vault.id, t, false);
    expect(bar(casey)[0]).toBe("Vault says you have not swapped Lugia for Jordan yet. See what to do now.");
    D.cancelTrade(casey.id, t); expect(bar(casey)).toEqual([]);
    D.theyHave(vault.id, t);
    expect(first(casey).text).toBe("Vault says that you have their Lugia, from the trade that was stopped.");
    daysAgo(2); expect(bar(casey)).toHaveLength(1); D.markNotificationsRead(0); daysAgo(3);
    D.gotBack(vault.id, t); expect(bar(casey)).toEqual([]);
  });
  it("“ask them to tap” names the card", () => {
    D.saySwapped(casey.id, t, true);
    expect(D.whatNow(D.getShow(show)!, casey.id).suggestions.find((s) => s.key.startsWith("said:"))!.text).toBe("Ask Vault to tap “Yes, we swapped” for Lugia on their own phone. Then your trade is finished.");
  });
  it("after the tap the page stands at that trade (OMAR-13)", async () => {
    D.completeTrade(vault.id, t);
    at.me = casey; const f = new FormData(); f.set("tradeId", String(t)); f.set("op", "did_not");
    expect(await answerTrade({}, f)).toMatchObject({ at: `trade-${t}` });
    f.set("op", "did"); expect((await answerTrade({}, f)).at).toBeUndefined();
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

  it("asks each of the others about their own card, and leads the three to the same steps", async () => {
    D.leaveLoop(vault.id, id);
    // Casey's card goes to Vault, Paldea's to Casey.
    expect(words(await page(casey))).toContain("Does Vault have your card already? They have my card");
    expect(words(await page(paldea))).toContain("Does Casey have your card already? They have my card");
    expect(await page(vault)).not.toContain("data-they-have");
    expect((await press(casey, "they_have")).error).toBeUndefined();
    const pages = [await page(casey), await page(vault), await page(paldea)];
    expect(new Set(pages.map(common)).size).toBe(1);
    expect(steps(pages[0])).toMatch(/Vault stopped the trade, .*Casey says that Vault has their card, .*Vault has not answered A card is not back yet/);
    for (const p of pages) for (const c of ["48123456", "49430966", "50111222", "Umbreon"]) expect(p).toContain(c);
    expect([steps(pages[1]).includes("Yes, I have it"), steps(pages[2]).includes("Yes, I have it")]).toEqual([true, false]);
    expect([D.newsOf(vault.id), D.newsOf(paldea.id)].map((n) => n.holds.map((h) => h.text))).toEqual([[expect.stringMatching(/^Casey says that you have their .*Typhlosion.* from the three-way trade/)], [expect.stringMatching(/^Casey says that Vault has their .*Typhlosion.* from/)]]);
    expect(promisedMark(D.promisedBy(casey.id).get(mine), 1)).toBe("Not with you");
    // Stopping it from an old page changes nothing.
    await press(casey, "no"); expect(D.getLoop(casey.id, id).out).toMatchObject({ mine: true, standing: true });
    await press(vault, "have_not"); expect(steps(await page(paldea))).toContain("You three do not agree");
    await press(casey, "got_back");
    expect(D.promisedBy(casey.id).get(mine)).toBeUndefined();
    for (const u of [casey, vault, paldea]) expect(await page(u)).not.toContain("data-disagree");
    expect((await press(casey, "they_have")).error).toMatch(/once/);
    // The other one can still say it of their own.
    await press(paldea, "they_have"); expect(status(umbreon)).toBe("reserved");
  });
  it("two days after the show it is over", async () => {
    D.leaveLoop(vault.id, id);
    daysAgo(3); expect((await press(casey, "they_have")).error).toMatch(/two days/);
    daysAgo(1); expect((await press(casey, "they_have")).error).toBeUndefined();
  });
});
