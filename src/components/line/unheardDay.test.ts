// "I can't hear you call", on the phone: said once, on at the next table the same day, off the next day, and never by itself.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MyNumber } from "@/lib/line/words";

// Read out by a page, and there is none here.
vi.mock("../aloud", () => ({ aloud: () => {}, aloudNews: () => {} }));

const number = (id: number, more: Partial<MyNumber> = {}) => ({ id, state: "waiting", number: id, table: id, why: "", ...more }) as MyNumber;
let box: Map<string, string>, server: MyNumber[], sent: { line: number; say: string; card: number }[], down: boolean;
const settle = () => new Promise((r) => setTimeout(r, 0));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2030, 5, 1, 13) });
  box = new Map(); server = []; sent = []; down = false;
  vi.resetModules();
  vi.stubGlobal("localStorage", { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) });
  vi.stubGlobal("fetch", async (_: string, o?: { body?: string }) => {
    if (down) throw new Error("no signal");
    if (o?.body) {
      const b = JSON.parse(o.body) as (typeof sent)[0];
      sent.push(b);
      if (b.say === "unheard") server = server.map((n) => (n.id === b.line ? number(n.id, b.card ? { unheard: true } : {}) : n));
    }
    return new Response(JSON.stringify({ v: `${Math.random()}`, numbers: server }), { headers: { "content-type": "application/json" } });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const said = () => sent.filter((s) => s.say === "unheard").map((s) => [s.line, s.card]);
/** As the button does it (Unheard.tsx). */
const tap = async (id: number, on: boolean) => { const { setUnheard } = await import("./unheardDay"), { tell } = await import("./kept"); setUnheard(7, id, on); await tell(7, "s", id, "unheard", on ? 1 : 0); await settle(); };
const look = async (who = 7) => { const { ask } = await import("./kept"); await ask(who, "s"); await settle(); };

it("is not sent by somebody who never tapped it, whatever else the phone knows", async () => {
  box.set("showswap-across", JSON.stringify({ me: "en", them: "en", deaf: new Date().toDateString() }));
  server = [number(1)]; await look(); await look();
  expect(sent).toEqual([]);
});
it("is on at the next number of the day without a tap, once, and off the next day", async () => {
  server = [number(1)]; await look(); await tap(1, true);
  server = [number(2)]; await look(); await look();
  expect(said()).toEqual([[1, 1], [2, 1]]); expect(server[0].unheard).toBe(true);
  vi.setSystemTime(new Date(2030, 5, 2, 10));
  server = [number(3)]; await look();
  expect(said()).toHaveLength(2); expect(box.has("showswap:unheard")).toBe(false);
});
it("is not on again after it was taken off, here or on another phone", async () => {
  server = [number(1)]; await look(); await tap(1, true);
  // On the other phone.
  server = [number(1)]; await look(); expect(said()).toEqual([[1, 1]]);
  await tap(1, false); server = [number(2)]; await look(); expect(said()).toEqual([[1, 1], [1, 0]]);
});
it("is said again for a number they have back, and not for another account on this phone", async () => {
  server = [number(1)]; await look(); await tap(1, true);
  server = [number(1, { state: "passed", back: true })]; await look();
  server = [number(1)]; await look(); expect(said()).toEqual([[1, 1], [1, 1]]);
  server = [number(5)]; await look(8); expect(said()).toHaveLength(2);
});
it("does not ask in a circle when the server says no", async () => {
  server = [number(1)]; await look(); await tap(1, true);
  let asked = 0;
  vi.stubGlobal("fetch", async (_: string, o?: { body?: string }) => { asked++; return new Response(JSON.stringify(o?.body ? { error: "No" } : { v: `${asked}`, numbers: [number(2)] }), { headers: { "content-type": "application/json" } }); });
  await look(); await settle(); await settle();
  expect(asked).toBeLessThan(5);
});
it("asks once for each number while “I do not hear well” is on, and the answer no is kept for that number and day", async () => {
  const { asksFor, sayNo } = await import("./unheardDay"), day = () => box.set("showswap-across", JSON.stringify({ me: "en", them: "en", deaf: new Date().toDateString() }));
  expect(asksFor(1)).toBe(false);
  day(); expect([asksFor(1), asksFor(2)]).toEqual([true, true]);
  sayNo(1); expect([asksFor(1), asksFor(2)]).toEqual([false, true]);
  server = [number(1), number(2)]; await look(); expect(sent).toEqual([]);
  vi.setSystemTime(new Date(2030, 5, 2, 10)); expect(asksFor(2)).toBe(false);
  day(); expect(asksFor(1)).toBe(true);
});
