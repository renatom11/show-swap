import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import { ValidationError, addCardsToCase, addToWalk, createShow, createWant, getCase, getOrCreateThread, getWalk, heardTap, once, registerForShow, saveImport, tapState } from "./index";
import { freshDb, imported, makeUser } from "./testkit";

const auth = vi.hoisted(() => ({ user: null as User | null, tap: "" }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), getCurrentUser: async () => auth.user, requireUser: async () => auth.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "x", origin: "http://x", ...(auth.tap && { "x-tap": auth.tap }) }), cookies: async () => ({ get: () => undefined }) }));

const TAP = "0123456789abcdef01234567", OTHER = "ffffffffffffffffffffffff";
const count = (sql: string, ...p: unknown[]) => (getDb().prepare(sql).get(...p) as { n: number }).n;
let me: User, vendor: User;
beforeEach(() => { freshDb(); me = makeUser("Fan"); vendor = makeUser("Vendor"); auth.user = me; auth.tap = ""; });

describe("one tap, one deed", () => {
  it("does nothing the second time, and gives the same answer", () => {
    const act = vi.fn(() => ({ id: 7 }));
    expect([once(me.id, TAP, act), once(me.id, TAP, act), act.mock.calls.length]).toEqual([{ id: 7 }, { id: 7 }, 1]);
    // Another tap is another deed, and so is somebody else's with the same id.
    once(me.id, OTHER, act); once(vendor.id, TAP, act);
    expect(act).toHaveBeenCalledTimes(3);
  });
  it("has nothing to say about what was refused: nothing of it is there, and it may be tried again", () => {
    expect(() => once(me.id, TAP, () => { createWant(me.id, { query: "mew" }); throw new ValidationError("no"); })).toThrow("no");
    expect(count("SELECT COUNT(*) n FROM wants WHERE user_id = ?", me.id)).toBe(0);
    expect(tapState(me.id, TAP)).toBe("no");
    expect(once(me.id, TAP, () => 1)).toBe(1);
  });
  it("without an id, or with something that is none, is as before", () => {
    const act = vi.fn(() => 1);
    for (const id of ["", "x", "'; DROP TABLE taps", "a".repeat(41)]) { once(me.id, id, act); once(me.id, id, act); heardTap(me.id, id); expect(tapState(me.id, id)).toBe("no"); }
    expect(act).toHaveBeenCalledTimes(8);
    expect(count("SELECT COUNT(*) n FROM taps")).toBe(0);
  });
  it("is forgotten after two days", () => {
    once(me.id, TAP, () => 1);
    getDb().prepare("UPDATE taps SET at = ?").run(new Date(Date.now() - 3 * 86_400_000).toISOString());
    vi.useFakeTimers({ now: Date.now() + 86_400_000, toFake: ["Date"] });
    try { once(me.id, OTHER, () => 1); } finally { vi.useRealTimers(); }
    expect([tapState(me.id, TAP), tapState(me.id, OTHER)]).toEqual(["no", "done"]);
  });
  it("tells only the one who tapped", () => {
    once(me.id, TAP, () => 1); heardTap(me.id, OTHER);
    expect([tapState(me.id, TAP), tapState(me.id, OTHER), tapState(vendor.id, TAP), tapState(vendor.id, OTHER)]).toEqual(["done", "heard", "no", "no"]);
  });
});

