// Between the pages and the network, for every server action and every page that Next.js fetches, so that no button needs its own answer to
// "what if the signal goes now?". Next.js rejects what gets no answer: a form then ends in its error page with everything typed gone, and
// a page that refreshes itself is thrown away for a full load. (Its experimental.useOffline sends an action again by itself, on the word
// that a request without an answer never arrived. In a hall it often has.) Here instead:
//   a tap       gets an id. Without an answer its form goes on waiting, with what was typed in it, and we ask whether it has arrived. If so
//               it is sent again with the same id, which does nothing twice (src/lib/data/once.ts) and brings the answer. If not, the person
//               is asked. SignalStrip says all that, also on the next page and on the saved copy.
//   an answer   may bring something that this page has no script for yet. It waits for that script: without it the page breaks and is
//               thrown away for the saved copy, and nobody learns that the tap arrived.
//   a refresh   waits for the signal.
//   a page      is left to the service worker, which has the saved copy, and waits too where there is none.
// Installed by src/instrumentation-client.ts, before anything can be tapped. With an answer in time nothing is added but the id.
import { POCKET_PATH, SHOWS_CACHE, showUrl } from "@/lib/pocket/names";
import { ourAnswer } from "../answer";
import { SIGNAL, TAPPED, TAP_HEADER } from "./names";

