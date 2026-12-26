"use client";
// After an action: one short sentence for whoever cannot see what changed, and the focus on something they can go on from. The one live
// region stands in the layout, which a refresh of the page leaves alone. Three ways in, and no page needs its own:
//   useAloud(action, …)   instead of useActionState: says `said` or `message` of the answer, and puts the focus on the element with the id `at`
//   <SayAloud text at />  the page says how it is now: heard when it changes, and on arrival after a form was sent
//   aloud(text, at)       from code of the phone's own
//   aloudNews(text)       what came by itself, not after a press: never in the place of something else that is being said
// Without `at` the focus stays, or goes to what stands where the pressed button stood. Nobody who uses a mouse or a finger is scrolled
// anywhere, except to an answer that would be out of sight. Without a script nothing of this happens, and forms work as they did.
import { useActionState, useEffect, useRef } from "react";

export interface Answer { said?: string; at?: string; message?: string }

const REGION = "aloud", HEADING = "h1,h2,h3", CAN = "a[href],button,summary,input,select,textarea,[tabindex]";
/** How long after a press the page may still be rebuilt because of it, and how long a slow answer still belongs to it. */
const WATCH_MS = 4000, OURS_MS = 30_000, KEEP_MS = 15_000;

/** The last thing that was pressed, and where it stood: by the time the answer is there it may be gone. */
interface Press { el: HTMLElement; up: { el: Element; near: Element | null }[]; /** With a key, not a pointer. */ keys: boolean; at: number; /** It sent a form. */ sent: boolean }
let press: Press | null = null;
let words: ReturnType<typeof setTimeout> | undefined;
/** When something was last said, and what waits for its turn: a message that comes together with "You are next" is heard as well. */
let told = 0, takes = 0, waiting: { text: string; said?: () => void }[] = [], turn: ReturnType<typeof setTimeout> | undefined;
const LET_SPEAK_MS = 4000, A_SIGN_MS = 75;
/** A page that has just been loaded: a screen reader says its name first, and would talk over what comes at once. */
const OPENS_MS = 2000, opened = Date.now();
let watch: { of: Press | null; id?: string; end: () => void } | null = null;

function heard(e: MouseEvent): void {
  const el = (e.target as Element | null)?.closest?.<HTMLElement>("a,button,summary,input,select,textarea");
  if (!el) return;
  const up: Press["up"] = [];
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) up.push({ el: n, near: n.nextElementSibling ?? n.previousElementSibling });
  press = { el, up, keys: e.detail === 0, at: Date.now(), sent: false };
}
const sends = () => { if (press) press.sent = true; };

/** The live region. Its words are put in by hand, so nothing that is drawn anew takes them away. */
export function Aloud() {
  useEffect(() => {
    document.addEventListener("click", heard, true);
    document.addEventListener("submit", sends, true);
    return () => { document.removeEventListener("click", heard, true); document.removeEventListener("submit", sends, true); };
  }, []);
  return <div id={REGION} role="status" className="sr-only" />;
}

function speak(text: string): void {
  // Behind an open dialog nothing is read out, so it gets a region of its own.
  const over = document.querySelector("dialog:modal"), own = () => { const d = document.createElement("div"); d.className = "sr-only"; d.role = "status"; d.dataset.aloud = ""; return over!.appendChild(d); };
  const region = over ? over.querySelector<HTMLElement>("[data-aloud]") ?? own() : document.getElementById(REGION);
  if (!region || !text) return;
  clearTimeout(words);
  told = Date.now();
  takes = Math.max(LET_SPEAK_MS, text.length * A_SIGN_MS);
  // Emptied first: the same words twice are two pieces of news.
  region.textContent = "";
  words = setTimeout(() => {
    region.textContent = text;
    words = setTimeout(() => { region.textContent = ""; }, KEEP_MS);
  }, 80);
}

const seen = (el: Element | null | undefined): el is HTMLElement => Boolean(el?.isConnected && el.getClientRects().length);
const inside = (el: Element) => (el.matches(CAN) || el.matches(HEADING) ? el : [...el.querySelectorAll(`${HEADING},${CAN}`)].find(seen));
/** The button itself, or what is there now in its place. */
function instead(p: Press | null): HTMLElement | null {
  if (!p) return null;
  if (seen(p.el) && !(p.el as HTMLButtonElement).disabled) return p.el;
  const at = p.up.findIndex((u) => seen(u.el) && u.el !== p.el);
  if (at < 0) return document.getElementById("main");
  const near = p.up[at - 1].near, home = p.up[at].el;
  return (seen(near) && inside(near) || inside(home) || home) as HTMLElement;
}