describe("a form that is sent again after a lost signal", () => {
  const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
  function hall() {
    const show = createShow(vendor.id, { name: "Hall", starts_on: new Date().toISOString().slice(0, 10), timezone: "UTC" });
    const at = registerForShow(vendor.id, show.id, "A1").id;
    addCardsToCase(vendor.id, show.id, saveImport(vendor.id, "generic", [imported({ name: "Mew" })]).cardIds);
    return { show, card: getCase(at)[0] };
  }
  it("is one hold and one message, and a hold that was turned down meanwhile does not come back", async () => {
    const { card } = hall(), { reserveCard } = await import("@/app/shows/[slug]/cards/[showCardId]/actions"), { sendReply } = await import("@/app/inbox/[threadId]/actions");
    auth.tap = TAP;
    const hold = () => reserveCard({}, form({ showCardId: String(card.show_card_id), eta: "vers 14h30" }));
    const first = await hold();
    expect(first).toMatchObject({ said: "Hold asked, not answered yet.", at: "my-hold" });
    getDb().prepare("UPDATE reservations SET status = 'declined'").run();
    expect(await hold()).toEqual(first);
    expect(count("SELECT COUNT(*) n FROM reservations")).toBe(1);
    auth.tap = OTHER;
    const thread = getOrCreateThread(me.id, vendor.id, { showCardId: card.show_card_id }).id, before = count("SELECT COUNT(*) n FROM messages");
    for (let i = 0; i < 3; i++) expect(await sendReply({}, form({ threadId: String(thread), body: "Hello" }))).toEqual({ sent: true });
    expect(count("SELECT COUNT(*) n FROM messages") - before).toBe(1);
  });
  it("says that the time is gone when it is, and only then", async () => {
    const { card } = hall(), { reserveCard } = await import("@/app/shows/[slug]/cards/[showCardId]/actions");
    const save = async (eta: string) => (await reserveCard({}, form({ showCardId: String(card.show_card_id), eta }))).said;
    expect([await save("Today, 3:00 PM"), await save("Today, 3:00 PM"), await save(""), await save("")]).toEqual(["Hold asked, not answered yet.", "Saved. The vendor sees the new details.", expect.stringMatching(/Your time is taken away/), "Saved. The vendor sees the new details."]);
  });
  it("is one line to sell and one card, also in the forms that share a helper", async () => {
    const { show, card } = hall(), { addLineAction } = await import("@/app/shows/[slug]/sell/actions"), { holdCopyAction } = await import("@/app/shows/[slug]/cards/[showCardId]/copies/actions");
    auth.tap = TAP;
    for (let i = 0; i < 2; i++) await expect(addLineAction(show.id, {}, form({ line: "a binder of Sword and Shield holos" }))).rejects.toThrow("NEXT_REDIRECT");
    expect((getDb().prepare("SELECT list FROM selling_lists WHERE user_id = ?").get(me.id) as { list: string }).list.match(/Sword and Shield/g)).toHaveLength(1);
    auth.tap = OTHER;
    const said = await holdCopyAction(card.show_card_id, {}, form({}));
    getDb().prepare("UPDATE reservations SET status = 'declined'").run();
    expect([await holdCopyAction(card.show_card_id, {}, form({})), count("SELECT COUNT(*) n FROM reservations")]).toEqual([said, 1]);
  });
  it("a stop ticked without signal counts once, also when the first try had arrived, and only for whoever ticked it", async () => {
    const { show, card } = hall(), { POST, GET } = await import("@/app/shows/[slug]/live/route");
    addToWalk(me.id, card.show_card_id);
    const stop = getWalk(me.id, show.id).stops[0].show_vendor_id;
    const send = async (b: object) => (await POST(new Request(`http://x/shows/${show.slug}/live`, { method: "POST", headers: { origin: "http://x", host: "x", "content-type": "application/json" }, body: JSON.stringify(b) }))).status;
    expect(await send({ who: vendor.id, walk: stop, say: "done", tap: TAP, ageMs: 5 })).toBe(409);
    expect(await send({ who: me.id, walk: stop, say: "done", tap: TAP, ageMs: 60_000 })).toBe(200);
    expect(getWalk(me.id, show.id)).toMatchObject({ stops: [], done: [{ show_vendor_id: stop }] });
    expect(await send({ who: me.id, walk: stop, say: "reopen", tap: OTHER, ageMs: 0 })).toBe(200);
    expect(await send({ who: me.id, walk: stop, say: "done", tap: TAP, ageMs: 90_000 })).toBe(200);
    expect(getWalk(me.id, show.id).stops).toHaveLength(1);
    const ask = async (id: string) => (await (await GET(new Request(`http://x/shows/-/live?of=tap&id=${id}`), { params: Promise.resolve({ slug: "-" }) })).json()).tap;
    expect([await ask(TAP), await ask("aaaaaaaaaaaaaaaaaaaaaaaa")]).toEqual(["done", "no"]);
    auth.user = null;
    expect(await ask(TAP)).toBe("no");
  });
});
