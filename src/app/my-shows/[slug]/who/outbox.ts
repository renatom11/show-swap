"use client";
// What a vendor said at the table ("they are on their way", "somebody asked for this") is kept on this phone until the server has it.
import { ourAnswer } from "@/components/answer";
import { useSyncExternalStore } from "react";

export type Said =
  | { op: "sent"; key: string; card: number; q: string }
  | { op: "unsent"; key: string }
  | { op: "asked" | "unasked"; q: string };
export interface Told { ok?: true; /** op "asked": it counts. False: the vendor owns one, or it was no question. */ counted?: boolean; error?: string }
type Queued = Said & { clock: number };
export interface SaidState { queue: Queued[]; /** Questions the server has counted, as they were typed. */ counted: ReadonlySet<string>; /** Why the last one was refused. */ trouble: string; offline: boolean }

const EMPTY: SaidState = { queue: [], counted: new Set(), trouble: "", offline: false };
const TIMEOUT_MS = 10_000;
const TOO_OLD_MS = 12 * 3600_000;
const FIRST_WAIT = 2000;

export class Outbox {
  private state: SaidState;
  private listeners = new Set<() => void>();
  private busy = false;
  private wait = FIRST_WAIT;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private key: string, private url: string) {
    let queue: Queued[] = [];
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? "[]") as Queued[];
      if (Array.isArray(v)) queue = v.filter((t) => t && typeof t.op === "string" && Date.now() - t.clock < TOO_OLD_MS);
    } catch {}
    this.state = { ...EMPTY, queue };
  }
  private set(patch: Partial<SaidState>) {
    this.state = { ...this.state, ...patch };
    if (patch.queue) {
      try {
        if (patch.queue.length) localStorage.setItem(this.key, JSON.stringify(patch.queue));
        else localStorage.removeItem(this.key);
      } catch {
        // No storage: it still goes out, it just would not survive a reload.
      }
    }
    for (const l of this.listeners) l();
  }
  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) window.addEventListener("online", this.now);
    void this.send();
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) window.removeEventListener("online", this.now);
    };
  };
  private now = () => { this.wait = FIRST_WAIT; void this.send(); };
  say = (what: Said) => {
    this.set({ queue: [...this.state.queue, { ...what, clock: Date.now() }], trouble: "" });
    this.now();
  };

  private async send(): Promise<void> {
    const [first] = this.state.queue;
    if (this.busy || !first) return;
    this.busy = true;
    clearTimeout(this.timer);
    const { clock, ...what } = first;
    let status = 0;
    let told: Told = {};
    try {
      const res = await fetch(this.url, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...what, ageMs: Math.max(0, Date.now() - clock) }),
        signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true,
      });
      const ours = await ourAnswer<Told>(res, "ok");
      if (ours) { status = res.status; told = ours; }
    } catch {}
    this.busy = false;
    // Signed out: it waits until somebody signs in again and opens the case.
    if (status === 401) return this.set({ trouble: "You are signed out. Sign in again and it is sent." });
    if (status && status < 500) {
      const counted = new Set(this.state.counted);
      if (what.op === "asked" && told.counted) counted.add(what.q);
      if (what.op === "unasked") counted.delete(what.q);
      this.wait = FIRST_WAIT;
      this.set({ queue: this.state.queue.filter((t) => t !== first), counted, offline: false, trouble: told.error ? told.error.replace(/([^.?!])$/, "$1.") : "" });
      return this.send();
    }
    this.set({ offline: true });
    this.timer = setTimeout(() => void this.send(), this.wait);
    this.wait = Math.min(this.wait * 2, 30_000);
  }
}

// One per case for as long as the tab lives.
const boxes = new Map<number, Outbox>();
const none = () => () => {};
export function useOutbox(showVendorId: number, slug: string) {
  let box = boxes.get(showVendorId);
  if (!box && typeof window !== "undefined") boxes.set(showVendorId, (box = new Outbox(`showswap:who:${showVendorId}`, `/my-shows/${slug}/who`)));
  return { state: useSyncExternalStore(box?.subscribe ?? none, box?.get ?? (() => EMPTY), () => EMPTY), say: box?.say };
}
