// What went from places where it was too early or once too often: My case before the first card, the spare key, the question about a raw card,
// and the name of the card at the head of a conversation.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example", "x-forwarded-proto": "https" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import FrontPage from "@/app/page";
import CardsPage from "@/app/cards/page";
import ThreadPage from "@/app/inbox/[threadId]/page";
import CasePage from "@/app/my-shows/[slug]/page";
import { startAction } from "@/app/my-shows/[slug]/quick/actions";
import QuickPage from "@/app/my-shows/[slug]/quick/page";
import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import ShowPage from "@/app/shows/[slug]/page";
import { signUpAction } from "@/app/signup/actions";
import { addCardsToCase, createShow, getOrCreateThread, listNotifications, registerForShow, saveBuying, saveDigBox, saveImport, sendMessage, setNumbers, setPartial, setShowHours, takeNumber, wantsSpareLine } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { TOGETHER } from "@/lib/search/place";
import type { Show, User } from "@/lib/types";

type Page = (props: never) => Promise<ReactNode>;
let vault: User, casey: User, show: Show, reg: number;
async function html(page: unknown, who: User | null, query: Record<string, string> = {}, params: Record<string, string> = {}): Promise<string> {
  asks.who = who;
  const failed: unknown[] = [], node = await (page as Page)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve(query) } as never);
  const stream = await renderToReadableStream(createElement("div", null, node), { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/&amp;/g, "&");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, " ");
const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
const put = (who: User, over: object = {}) => { addCardsToCase(who.id, show.id, saveImport(who.id, "generic", [imported({ name: "Monkey.D.Luffy", category: "One Piece", set_name: "Adventure on Kami’s Island", year: 2026, ...over })]).cardIds); return getDb().prepare("SELECT max(id) FROM show_cards").pluck().get() as number; };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-01-19T17:00:00Z") });
  freshDb();
  [vault, casey] = ["Vintage Vault", "Casey"].map((x) => makeUser(x));
  show = createShow(makeUser("Org").id, { name: "Novi Card Show", starts_on: "2031-01-19", timezone: "America/Detroit" });
  setShowHours(show.organizer_id, show.id, [{ opens: 540, closes: 1020 }]);
  reg = registerForShow(vault.id, show.id, "A01").id;
});
afterEach(() => { vi.useRealTimers(); });

const EARLY = ["Stepping away", "Want to buy it?", "For kids", "No numbers today", "Give them a number", "There is more at my table", "Who can write to me first?", "Booth sign"];
describe("My case before the first card", () => {
  const mine = async (query = {}) => text(await html(CasePage, vault, query));
  it("has the ways in, the booth and the way out, and nothing that needs cards", async () => {
    const page = await html(CasePage, vault, { joined: "1" }), t = text(page);
    for (const words of ["You are in. Now put some cards in your case.", "Your case is empty", "Import your collection", "Type in some cards", "Paste a list from your notes", "Say what is in your boxes", "Only here to buy? Say what you buy", "Booth details", "We have no cards here", "Leave this show"]) expect(t, words).toContain(words);
    for (const words of [...EARLY, "Done for today"]) expect(t, words).not.toContain(words);
    expect(page).toContain(`href="/my-shows/${show.slug}/buy"`);
  });
  it("does not ask about going home while the doors are about to close, until there is a card", async () => {
    vi.setSystemTime(new Date("2031-01-19T21:57:00Z"));
    expect(await mine()).not.toContain("Done for today");
    put(vault);
    expect(await mine()).toContain("Done for today");
  });
  it("has all of it from the first card on", async () => {
    put(vault);
    const t = await mine();
    for (const words of EARLY) expect(t, words).toContain(words);
    expect(t).not.toContain("Only here to buy?");
  });
  const full: [string, () => void][] = [
    ["says what it buys", () => { saveBuying(vault.id, { says: { kinds: ["pokemon:old"] } }); }],
    ["has boxes", () => { saveDigBox(vault.id, { key: "a", says: "4 long white boxes", sort: "" }); }],
    ["says there is more than is listed", () => { setPartial(vault.id, reg, true); }],
    ["has somebody with a number", () => { takeNumber(casey.id, reg); }],
    ["gives no numbers any more", () => { setNumbers(vault.id, show.id, false); }],
  ];
  it.each(full)("is no empty table when it %s", async (_, say) => {
    say();
    const t = await mine();
    for (const words of ["Your case is empty", "Stepping away", "Want to buy it?", "For kids"]) expect(t, words).toContain(words);
    expect(t).not.toContain("Only here to buy?");
  });
  it("answers a card that was held out all the same", async () => expect(await mine({ offer: "Lugia" })).toContain("Want to buy it?"));
});

