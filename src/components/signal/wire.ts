// Between the pages and the network, for every server action and every page that Next.js fetches, so that no button needs its own answer to
// "what if the signal goes now?". Next.js rejects what gets no answer: a form then ends in its error page with everything typed gone, and
// a page that refreshes itself is thrown away for a full load. (Its experimental.useOffline sends an action again by itself, on the word
// that a request without an answer never arrived. In a hall it often has.) Here instead:
//   a tap       gets an id. Without an answer its form goes on waiting, with what was typed in it, and we ask whether it has arrived. If so
//               it is sent again with the same id, which does nothing twice (src/lib/data/once.ts) and brings the answer. If not, the person
//               is asked. SignalStrip says all that.
//   a refresh   waits for the signal.
//   a page      is left to the service worker, which has the saved copy, and waits too where there is none.
// Installed by src/instrumentation-client.ts, before anything can be tapped. With an answer in time nothing is added but the id.
import { POCKET_PATH, SHOWS_CACHE, showUrl } from "@/lib/pocket/names";
import { ourAnswer } from "../answer";
import { TAPPED, TAP_HEADER } from "./names";

export interface Tap {
  id: string;
  /** What was on the button. */
  label: string;
  /** The page it was tapped on. */
  path: string;
  /** wait: we don't know. no: it did not arrive. again: on its way once more. yes: it arrived. */
  is: "wait" | "no" | "again" | "yes";
  /** Its page is gone, and with it what was typed. */
  old?: true;
}
export interface Signal { taps: Tap[]; /** Somebody tapped a link that nothing on the phone can open. */ page: boolean }

/** An answer that takes longer is one that may never come. */
export const PATIENCE_MS = 12_000;
/** After that the first try is given up, and sent again if it has arrived. A photo takes its time. */
const GIVE_UP_MS = 30_000, GIVE_UP_FILE_MS = 180_000;
/** A page of a show that is on the phone is not waited for longer. */
const PAGE_MS = 8_000;
const ASK_MS = 6_000, FIRST_MS = 1_500, LONGEST_MS = 10_000, THANKS_MS = 8_000;
/** A press this long ago is what a request is from. */
const PRESS_MS = 1_500;
const KEPT = "showswap:taps";

let state: Signal = { taps: [], page: false };
const listeners = new Set<() => void>();
export const NOTHING: Signal = { taps: [], page: false };
export const signalNow = () => state;
export function onSignal(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function set(next: Partial<Signal>): void {
  state = { ...state, ...next };
  // For the page after this one: which taps nobody knows the end of. No text and no names, only what is on our own buttons.
  try {
    const open = state.taps.filter((t) => t.is !== "yes");
    if (open.length) sessionStorage.setItem(KEPT, JSON.stringify(open)); else sessionStorage.removeItem(KEPT);
  } catch {}
  for (const l of listeners) l();
}
const change = (id: string, is: Tap["is"]) => set({ taps: state.taps.map((t) => (t.id === id ? { ...t, is } : t)) });
export const forget = (id: string) => set({ taps: state.taps.filter((t) => t.id !== id) });
function thank(id: string): void {
  change(id, "yes");
  setTimeout(() => forget(id), THANKS_MS);
}

const sendAgain = new Map<string, () => void>();
/** "Send again". */
export const again = (id: string) => sendAgain.get(id)?.();

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** Until it is worth asking again: after `ms`, or as soon as the phone says it is back. */
function pause(ms: number): Promise<void> {
  return new Promise((done) => {
    const end = () => { clearTimeout(timer); window.removeEventListener("online", end); done(); };
    const timer = setTimeout(end, ms);
    window.addEventListener("online", end);
  });
}

/** Kinds of taps that the phone can keep by itself until there is signal: by the name of a field of the form. Theirs take it over. */
type Keeper = (value: string, op: string, id: string) => boolean | Promise<boolean>;
const keepers = new Map<string, { lost: Keeper; sent: (value: string, op: string) => void }>();
export function keepTaps(field: string, lost: Keeper, sent: (value: string, op: string) => void): () => void {
  keepers.set(field, { lost, sent });
  return () => { keepers.delete(field); };
}
/** A field of a form on its way to a server action. React puts a number in front of its name when the action has bound arguments. */
export function field(body: unknown, name: string): string {
  if (body instanceof FormData) for (const [k, v] of body) if (typeof v === "string" && (k === name || k.endsWith(`_${name}`))) return v;
  return "";
}
const hasFile = (body: unknown) => body instanceof FormData && [...body.values()].some((v) => typeof v !== "string" && v.size > 50_000);

let press: { label: string; at: number } | null = null;
function pressed(e: Event): void {
  const el = e.type === "submit" ? (e as SubmitEvent).submitter : (e.target as Element | null)?.closest?.("button");
  if (el && !el.closest("[data-signal]")) press = { label: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60), at: Date.now() };
}

