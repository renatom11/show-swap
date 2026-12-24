"use client";
// Remarks are kept on the phone first and sent when there is signal, so a tap counts at once in a hall without any.
import { ourAnswer } from "@/components/answer";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { MAX_SEND, mergeLooks, type Look, type Looks } from "@/lib/best/look";
import { moved, readKept, writeKept } from "./kept";

interface State { looks: Looks; unsent: number[]; /** This phone keeps nothing, and why it matters. */ unsafe: boolean; trouble: string }
const NONE: State = { looks: {}, unsent: [], unsafe: false, trouble: "" };
const TIMEOUT_MS = 10_000, FIRST_WAIT = 2000;
/** A side that is done waits this long for the other one: both go in one go. */
const HALF_MS = 25_000;

/** Everything in a remark but when and where. */
const said = (l: Look | undefined) => l && JSON.stringify([l.front, l.back, l.eye, l.note.trim(), l.none ?? 0, l.off ?? 0]);

export class Keeper {
  private state: State;
  private listeners = new Set<() => void>();
  private busy = false;
  private wait = FIRST_WAIT;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private who: number, private slug: string) {
    this.state = { ...NONE, ...this.read() };
  }
  private read() { const { looks, unsent } = readKept(this.who, this.slug); return { looks, unsent }; }
  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }
  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) {
      window.addEventListener("online", this.now);
      window.addEventListener("pagehide", this.now);
      window.addEventListener("storage", this.again);
      moved.addEventListener("moved", this.again);
    }
    void this.send();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size) return;
      window.removeEventListener("online", this.now);
      window.removeEventListener("pagehide", this.now);
      window.removeEventListener("storage", this.again);
      moved.removeEventListener("moved", this.again);
    };
  };
  /** Another tab, or signing in, changed what is kept. */
  private again = () => { this.set(this.read()); void this.send(); };
  private now = () => { this.wait = FIRST_WAIT; void this.send(); };
  /** `half`: there is more to come. */
  put = (id: number, look: Look, half = false) => {
    // A double tap, or nothing changed: nothing to write, but the other half may have been waited for.
    if (said(this.state.looks[id]) === said(look)) { if (!half) this.now(); return; }
    // Another tab may have written since.
    const have = this.read(), looks = mergeLooks(mergeLooks(have.looks, this.state.looks), { [id]: look });
    const unsent = this.who ? [...new Set([...have.unsent, ...this.state.unsent, id])] : [];
    this.set({ looks, unsent, unsafe: !writeKept(this.who, this.slug, { looks, unsent }), trouble: "" });
    clearTimeout(this.timer);
    if (half) this.timer = setTimeout(this.now, HALF_MS);
    else this.now();
  };
  /** What was noted on another phone, for when this one has no signal. */
  learn = (server: Looks) => {
    const have = this.read(), looks = mergeLooks(server, have.looks);
    if (!Object.keys(server).some((id) => server[Number(id)].at > (have.looks[Number(id)]?.at ?? 0))) return;
    writeKept(this.who, this.slug, { looks, unsent: have.unsent });
    this.set({ looks: mergeLooks(looks, this.state.looks) });
  };
  private async send(): Promise<void> {
    const ids = this.state.unsent.slice(0, MAX_SEND);
    if (!this.who || this.busy || !ids.length) return;
    this.busy = true;
    clearTimeout(this.timer);
    const sent = Object.fromEntries(ids.map((id) => [id, this.state.looks[id]]));
    let status = 0, error = "";
    try {
      const res = await fetch(`/api/copies/${this.slug}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who: this.who, looks: sent }), signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true });
      const told = await ourAnswer<{ ok?: true; error?: string }>(res, "ok");
      if (told) { status = res.status; error = told.error ?? ""; }
    } catch {}
    this.busy = false;
    if (status === 401 || status === 409) return this.set({ trouble: "You are signed out, so your last remarks were not saved to your account." });
    if (status && status < 500) {
      this.wait = FIRST_WAIT;
      const unsent = this.state.unsent.filter((id) => !(id in sent) || this.state.looks[id] !== sent[id]);
      writeKept(this.who, this.slug, { looks: this.state.looks, unsent });
      this.set({ unsent, trouble: error });
      return this.send();
    }
    this.timer = setTimeout(() => void this.send(), this.wait);
    this.wait = Math.min(this.wait * 2, 60_000);
  }
}

const keepers = new Map<string, Keeper>();
const nothing = () => () => {};
/** `server`: what the server had when it made the page. */
export function useLooks(who: number, slug: string, server: Looks) {
  const key = `${who}:${slug}`;
  let keeper = keepers.get(key);
  if (!keeper && typeof window !== "undefined") keepers.set(key, (keeper = new Keeper(who, slug)));
  const state = useSyncExternalStore(keeper?.subscribe ?? nothing, keeper?.get ?? (() => NONE), () => NONE);
  useEffect(() => { if (who) keeper?.learn(server); }, [keeper, who, server]);
  const looks = useMemo(() => mergeLooks(server, state.looks), [server, state.looks]);
  return { looks, put: keeper?.put, unsent: state.unsent.length, unsafe: state.unsafe, trouble: state.trouble };
}