describe("the spare key", () => {
  const LINE = "Write down a spare key", told = (id: number) => listNotifications(id).filter((n) => n.href === "/account#spare").length;
  it("stands on the start page and on no other", async () => {
    put(vault);
    expect(text(await html(FrontPage, vault))).toContain(LINE);
    for (const [page, query] of [[CasePage, { added: "1" }], [QuickPage, {}], [CardsPage, {}]] as const) expect(text(await html(page, vault, query))).not.toContain(LINE);
  });
  it("is told once to whoever signs up on the way to another page, and the start page keeps its line", async () => {
    const id = (email: string) => getDb().prepare("SELECT id FROM users WHERE email = ?").pluck().get(email) as number;
    asks.who = null;
    const join = (name: string, next: string) => signUpAction({}, form({ name, email: `${name}@mail.example`, password: "password1", next })).catch((e: Error) => e.message);
    expect(await join("nora", `/shows/${show.slug}`)).toBe(`sent to /shows/${show.slug}`);
    expect(await join("omar", "/")).toBe("sent to /");
    expect(await startAction(show.slug, { booth: "A02", name: "Petra", email: "petra@mail.example", password: "password1" } as never)).toEqual({ ok: true });
    expect(["nora", "omar", "petra"].map((n) => told(id(`${n}@mail.example`)))).toEqual([1, 0, 1]);
    for (const n of ["nora", "omar", "petra"]) expect(wantsSpareLine(id(`${n}@mail.example`))).toBe(true);
  });
});

describe("the question about a raw card", () => {
  const ASK = "How are the corners, creases, centering and back of this Monkey.D.Luffy?";
  const thread = (id: number, who = casey) => html(ThreadPage, who, {}, { threadId: String(id) });
  it("stands above the empty field, for the buyer, until it was asked, and the card has one way to write", async () => {
    const card = put(vault), page = await html(CardPage, casey, {}, { showCardId: String(card) });
    expect(text(page)).toContain("Message vendor about this card");
    expect(page).not.toMatch(/data-ask-condition|ask=condition/);
    const { id } = getOrCreateThread(casey.id, vault.id, { showCardId: card });
    expect(await thread(id)).toMatch(/<button type="button"[^>]*data-ready[^>]*>How are the corners/);
    expect(await thread(id, vault)).not.toContain("data-ready");
    sendMessage(casey.id, id, ASK);
    expect(await thread(id)).not.toContain("data-ready");
  });
  it("is not there for a graded card, nor once the show is over", async () => {
    const slab = getOrCreateThread(casey.id, vault.id, { showCardId: put(vault, { grader: "PSA", grade: "10" }) }).id, raw = getOrCreateThread(casey.id, vault.id, { showCardId: put(vault, { name: "Nami" }) }).id;
    expect(await thread(slab)).not.toContain("data-ready");
    expect(await thread(raw)).toContain("data-ready");
    vi.setSystemTime(new Date("2031-01-21T17:00:00Z"));
    expect(await thread(raw)).not.toContain("data-ready");
  });
  it("is headed by the card's name, and the set comes after it", async () => {
    const head = text((await thread(getOrCreateThread(casey.id, vault.id, { showCardId: put(vault) }).id, vault)).split("</header>")[0]);
    expect(head).toMatch(/Monkey\.D\.Luffy 2026 Adventure on Kami’s Island/);
  });
});

describe("friends who came together", () => {
  it("are led to their page from the search of the show, and family still finds cards", async () => {
    for (const q of ["meet", "meet up", "find my group"]) expect(await html(ShowPage, null, { q }), q).toMatch(new RegExp(`href="/shows/${show.slug}/together"[^>]*>${TOGETHER.replace("?", "\\?")}`));
    expect(await html(ShowPage, null, { q: "family" })).not.toContain("/together");
  });
});