export function install(): void {
  const real = window.fetch.bind(window);

  /** What the server knows of a tap. Null: no answer of ours. */
  async function ask(id: string): Promise<string | null> {
    try {
      const told = await ourAnswer<{ tap?: string }>(await real(`/shows/-/live?of=tap&id=${id}`, { cache: "no-store", signal: AbortSignal.timeout(ASK_MS) }), "tap");
      return told?.tap ?? null;
    } catch { return null; }
  }
  /** Waits until the server answers, and gives what it said. */
  async function reach(id: string, first = FIRST_MS): Promise<string> {
    for (let wait = first; ; wait = Math.min(wait * 2, LONGEST_MS)) {
      await pause(wait);
      const told = document.visibilityState === "visible" ? await ask(id) : null;
      if (told) return told;
    }
  }

  /** All of an answer: a signal that goes halfway through is no answer either. */
  async function whole(res: Response): Promise<Response> {
    const got = new Response(res.body && await res.arrayBuffer(), { status: res.status, statusText: res.statusText, headers: res.headers });
    return Object.defineProperties(got, { url: { value: res.url }, redirected: { value: res.redirected } });
  }
  /** The Wi-Fi of a hall answers with a page of its own. */
  const isOurs = (res: Response) => (res.headers.get("content-type") ?? "").startsWith("text/x-component") || res.headers.has("x-action-redirect") || res.headers.has("x-nextjs-action-not-found");

  async function act(input: RequestInfo | URL, init: RequestInit): Promise<Response> {
    const mine = press && Date.now() - press.at < PRESS_MS ? press : null;
    press = null;
    // Something a page does by itself. Nobody waits for it.
    if (!mine) return real(input, init);
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    const headers = { ...(init.headers as Record<string, string>), [TAP_HEADER]: id }, path = location.pathname + location.search;
    const kept = [...keepers].find(([name]) => field(init.body, name)), what = kept ? field(init.body, kept[0]) : "", op = field(init.body, "op");
    const done = (res: Response) => {
      if (kept) kept[1].sent(what, op); else window.dispatchEvent(new Event(TAPPED));
      return res;
    };
    let out: Response | undefined, trying = false, stop: AbortController;
    const send = async () => {
      trying = true;
      stop = new AbortController();
      const mineNow = stop, over = setTimeout(() => mineNow.abort(), hasFile(init.body) ? GIVE_UP_FILE_MS : GIVE_UP_MS);
      try {
        const res = await whole(await real(input, { ...init, headers, signal: mineNow.signal }));
        if (isOurs(res)) out = res;
      } catch {}
      clearTimeout(over);
      trying = false;
    };
    let going = send();
    await Promise.race([going, sleep(PATIENCE_MS)]);
    if (out) return done(out);

    if (kept && await kept[1].lost(what, op, id)) return new Promise(() => {});
    set({ taps: [...state.taps, { id, label: mine.label, path, is: "wait" }] });
    for (let wait = FIRST_MS; !out; wait = Math.min(wait * 2, LONGEST_MS)) {
      const told = await Promise.race([reach(id, wait), going.then(() => (out ? "" : new Promise<string>(() => {})))]);
      if (out) break;
      // It may only be slow.
      if (trying) continue;
      if (told === "no") {
        change(id, "no");
        await new Promise<void>((go) => sendAgain.set(id, go));
        sendAgain.delete(id);
        change(id, "again");
        wait = FIRST_MS;
      }
      going = send();
      await Promise.race([going, sleep(PATIENCE_MS)]);
      if (!out) change(id, "wait");
    }
    // An answer may be a refusal, which the page says. "Sent" is said of what is written down.
    if (await ask(id) === "done") thank(id); else forget(id);
    return done(out);
  }

  const here = (url: URL) => url.pathname === location.pathname && url.search === location.search;
  async function load(input: RequestInfo | URL, init: RequestInit): Promise<Response> {
    const url = new URL(String(input), location.href);
    url.searchParams.delete("_rsc");
    const from = location.href, refresh = here(url), slug = POCKET_PATH.exec(url.pathname)?.[1];
    for (;;) {
      try {
        const live = real(input, init);
        // It is waited for below, and may have failed by then.
        live.catch(() => {});
        if (refresh) return await whole(await live);
        const saved = slug && navigator.serviceWorker?.controller && await caches.open(SHOWS_CACHE).then((c) => c.match(showUrl(slug))).catch(() => undefined);
        const res = saved ? await Promise.race([live, sleep(PAGE_MS)]) : await live;
        if (res) { if (state.page) set({ page: false }); return res; }
        url.searchParams.set("saved", "1");
        location.assign(url);
        return new Promise(() => {});
      } catch (e) {
        if (init.signal?.aborted) throw e;
        // Next.js goes on with a full load, and the service worker answers that.
        if (!refresh && navigator.serviceWorker?.controller) throw e;
        if (!refresh) set({ page: true });
        await reach("");
        // They have gone somewhere else since.
        if (location.href !== from) { set({ page: false }); return real(input, init); }
      }
    }
  }

  window.fetch = (input, init) => {
    const headers = init?.headers && !(init.headers instanceof Headers) && !Array.isArray(init.headers) ? (init.headers as Record<string, string>) : null;
    if (headers && init!.method === "POST" && "next-action" in headers) return act(input, init!);
    if (headers && "rsc" in headers && !("next-router-prefetch" in headers) && (init!.method ?? "GET") === "GET") return load(input, init!);
    return real(input, init);
  };
  window.addEventListener("submit", pressed, true);
  window.addEventListener("click", pressed, true);

  // Taps of the page before this one.
  let left: Tap[] = [];
  try { left = JSON.parse(sessionStorage.getItem(KEPT) ?? "[]") as Tap[]; } catch {}
  if (!Array.isArray(left) || !left.length) return;
  state = { taps: left.map((t) => ({ ...t, is: "wait", old: true })), page: false };
  for (const t of left) void reach(t.id, 100).then((told) => (told === "no" ? change(t.id, "no") : told === "done" ? thank(t.id) : forget(t.id)));
}

/** Signed out: the next person on this phone hears nothing of it. */
export const forgetTaps = () => { if (state.taps.length) set({ taps: [] }); };