function focus(el: HTMLElement, from: Press | null, box: HTMLElement | null, sent: boolean): void {
  if (!el.matches(CAN)) el.tabIndex = -1;
  const pointer = from && !from.keys;
  // A ring around a heading is for somebody who moves by keys.
  if (pointer) { el.style.outline = "none"; el.addEventListener("blur", () => { el.style.outline = ""; }, { once: true }); }
  el.focus({ preventScroll: true });
  const style = getComputedStyle(document.documentElement), top = parseFloat(style.scrollPaddingTop) || 0, low = innerHeight - (parseFloat(style.scrollPaddingBottom) || 0);
  const r = (box ?? el).getBoundingClientRect(), at = el.getBoundingClientRect().top, block = r.height > low - top ? "start" : "nearest";
  if (box && sent) { if (r.top < top || r.bottom > low) box.scrollIntoView({ block: "start" }); }
  else if (!pointer || box && (at < top || at > low - 24)) el.scrollIntoView({ block });
}

/** Until the page has settled: wherever somebody goes by themselves in the meantime, they stay. */
function place(id: string | undefined, sent = false): void {
  const from = press && Date.now() - press.at < OURS_MS ? press : null;
  if (watch && watch.of === from && watch.id && !id) return;
  watch?.end();
  let last: Element | null = null, sure = false, timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    const now = document.activeElement, lost = !now || now === document.body || now.id === "main" && now !== last;
    if (now === last && now && sure || !lost && now !== last && !(id && from && (now === from.el || from.el.closest("form")?.contains(now)))) return;
    const box = id ? document.getElementById(id) : null, to = seen(box) ? (inside(box)?.matches(HEADING) ? inside(box) : box) as HTMLElement : lost ? instead(from) : null;
    if (!to || to === now) return;
    sure = seen(box);
    last = to;
    focus(to, from, sure ? box : null, sent);
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(look, 30); };
  const seeing = new MutationObserver(soon), end = () => { seeing.disconnect(); clearTimeout(timer); clearTimeout(over); document.removeEventListener("keydown", end, true); document.removeEventListener("pointerdown", end, true); if (watch === mine) watch = null; };
  const over = setTimeout(end, WATCH_MS), mine = (watch = { of: from, id, end });
  seeing.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("keydown", end, true);
  document.addEventListener("pointerdown", end, true);
  soon();
}

export function aloud(text: string, at?: string): void {
  speak(text);
  place(at);
}

/** `first`: before the other news of the same moment. `said`: called once it is being said, which never happens when somebody goes to another page before. */
export function aloudNews(text: string, first?: boolean, said?: () => void): void {
  if (!text) return;
  waiting = first ? [{ text, said }, ...waiting] : [...waiting, { text, said }];
  const say = () => {
    clearTimeout(turn);
    const left = Math.max(told + takes, opened + OPENS_MS) - Date.now();
    turn = setTimeout(() => {
      // Somebody pressed something in the meantime: its answer comes first.
      if (Date.now() < told + takes) return say();
      const all = waiting;
      waiting = [];
      aloud(all.map((w) => w.text).join(" "));
      for (const w of all) w.said?.();
    }, Math.max(left, 50));
  };
  say();
}

/** useActionState, and the answer is heard. */
export function useAloud<S extends Answer, P>(action: (prev: Awaited<S>, sent: P) => S | Promise<S>, initial: Awaited<S>) {
  const said = async (prev: Awaited<S>, sent: P): Promise<S> => {
    try {
      const got = await action(prev, sent);
      aloud(got.said ?? got.message ?? "", got.at);
      return got;
    } catch (e) {
      // On its way to another page, which says the rest (SayAloud).
      place(undefined);
      throw e;
    }
  };
  // The server draws the form with the action itself: that is how it works without a script.
  return useActionState(typeof window === "undefined" ? action : said, initial);
}

/** How the page stands, in one sentence. `at`: the id of what to go on from, once a form has led here. */
export function SayAloud({ text, at }: { text: string; at?: string }) {
  const was = useRef<string | null>(null);
  useEffect(() => {
    const first = was.current === null, same = was.current === text;
    was.current = text;
    if (same) return;
    const ours = press && Date.now() - press.at < OURS_MS ? press : null, sent = Boolean(ours?.sent);
    if (first && !sent) return;
    speak(text);
    if (!ours) return;
    place(sent ? at : undefined, sent);
    ours.sent = false;
  }, [text, at]);
  return null;
}
