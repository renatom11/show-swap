// Two answers about one trade that do not fit: what both read then, between two and between three, and "I still have it".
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
import type { Intent, User } from "@/lib/types";
import LoopsPage from "@/app/shows/[slug]/loops/page";
import { loopAction } from "@/app/shows/[slug]/loops/actions";
import HelpPage from "@/app/shows/[slug]/help/page";
import ThreadPage from "@/app/inbox/[threadId]/page";
import TradesPage from "./page";
import { answerTrade } from "./actions";
import { TradeCard } from "./_components/TradeCard";

let org: User, vault: User, casey: User, paldea: User, show: number;
const slab = (u: User, name: string, cert: string, intent: Intent = "for_trade") => D.createCard(u.id, { name, category: "Pokemon", set_name: "Jungle", intent, grader: "PSA", grade: "9", cert_number: cert }).id;
const entry = (id: number) => (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id;
const status = (id: number) => D.getCaseEntry(entry(id))!.status;
const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ (?=[,.])/g, "").trim();
const steps = (html: string) => words(/<section[^>]*data-disagree.*?<\/section>/.exec(html)?.[0] ?? "");
/** Without the buttons, which are each one's own. */
const common = (html: string) => words((/<section[^>]*data-disagree.*?<\/section>/.exec(html)?.[0] ?? "").replace(/<form.*?<\/form>/g, "").replace(/<p class="mt-1 text-sm text-muted">.*?<\/p>/g, ""));
beforeEach(() => {
  freshDb();
  [org, vault, casey, paldea] = ["Org", "Vault", "Casey", "Paldea"].map((n) => makeUser(n));
  show = D.createShow(org.id, { name: "Hall", starts_on: showToday(null), help_desk: "Beside the entrance" }).id;
  D.registerForShow(vault.id, show, "A12"); D.registerForShow(paldea.id, show, "B7");
});