export interface Tap {
  id: string;
  /** What was on the button. */
  label: string;
  /** Whose page or row it was on: the card, the vendor. */
  about?: string;
  /** What it is, where the button does not say it well: "Your hold for", with the name after it. */
  kind?: "hold" | "message";
  /** The page it was tapped on. */
  path: string;
  /** wait: we don't know. no: it did not arrive. again: on its way once more. yes: it arrived. came: and the page can't show it yet. heard: it arrived, and may have been refused. */
  is: "wait" | "no" | "again" | "yes" | "came" | "heard";
  /** What the site answered, in its own words. */
  said?: string;
  /** Read out already, as it is. */
  told?: Tap["is"];
  /** Its page is gone. */
  old?: true;
  /** The account it was tapped in. */
  who?: number | null;
  /** All that went out, with what was typed, so that any page of this tab can send it again. Never of a form with a secret in it. */
  form?: { headers: Record<string, string>; body: string | [string, string][] };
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
const PARTS = /\/_next\/static\/[^"'\\\s)<>]+\.(?:js|css)/g;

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
  keep();
  for (const l of listeners) l();
}
/** For the page after this one: the taps whose end nobody was told. In this tab only, and gone with the news or at sign-out. */
function keep(also: Iterable<Tap> = []): void {
  try {
    const open = [...state.taps.filter((t) => t.is !== "yes" || t.old), ...also];
    if (open.length) sessionStorage.setItem(KEPT, JSON.stringify(open)); else sessionStorage.removeItem(KEPT);
  } catch {}
}
const change = (id: string, is: Tap["is"], said?: string) => set({ taps: state.taps.map((t) => (t.id === id ? { ...t, is, ...(said && { said }) } : t)) });
export const forget = (id: string) => set({ taps: state.taps.filter((t) => t.id !== id) });
/** Good news goes by itself, once somebody has had the time to read it. */
function thanked(id: string): void {
  setTimeout(() => (document.visibilityState === "visible" ? forget(id) : thanked(id)), THANKS_MS);
}
function thank(id: string, said?: string): void {
  change(id, "yes", said);
  if (state.taps.find((t) => t.id === id)?.old) window.dispatchEvent(new Event(TAPPED));
  thanked(id);
}
/** All of them have been read out. */
export const told = () => { if (state.taps.some((t) => t.told !== t.is)) set({ taps: state.taps.map((t) => ({ ...t, told: t.is })) }); };

let me: number | null | undefined;
/** Whose page this is. What somebody else tapped in this tab is nobody's business here. */
export function tapsOf(who: number | null): void {
  me = who;
  if (state.taps.some((t) => who === null || (t.who !== undefined && t.who !== who))) set({ taps: who === null ? [] : state.taps.filter((t) => t.who === undefined || t.who === who) });
}

/** Out there, and nobody was told anything about them yet. */
const flying = new Map<string, Tap>();
let last: { tap: Tap; at: number } | null = null;
/** The page breaks right after an answer (./Broken): the next one says what it was. */
export function carryOver(): void {
  if (last && Date.now() - last.at < GIVE_UP_MS) set({ taps: [...state.taps.filter((t) => t.id !== last!.tap.id), last.tap] });
}

const SECRET = /pass|secret|token|code|key$/i, FORM_MAX = 20_000;
/** What went out, as text. undefined: a photo, too long, or nothing that should lie on a phone. */
function copyOf(headers: Record<string, string>, body: unknown, path: string): Tap["form"] {
  if (/^\/(account|in|signin|signup)\b/.test(path)) return;
  if (typeof body === "string") return body.length < FORM_MAX ? { headers, body } : undefined;
  if (!(body instanceof FormData)) return;
  const all = [...body].filter((f): f is [string, string] => typeof f[1] === "string");
  if (all.length !== [...body].length || all.some(([k]) => !k.includes("$ACTION") && SECRET.test(k)) || JSON.stringify(all).length > FORM_MAX) return;
  return { headers, body: all };
}
/** The answer of an action, in the words that the page would have said. */
function wordsOf(answer: string): { said?: string; error?: string } {
  const row = /"a":"\$@(\w+)"/.exec(answer)?.[1], line = row && answer.split("\n").find((l) => l.startsWith(`${row}:{`));
  try {
    const got = JSON.parse(line ? line.slice(row!.length + 1) : "{}") as Record<string, unknown>, text = (v: unknown) => (typeof v === "string" && v && !v.startsWith("$") ? v : undefined);
    return { said: text(got.said) ?? text(got.message), error: text(got.error) };
  } catch { return {}; }
}

const sendAgain = new Map<string, () => void>();
/** "Send again". */
export const again = (id: string) => (sendAgain.get(id) ?? (() => resend(id)))();
let resend: (id: string) => void = () => {};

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

const plain = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
/** Pages whose heading is the name of a card, a person, a show, a lot or a set. Any other heading is the title of a page, and nobody asked for that. */
const NAMED = /^\/(shows\/[^/]+(\/(cards|vendors|lots)\/\d+)?|inbox\/\d+|sets\/\d+|cards\/lists\/\d+|handover\/[^/]+|my-shows\/[^/]+\/(handover|stamp)\/\d+)$/;
/** What the button is about: what it says itself (data-about), the name on the row of a list that it stands in, or else on the page. */
function aboutOf(el: Element, label: string): string {
  const name = el.closest<HTMLElement>("[data-about]")?.dataset.about ?? (plain(el.closest("li,article")?.querySelector("h2,h3,h4,a[href*='/cards/']")) || (el.closest("main") && NAMED.test(location.pathname) ? plain(document.querySelector("main h1")) : ""));
  return label.includes(name) ? "" : name;
}
let press: { label: string; at: number; about: string; kind?: Tap["kind"] } | null = null;
function pressed(e: Event): void {
  const el = e.type === "submit" ? (e as SubmitEvent).submitter : (e.target as Element | null)?.closest?.("button");
  if (el && !el.closest("[data-signal]")) press = { label: plain(el), at: Date.now(), about: aboutOf(el, plain(el)), kind: el.closest<HTMLElement>("[data-sends]")?.dataset.sends as Tap["kind"] };
}

export function install(): void {
  const real = window.fetch.bind(window);

  /** What the server knows of a tap. Null: no answer of ours. */
  async function ask(id: string): Promise<string | null> {
    try {
      const told = await ourAnswer<{ tap?: string; who?: number }>(await real(`/shows/-/live?of=tap&id=${id}`, { cache: "no-store", signal: AbortSignal.timeout(ASK_MS) }), "tap");
      if (told) window.dispatchEvent(new Event(SIGNAL));
      const whose = state.taps.find((t) => t.id === id);
      // Somebody else is signed in now.
      if (told?.who && whose?.old && whose.who !== undefined && whose.who !== told.who) { forget(id); return "other"; }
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
  /** Everything that an answer needs to be shown is on the phone. It stays in the browser's cache, where the page finds it. */
  async function hasParts(text: string): Promise<boolean> {
    const files = [...new Set(text.match(PARTS))].filter((f) => !document.querySelector(`script[src="${f}"],link[href="${f}"]`));
    try { return (await Promise.all(files.map(async (f) => { const r = await real(f, { cache: "force-cache" }); await r.arrayBuffer(); return r.ok; }))).every(Boolean); } catch { return false; }
  }
  async function partsOf(text: string, late: () => void): Promise<void> {
    for (let wait = FIRST_MS, told = false; !(await hasParts(text)); wait = Math.min(wait * 2, LONGEST_MS)) {
      // It is out of date, and the page finds that out by itself.
      if (told && await ask("") !== null) return;
      if (!told) { told = true; late(); }
      await pause(wait);
    }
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
    const form = kept ? undefined : copyOf(headers, init.body, path);
    const tap: Tap = { id, label: mine.label, path, is: "wait", ...(mine.about && { about: mine.about }), ...(mine.kind && { kind: mine.kind }), ...(me !== undefined && { who: me }), ...(form && { form }) };
    const done = async (res: Response) => {
      flying.delete(id);
      if (kept) kept[1].sent(what, op);
      const text = await res.clone().text(), { said, error } = wordsOf(text), known = { ...tap, form: undefined, ...(said && { said }) };
      if (!kept && !error) last = { tap: { ...known, is: "yes", old: true }, at: Date.now() };
      // The answer is here, and the signal went before what it needs on the page: said now, shown later.
      await partsOf(text, () => { if (!kept && !error) set({ taps: [...state.taps.filter((t) => t.id !== id), { ...known, is: "came" }] }); });
      if (last?.tap.id === id) last.at = Date.now();
      if (state.taps.some((t) => t.id === id && t.is === "came")) thank(id);
      if (!kept) window.dispatchEvent(new Event(TAPPED));
      return res;
    };
    if (!kept) flying.set(id, tap);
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
    flying.delete(id);
    set({ taps: [...state.taps, tap] });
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
    if (await ask(id) === "done") thank(id, wordsOf(await (out as Response).clone().text()).said); else forget(id);
    return done(out);
  }

  /** From a page after its own: the same request with the same id. Nothing here waits for the answer but the strip. */
  resend = async (id) => {
    const t = state.taps.find((x) => x.id === id);
    if (!t?.form || t.is !== "no") return;
    change(id, "again");
    const { headers, body } = t.form, form = typeof body === "string" ? body : new FormData();
    if (typeof body !== "string") for (const [k, v] of body) (form as FormData).append(k, v);
    let text = "", away = false;
    try {
      const res = await whole(await real(t.path, { method: "POST", headers, body: form, signal: AbortSignal.timeout(GIVE_UP_MS) }));
      if (isOurs(res)) text = await res.text();
      away = res.headers.has("x-action-redirect") || res.headers.has("x-nextjs-action-not-found");
    } catch {}
    const words = wordsOf(text);
    if (words.error) return change(id, "heard", words.error);
    if (!text) change(id, "wait");
    settle(id, await reach(id, 100), words.said, away);
  };
  /** What the site knows of a tap whose page is gone. `away`: it can only be done on its own page. */
  function settle(id: string, told: string, said?: string, away?: boolean): void {
    if (told === "no") {
      if (away) set({ taps: state.taps.map((t) => (t.id === id ? { ...t, form: undefined } : t)) });
      change(id, "no");
    } else if (told === "done" || (told === "heard" && said)) thank(id, said);
    else if (told === "heard") change(id, "heard");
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
        if (refresh) {
          const got = await whole(await live);
          await partsOf(await got.clone().text(), () => {});
          return got;
        }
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

  // The page goes before the answer came.
  window.addEventListener("pagehide", () => { if (flying.size) keep(flying.values()); });

  // Taps of the page before this one.
  let left: Tap[] = [];
  try { left = JSON.parse(sessionStorage.getItem(KEPT) ?? "[]") as Tap[]; } catch {}
  if (!Array.isArray(left) || !left.length) return;
  const arrived = (t: Tap) => t.is === "yes" || t.is === "came";
  /** The site has refused it, and said why. That stays so: asked again, it may not remember, and it would look like a tap that never arrived. */
  const refused = (t: Tap) => t.is === "heard" && Boolean(t.said);
  state = { taps: left.map((t) => ({ ...t, is: arrived(t) ? "yes" : refused(t) ? "heard" : "wait", old: true })), page: false };
  for (const t of left) {
    if (refused(t)) continue;
    // Said once: without signal it would stand there for many pages.
    if (arrived(t)) thanked(t.id);
    void reach(t.id, 100).then((told) => (arrived(t) ? window.dispatchEvent(new Event(TAPPED)) : settle(t.id, told)));
  }
}

