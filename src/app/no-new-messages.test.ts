// The card page of a table that takes no messages from new people (src/lib/data/strangers.ts): never a button that leads nowhere, always one other way.
import { type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); },
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { firstFromAction } from "@/app/account/people-actions";
import { FirstFromForm } from "@/components/FirstFrom";
import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import { addCardsToCase, blockPerson, confirmReservation, createCard, createShow, firstFrom, registerForShow, requestReservation, setFirstFrom, setLocation, setStatus } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";

let zoe: User, casey: User, show: Show, card: number;
async function draw(node: ReactNode): Promise<string> {
  const failed: unknown[] = [], stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ([.,:])/g, "$1");
const open = async () => draw(await (CardPage as (p: unknown) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug, showCardId: String(card) }), searchParams: Promise.resolve({}) }));
const SHUT = "This table takes no messages from new people.", NOTE = "This table takes no notes from new people.";

beforeEach(() => {
  freshDb();
  [zoe, casey] = [makeUser("Zoe"), makeUser("Casey C.")];
  asks.who = casey;
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) });
  registerForShow(zoe.id, show.id, "F07");
  addCardsToCase(zoe.id, show.id, [createCard(zoe.id, { name: "Lugia", condition: "LP", intent: "for_sale" }).id]);
  card = getDb().prepare("SELECT id FROM show_cards").pluck().get() as number;
});

describe("the card page", () => {
  it("is as it was while nobody chose anything", async () => {
    const page = await open();
    expect(text(page)).toContain("Message vendor about this card");
    expect(page).toContain('name="note"');
    expect(text(page)).not.toMatch(/new people/);
  });
  it("names the hold and the booth in place of the button, has no field for a note, and does not say why", async () => {
    blockPerson(zoe.id, makeUser("Rudy").id);
    setFirstFrom(zoe.id, "today");
    const page = await open();
    expect(text(page)).toContain(`${SHUT} Ask them to hold it, or go to booth F07.`);
    expect(text(page)).toContain(NOTE);
    expect(page).not.toMatch(/name="note"|\/inbox\/new\?[^"]*card=\d+"/);
    expect(page).toContain('name="eta"');
    expect(page).toContain("ask=condition");
    expect(text(page)).not.toMatch(/block(ed|s)?\b/i);
  });
  it("has the button again for somebody whose hold was accepted", async () => {
    setFirstFrom(zoe.id, "known");
    const hold = requestReservation(casey.id, card, "", "3 PM");
    expect(text(await open())).toContain(`${SHUT} Go to booth F07 and ask there.`);
    expect(text(await open())).not.toMatch(/Send a message|time or note/);
    confirmReservation(zoe.id, hold.id);
    const page = await open();
    expect(text(page)).toContain("Message vendor about this card");
    expect(text(page)).not.toContain(SHUT);
  });
  const states: [string, string, () => void][] = [
    ["not at the show", "Ask for it to be brought, or go to booth F07.", () => setLocation(zoe.id, card, "off_site")],
    ["kept for their own collection", "Go to booth F07 and ask there.", () => getDb().prepare("UPDATE cards SET intent = 'pc'").run()],
    ["sold", "Go to booth F07 and ask there. See what else they have", () => setStatus(zoe.id, card, "sold")],
  ];
  it.each(states)("%s: still one other way, for somebody new and for somebody signed out", async (_, way, put) => {
    setFirstFrom(zoe.id, "known"); put();
    for (const who of [casey, null]) {
      asks.who = who;
      const page = await open();
      expect(text(page)).toContain(`${SHUT} ${way}`);
      expect(text(page)).not.toContain("Message vendor about");
    }
  });
});

describe("the setting itself", () => {
  const form = async () => { const page = await draw(FirstFromForm({ userId: zoe.id })), on = page.split("<label").slice(1).filter((l) => / checked/.test(l)).map(text); return { page: text(page), on }; };
  const send = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return firstFromAction({}, f); };
  it("always has the one that is on filled in, and one tap ends today’s", async () => {
    asks.who = zoe;
    expect((await form()).on).toEqual([expect.stringContaining("Anybody")]);
    setFirstFrom(zoe.id, "today");
    const now = await form();
    expect(now.on).toEqual([expect.stringContaining("For today, only people I already deal with")]);
    expect(now.page).toContain("On now: no messages from new people today.");
    // Saving it as it stands changes nothing.
    await send({ first: "today" });
    expect(firstFrom(zoe.id)).toBe("today");
    expect(await send({ first: "today", end: "1" })).toMatchObject({ message: "Saved. Anybody can write to you." });
    expect(firstFrom(zoe.id)).toBe("");
    expect((await form()).page).not.toMatch(/On now|For today/);
    await send({ first: "known" });
    expect((await form()).on).toEqual([expect.stringContaining("Only people I already deal with")]);
  });
});