describe("between two", () => {
  let lugia: number, typhlosion: number, t: number;
  const html = (u: User) => renderToStaticMarkup(createElement(TradeCard, { trade: D.getTrade(u.id, t), me: u.id, values: {} }));
  const press = (u: User, op: string) => { at.me = u; const f = new FormData(); f.set("tradeId", String(t)); f.set("op", op); return answerTrade({}, f); };
  beforeEach(() => {
    lugia = slab(vault, "Lugia", "49430966"); D.addCardsToCase(vault.id, show, [lugia]);
    typhlosion = slab(casey, "Typhlosion", "48123456");
    t = D.proposeTrade(casey.id, { attendeeCards: [typhlosion], vendorCards: [entry(lugia)], note: "" }).id;
    D.acceptTrade(vault.id, t);
  });

  it("shows both the same steps, with both cert numbers, both answers and their times, and calls nobody guilty", () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false);
    const [a, b] = [html(vault), html(casey)];
    expect(common(a)).toBe(common(b));
    expect(steps(a)).toMatch(/^Vault says you swapped the cards, \d+:\d\d [AP]M on \w+ \d+ Casey says you did not swap, \d+:\d\d [AP]M on \w+ \d+ You two do not agree\. What now\? ShowSwap does not know what happened and does not decide who is right\./);
    for (const text of [a, b].map(words)) {
      for (const part of ["Pressed the wrong answer? Change it here.", "Go to the help desk now: Beside the entrance.", "It has the cards, the cert numbers, and who said what and when.", "do not take a card back yourself", "Report it to the police. They will want the cert number. Tell the grading company too.",
        "49430966", "48123456", "ShowSwap counts no trade as long as you do not agree."]) expect(text).toContain(part);
      expect(text).not.toMatch(/thief|victim|stole|counts for nobody/i);
    }
    expect(a).not.toContain("<details");
    // Nobody is marked, and nobody is written to.
    expect(D.listNotifications(org.id)).toEqual([]);
  });
  it("gives the vendor “I still have it”: one tap, and the card is for sale again, the other one's stays theirs, and both read it", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false);
    expect(status(lugia)).toBe("traded");
    expect(steps(html(vault))).toContain("I still have it");
    expect(steps(html(casey))).not.toContain("I still have it");
    expect((await press(casey, "back")).error).toMatch(/Only the vendor/);
    expect((await press(vault, "back")).error).toBeUndefined();
    expect([status(lugia), D.wentOf(casey.id, [typhlosion]).get(typhlosion)?.as ?? null]).toEqual(["available", null]);
    expect(D.getCaseEntry(entry(lugia))).toMatchObject({ status: "available" });
    expect(words(html(casey))).toMatch(/^Not swapped Vault has taken back the answer that you swapped the cards\. You both say now that you did not\..*Vault took back that you swapped, /);
    expect(steps(html(casey)) + steps(html(vault))).toBe("");
    // From an old page nothing comes back.
    expect((await press(vault, "stands")).error).toMatch(/taken that back/);
    expect((await press(casey, "did")).error).toMatch(/taken that back/);
    D.setStatus(vault.id, entry(lugia), "sold");
    expect((await press(casey, "did")).error).toMatch(/taken that back/);
    await press(vault, "back");
    expect(status(lugia)).toBe("sold");
  });
  it("leaves a card alone that went to somebody else since", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false);
    D.setStatus(vault.id, entry(lugia), "available");
    getDb().prepare("UPDATE trades SET updated_at = '2020-01-01T00:00:00.000Z'").run();
    D.setStatus(vault.id, entry(lugia), "traded");
    expect(steps(html(vault))).not.toContain("I still have it");
    expect(steps(html(vault))).toContain("We did not swap");
    await press(vault, "back");
    expect([status(lugia), D.getTrade(vault.id, t).split]).toEqual(["traded", false]);
  });
  it("shows none of it when nobody has answered, when both say yes, or when it was only stopped", () => {
    const none = () => expect(html(vault) + html(casey)).not.toContain("data-disagree");
    none();
    D.saySwapped(casey.id, t, true); none();
    D.saySwapped(casey.id, t, false); none();
    D.completeTrade(vault.id, t); none();
    D.tradeHappened(casey.id, t, true); none();
    const u = D.proposeTrade(casey.id, { attendeeCards: [slab(casey, "Eevee", "1")], vendorCards: [(() => { const c = slab(vault, "Mew", "2"); D.addCardsToCase(vault.id, show, [c]); return entry(c); })()], note: "" }).id;
    D.acceptTrade(vault.id, u); D.cancelTrade(casey.id, u);
    // Stopped by whoever reads it: who agreed and who stopped it, and the numbers. Nothing is asked.
    expect([D.getTrade(casey.id, u).split, D.getTrade(casey.id, u).answers.map((a) => a.said), D.getTrade(casey.id, u).get[0].cert, D.getTrade(casey.id, u).out.ask]).toEqual([false, ["agreed", "stopped"], "2", false]);
  });
  it("is there too after the vendor's no to “We swapped the cards”, also when the vendor then stops the trade, until one of them puts it right", async () => {
    D.saySwapped(casey.id, t, true); D.answerSwapped(vault.id, t, false);
    expect(common(html(casey))).toBe(common(html(vault)));
    expect(steps(html(casey))).toMatch(/^Casey says you swapped the cards, .* Vault says you did not swap, /);
    // It stands as it was agreed: the vendor's yes finishes it.
    expect(steps(html(vault))).toContain("Yes, we swapped");
    D.cancelTrade(vault.id, t);
    expect(steps(html(casey))).toContain("You two do not agree. What now?");
    expect(words(html(casey))).toContain("49430966");
    expect((await press(casey, "unsay")).error).toBeUndefined();
    expect(steps(html(casey)) + steps(html(vault))).toBe("");
  });
  it("names the nearest staff without a help desk, and the organizer once the show is over", () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false);
    getDb().prepare("UPDATE shows SET help_desk = ''").run();
    expect(steps(html(casey))).toContain("Still in the hall? Go to the nearest staff now.");
    getDb().prepare("UPDATE shows SET starts_on = '2020-01-01', ends_on = '2020-01-02'").run();
    expect(html(casey)).toContain(`/inbox/new?organizer=${show}`);
    expect(steps(html(casey))).not.toContain("Still in the hall");
  });
  it("is what “Report or block”, Help and Trades lead to", async () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, false);
    at.me = casey;
    const id = String(D.getTrade(casey.id, t).thread_id), thread = renderToStaticMarkup(await ThreadPage({ params: Promise.resolve({ threadId: id }), searchParams: Promise.resolve({ more: "" }) } as never));
    expect(thread).toMatch(new RegExp(`data-disagree-way.*?href="/inbox/${id}#trade-${t}"`));
    const help = renderToStaticMarkup(await HelpPage({ params: Promise.resolve({ slug: D.getShow(show)!.slug }), searchParams: Promise.resolve({}) } as never));
    expect(words(help)).toContain("One says you swapped, the other says you did not? Open the trade and answer there.");
    expect(words(renderToStaticMarkup(await TradesPage()))).toContain("You do not agree Not counted");
  });
});

