import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PATIENCE_MS } from "./wire";

const RSC = { headers: { "content-type": "text/x-component" } };
type Net = (url: string, init?: RequestInit) => Response | Promise<Response>;
let net: Net, calls: { url: string; tap: string }[], on: Record<string, ((e: unknown) => void)[]>, session: Map<string, string>, goes: string[], controller: object | null, saved: boolean;
const click = (label: string) => { for (const f of on.click) f({ type: "click", target: { closest: (s: string) => (s === "button" ? { textContent: label, closest: () => null } : null) } }); };
const down: Net = () => { throw new TypeError("Failed to fetch"); };
async function page() {
  vi.resetModules();
  on = {};
  const window = { addEventListener: (n: string, f: (e: unknown) => void) => (on[n] ??= []).push(f), removeEventListener: (n: string, f: (e: unknown) => void) => { on[n] = (on[n] ?? []).filter((x) => x !== f); }, dispatchEvent: (e: Event) => { for (const f of on[e.type] ?? []) f(e); return true; },
    fetch: async (url: string, init?: RequestInit) => { calls.push({ url: String(url), tap: (init?.headers as Record<string, string>)?.["x-tap"] ?? "" }); return net(String(url), init); } };
  vi.stubGlobal("window", window);
  const wire = await import("./wire");
  wire.install();
  const send = (body: BodyInit = "[]") => (window.fetch as unknown as typeof fetch)("/x", { method: "POST", headers: { "next-action": "abc" }, body });
  const load = (url: string) => (window.fetch as unknown as typeof fetch)(url, { headers: { rsc: "1" } });
  return { wire, window, send, load, is: () => wire.signalNow().taps.map((t) => t.is) };
}
const posts = () => calls.filter((c) => c.tap), asks = () => calls.filter((c) => c.url.includes("of=tap"));
beforeEach(() => {
  vi.useFakeTimers(); calls = []; session = new Map(); goes = []; controller = null; saved = false;
  vi.stubGlobal("location", { pathname: "/shows/x/cards/1", search: "", href: "https://s.test/shows/x/cards/1", assign: (u: unknown) => goes.push(String(u)) });
  vi.stubGlobal("document", { visibilityState: "visible" });
  vi.stubGlobal("navigator", { serviceWorker: { get controller() { return controller; } } });
  vi.stubGlobal("caches", { open: async () => ({ match: async () => (saved ? new Response("{}") : undefined) }) });
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => session.set(k, v), removeItem: (k: string) => session.delete(k) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("what the notice names", () => {
  const press = (label: string, about?: string) => { for (const f of on.click) f({ type: "click", target: { closest: () => ({ textContent: label, closest: (s: string) => (s === "[data-signal]" || s === "li,article" ? null : s === "[data-about]" ? (about ? { dataset: { about } } : null) : s === "[data-sends]" ? (about ? { dataset: { sends: "hold" } } : null) : {}) }) } }); };
  const at = async (path: string, title: string, about?: string) => {
    const p = await page(); net = down;
    vi.stubGlobal("location", { pathname: path, search: "", href: `https://s.test${path}`, assign: () => {} });
    vi.stubGlobal("document", { visibilityState: "visible", querySelector: () => ({ textContent: title }) });
    press("Ask them to hold these 2", about); void p.send(); await vi.advanceTimersByTimeAsync(10);
    return p.wire.signalNow().taps.at(-1);
  };
  it("is what was asked for, or the name of the thing the page is about, and never the title of a page", async () => {
    expect(await at("/shows/x/vendors/3/table", "What Pete will see", "2 cards at Pete")).toMatchObject({ about: "2 cards at Pete", kind: "hold" });
    for (const path of ["/shows/x/vendors/3/table", "/shows/x/walk", "/reservations", "/trades/new", "/cards/3"]) expect(await at(path, "The title of a page")).not.toHaveProperty("about");
    for (const path of ["/shows/x/cards/3", "/shows/x/vendors/3", "/inbox/6", "/shows/x"]) expect(await at(path, "Umbreon V")).toMatchObject({ about: "Umbreon V" });
  });
});
describe("a tap", () => {
  it("with an answer goes out once with an id, and nothing is shown or asked", async () => {
    const p = await page(); net = () => new Response("0:{}", RSC);
    let told = 0; p.window.addEventListener("showswap:tapped", () => { told++; });
    click("Hold it"); expect(await (await p.send()).text()).toBe("0:{}");
    expect([calls.length, posts().length, told, p.is(), session.size]).toEqual([1, 1, 1, [], 0]);
    expect(posts()[0].tap).toMatch(/^[0-9a-f]{24}$/);
  });
  it("that did not arrive waits, says so, and is sent again with the same id only when asked for, once for two taps", async () => {
    const p = await page(); net = down;
    let got = ""; click("Hold it"); void p.send().then(async (r) => { got = await r.text(); });
    await vi.advanceTimersByTimeAsync(60_000);
    expect([p.is(), p.wire.signalNow().taps[0].label, posts().length, got]).toEqual([["wait"], "Hold it", 1, ""]);
    const done = new Set<string>();
    net = (url, init) => { if (url.includes("of=tap")) return Response.json({ tap: done.has(url.split("id=")[1]) ? "done" : "no" }); done.add((init!.headers as Record<string, string>)["x-tap"]); return new Response("yes", RSC); };
    await vi.advanceTimersByTimeAsync(11_000);
    expect([p.is(), posts().length]).toEqual([["no"], 1]);
    const id = p.wire.signalNow().taps[0].id; p.wire.again(id); p.wire.again(id);
    await vi.advanceTimersByTimeAsync(10);
    expect([p.is(), got, posts().map((c) => c.tap)]).toEqual([["yes"], "yes", [id, id]]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(p.is()).toEqual([]);
  });
  it("that arrived without an answer fetches it by itself: also behind the Wi-Fi's own page, and when the answer broke off", async () => {
    for (const lost of [down, () => new Response("<html>Sign in to HallNet</html>", { headers: { "content-type": "text/html" } }), () => new Response(new ReadableStream({ start: (c) => c.error(new TypeError("network error")) }), RSC)] as Net[]) {
      calls = [];
      const p = await page(); let first = true;
      net = (url, init) => { if (url.includes("of=tap")) return Response.json({ tap: "done" }); if (first) { first = false; return lost(url, init); } return new Response("yes", RSC); };
      let got = ""; click("Send"); void p.send().then(async (r) => { got = await r.text(); });
      await vi.advanceTimersByTimeAsync(3_000);
      expect([got, posts().length, p.is()]).toEqual(["yes", 2, ["yes"]]);
    }
  });
  it("that is only slow is not sent twice", async () => {
    const p = await page(); let arrive: (r: Response) => void = () => {};
    net = (url) => (url.includes("of=tap") ? Response.json({ tap: "heard" }) : new Promise((r) => { arrive = r; }));
    let got = ""; click("Send"); void p.send().then(async (r) => { got = await r.text(); });
    await vi.advanceTimersByTimeAsync(PATIENCE_MS + 5_000);
    expect(p.is()).toEqual(["wait"]);
    arrive(new Response("late", RSC)); await vi.advanceTimersByTimeAsync(10);
    expect([got, posts().length, p.is()]).toEqual(["late", 1, []]);
  });
  it("whose page is gone is known to the next one, and what a page does by itself is nobody's", async () => {
    let p = await page(); net = down;
    click("Send"); void p.send(); await vi.advanceTimersByTimeAsync(100);
    await expect(p.send()).rejects.toThrow("Failed to fetch");
    net = () => Response.json({ tap: "no" }); p = await page(); await vi.advanceTimersByTimeAsync(200);
    expect(p.wire.signalNow().taps).toMatchObject([{ is: "no", old: true, label: "Send", path: "/shows/x/cards/1" }]);
    p.wire.tapsOf(null); expect(session.size).toBe(0);
  });
  it("can be sent again from another page, with what was typed and the same id, and goes when somebody else signs in", async () => {
    let p = await page(); net = down; p.wire.tapsOf(7);
    const form = new FormData(); form.set("1_eta", "around 3"); form.set("1_note", "For my brother");
    click("Ask them to hold it"); void p.send(form); await vi.advanceTimersByTimeAsync(100);
    const id = posts()[0].tap;
    net = () => Response.json({ tap: "no", who: 7 }); p = await page(); p.wire.tapsOf(7); await vi.advanceTimersByTimeAsync(200);
    expect(p.wire.signalNow().taps).toMatchObject([{ is: "no", old: true }]);
    const out: string[] = [];
    net = async (url, init) => { if (url.includes("of=tap")) return Response.json({ tap: "done", who: 7 }); out.push([...(init!.body as FormData).values()].join()); return new Response("0:{}", RSC); };
    calls = []; p.wire.again(id); await vi.advanceTimersByTimeAsync(200);
    expect([posts().map((c) => c.tap), p.is()]).toEqual([[id], ["yes"]]);
    expect(out[0]).toContain("around 3"); expect(out[0]).toContain("For my brother");
    p.wire.tapsOf(8); expect([p.is(), session.get("showswap:taps") ?? "[]"]).toEqual([[], "[]"]);
  });
  it("that arrived after all goes by itself on the next page too, once somebody can have read it, and is read out once", async () => {
    let p = await page(); net = down; click("Send"); void p.send(); await vi.advanceTimersByTimeAsync(100);
    net = () => Response.json({ tap: "done" }); let signal = 0; p = await page(); p.window.addEventListener("showswap:signal", () => { signal++; });
    await vi.advanceTimersByTimeAsync(200);
    expect([p.is(), signal]).toEqual([["yes"], 1]);
    p.wire.told();
    // The page after that one.
    p = await page(); expect(p.wire.signalNow().taps).toMatchObject([{ is: "yes", told: "yes" }]);
    (document as { visibilityState: string }).visibilityState = "hidden"; await vi.advanceTimersByTimeAsync(60_000); expect(p.is()).toEqual(["yes"]);
    (document as { visibilityState: string }).visibilityState = "visible"; await vi.advanceTimersByTimeAsync(20_000); expect(p.is()).toEqual([]);
  });
  it("that the site refused keeps its reason on every page after, is not asked about again, and one lost with the signal can still be sent again", async () => {
    let p = await page(); net = down;
    click("Ask them to hold it"); void p.send(); await vi.advanceTimersByTimeAsync(100);
    net = () => Response.json({ tap: "no" }); p = await page(); await vi.advanceTimersByTimeAsync(200);
    const id = posts()[0].tap; expect(p.wire.signalNow().taps).toMatchObject([{ is: "no", form: { body: "[]" } }]);
    const why = "Not sent. You have 15 requests at this show that nobody has answered yet. Go to booth B14 and ask there";
    net = (url) => (url.includes("of=tap") ? Response.json({ tap: "no" }) : new Response(`0:{"a":"$@1"}\n1:{"error":"${why}"}`, RSC));
    p.wire.again(id); await vi.advanceTimersByTimeAsync(200);
    // The first page still asks in here; in a browser it is gone.
    vi.clearAllTimers();
    for (let n = 0; n < 3; n++) {
      expect(p.wire.signalNow().taps).toMatchObject([{ is: "heard", said: why }]);
      calls = []; p = await page(); await vi.advanceTimersByTimeAsync(20_000);
      expect(calls).toEqual([]);
    }
  });
  it("that arrived is not said for longer because the signal went again", async () => {
    let p = await page(); net = down; click("Send"); void p.send(); await vi.advanceTimersByTimeAsync(100);
    net = () => Response.json({ tap: "done" }); p = await page(); await vi.advanceTimersByTimeAsync(200);
    net = down; p = await page(); expect(p.is()).toEqual(["yes"]);
    await vi.advanceTimersByTimeAsync(9_000); expect(p.is()).toEqual([]);
    p = await page(); expect(p.is()).toEqual([]);
  });
  it("with a password in it is never kept", async () => {
    const p = await page(); net = down;
    const form = new FormData(); form.set("1_password", "hunter2");
    click("Save"); void p.send(form); await vi.advanceTimersByTimeAsync(100);
    expect(session.size).toBe(1); expect([...session.values()].join()).not.toContain("hunter2");
  });
  it("of a kind that the phone keeps is handed over, with its button and its id", async () => {
    const p = await page(); net = down; const lost = vi.fn(() => true), sent = vi.fn();
    p.wire.keepTaps("tick", lost, sent);
    const form = () => { const f = new FormData(); f.set("1_tick", "12"); f.set("1_op", "done"); return f; };
    click("Done here"); void p.send(form()); await vi.advanceTimersByTimeAsync(20);
    expect([lost.mock.calls, p.is()]).toEqual([[["12", "done", posts()[0].tap]], []]);
    net = () => new Response("ok", RSC); click("Done here"); await p.send(form());
    expect(sent).toHaveBeenCalledWith("12", "done");
  });
});

describe("a page", () => {
  it("that refreshes itself without signal waits, and is not thrown away", async () => {
    const p = await page(); controller = {}; net = down; let got = "";
    void p.load("/shows/x/cards/1?_rsc=1").then(async (r) => { got = await r.text(); });
    await vi.advanceTimersByTimeAsync(20_000);
    expect([got, p.wire.signalNow().page]).toEqual(["", false]);
    net = (url) => (url.includes("of=tap") ? Response.json({ tap: "no" }) : new Response("new", RSC));
    await vi.advanceTimersByTimeAsync(11_000);
    expect(got).toBe("new");
  });
  it("somebody taps is left to the saved copy, and waits where there is none", async () => {
    const p = await page(); net = down; controller = {};
    await expect(p.load("/shows/x/vendors/2?_rsc=1")).rejects.toThrow();
    controller = null; void p.load("/shows/x/vendors/2?_rsc=1"); await vi.advanceTimersByTimeAsync(50);
    expect(p.wire.signalNow().page).toBe(true);
  });
  it("of a saved show is not waited for longer than eight seconds", async () => {
    const p = await page(); controller = {}; saved = true; net = () => new Promise(() => {});
    void p.load("/shows/x/vendors/2?_rsc=1"); await vi.advanceTimersByTimeAsync(7_900); expect(goes).toEqual([]);
    await vi.advanceTimersByTimeAsync(200); expect(goes).toEqual(["https://s.test/shows/x/vendors/2?saved=1"]);
    expect(asks()).toEqual([]);
  });
});