describe("between three", () => {
  const CERTS = ["48123456", "49430966", "50111222"];
  let mine: number, gengar: number, umbreon: number, id: number, key: string;
  const slug = () => D.getShow(show)!.slug;
  const page = async (u: User) => { at.me = u; return renderToStaticMarkup(await LoopsPage({ params: Promise.resolve({ slug: slug() }), searchParams: Promise.resolve({}) })); };
  const press = (u: User, op: string) => { at.me = u; const f = new FormData(); f.set("op", op); return loopAction(show, { id, key }, {}, f); };
  const everybody = () => [casey, vault, paldea];
  beforeEach(() => {
    mine = slab(casey, "Typhlosion", CERTS[0]); gengar = slab(vault, "Gengar", CERTS[1]); umbreon = slab(paldea, "Umbreon", CERTS[2]);
    // Only a loop whose values are known is offered.
    getDb().prepare("UPDATE cards SET market_cents = 20000, source = 'collectr'").run();
    D.createWant(vault.id, { query: "typhlosion" }); D.createWant(paldea.id, { query: "gengar" }); D.createWant(casey.id, { query: "umbreon" });
    D.addCardsToCase(vault.id, show, [gengar]); D.addCardsToCase(paldea.id, show, [umbreon]);
    D.saveLoopOffers(casey.id, show, [mine]);
    const l = D.joinLoop(casey.id, show, D.loopBoard(casey.id, show).found[0].key);
    id = l.id!; key = l.key;
  });
  const agree = () => { D.acceptLoop(vault.id, id); D.acceptLoop(paldea.id, id); };

  it("shows no cert number and no name before everybody is in, and then every number and its check, as they were", async () => {
    for (const u of everybody()) { const p = await page(u); for (const c of CERTS) expect(p).not.toContain(c); }
    expect(words(await page(vault))).not.toContain("Casey");
    D.acceptLoop(vault.id, id);
    expect(JSON.stringify(D.getLoop(paldea.id, id))).not.toMatch(/48123456|49430966|50111222/);
    D.acceptLoop(paldea.id, id);
    D.updateCard(casey.id, mine, { cert_number: "11111111" });
    for (const u of everybody()) { const p = await page(u); for (const c of CERTS) expect(p).toContain(`https://www.psacard.com/cert/${c}`); }
    expect(words(await page(vault))).toContain("Casey gives it to you Cert number 48123456");
    // One that was stopped keeps them, also for whoever stopped it.
    D.leaveLoop(vault.id, id);
    expect(D.getLoop(casey.id, id)).toMatchObject({ record: null, out: { ask: true, standing: false } });
    for (const u of everybody()) { const p = await page(u); expect(p).not.toContain("data-disagree"); for (const c of CERTS) expect(p).toContain(c); }
  });
  it("after a no keeps the whole trade readable for the three, with the same steps, and for nobody else", async () => {
    agree(); D.finishLoop(vault.id, id);
    expect(await page(casey)).not.toContain("data-disagree");
    expect((await press(casey, "no")).at).toBe(`loop-${id}`);
    const pages = [] as string[]; for (const u of everybody()) pages.push(await page(u));
    for (const p of pages) {
      expect(steps(p)).toMatch(/Vault says you swapped the cards, \d/); expect(steps(p)).toMatch(/Casey says you did not swap, \d/); expect(steps(p)).toContain("Paldea has not answered");
      expect(steps(p)).toContain("You three do not agree. What now?");
      for (const x of [...CERTS, "Typhlosion", "Gengar", "Umbreon"]) expect(p).toContain(x);
    }
    const tail = (p: string) => common(p).replace(/^.*?(?=You three)/, "").replace("Did you swap? You have not answered yet.", "Pressed the wrong answer? Change it here.");
    expect(new Set(pages.map(tail)).size).toBe(1);
    // Nobody is told to change an answer that they have not given.
    expect(pages.map((p) => steps(p).includes("Did you swap? You have not answered yet."))).toEqual(everybody().map((u) => u.id === paldea.id));
    expect(words(pages[0])).toContain("Vault gives it to Paldea");
    const eve = makeUser("Eve");
    expect(() => D.getLoop(eve.id, id)).toThrow(/not found/); expect(() => D.answerEnded(eve.id, id, "no")).toThrow(/not found/);
    for (const c of CERTS) expect(await page(eve)).not.toContain(c);
    expect(D.loopShows(paldea.id)).toEqual([expect.objectContaining({ disagree: 1, agreed: 0 })]);
  });
  it("“I still have it” puts back the own card only, in the case and in My cards, and takes the answer back", async () => {
    agree(); D.finishLoop(vault.id, id); D.finishLoop(casey.id, id); D.leaveLoop(paldea.id, id);
    expect([status(gengar), D.wentOf(casey.id, [mine]).get(mine)?.as]).toEqual(["traded", "traded"]);
    expect(steps(await page(vault))).toContain("I still have it"); expect(steps(await page(paldea))).not.toContain("I still have it");
    await press(vault, "back");
    expect([status(gengar), status(umbreon), D.wentOf(casey.id, [mine]).get(mine)?.as, D.listForVendor(vault.id).filter((r) => r.status === "confirmed")]).toEqual(["available", "available", "traded", []]);
    expect(steps(await page(casey))).toContain("Vault took back that you swapped");
    await press(casey, "back");
    expect([D.wentOf(casey.id, [mine]).get(mine)?.as ?? null, D.dealCards(vault.id), D.dealCards(paldea.id)]).toEqual([null, [], []]);
    for (const u of everybody()) { const p = await page(u); expect(p).not.toContain("data-disagree"); expect(words(p)).toContain("Not swapped"); expect(p).toContain(CERTS[2]); }
    expect(D.loopShows(paldea.id)).toEqual([]);
  });
  it("lets whoever pressed the wrong answer change it, and is done once all three say yes", async () => {
    agree(); D.finishLoop(vault.id, id); D.leaveLoop(casey.id, id);
    await press(casey, "did");
    expect([D.wentOf(casey.id, [mine]).get(mine)?.as, D.getLoop(casey.id, id).record?.split, D.getLoop(casey.id, id).status]).toEqual(["traded", false, "off"]);
    expect(words(await page(paldea))).toContain("Not counted yet");
    expect((await press(paldea, "did")).error).toBeUndefined();
    expect([D.getLoop(casey.id, id).status, status(umbreon), D.dealCards(casey.id).map((d) => d.name)]).toEqual(["done", "traded", ["Umbreon"]]);
    expect(D.listNotifications(vault.id).filter((n) => /about your three-way trade at Hall\.$/.test(n.text))).toHaveLength(1);
    // Nothing can be changed from an old page after that, and a card that is gone cannot be said to have gone in it.
    expect((await press(casey, "back")).error).toMatch(/has changed/);
  });
  it("does not mark a card that is not there any more", async () => {
    agree(); D.finishLoop(vault.id, id); D.leaveLoop(paldea.id, id);
    D.setStatus(paldea.id, entry(umbreon), "sold");
    expect((await press(paldea, "did")).error).toMatch(/marked sold in your case/);
    expect(D.getLoop(paldea.id, id).record?.mine).toBe("no");
  });
});
