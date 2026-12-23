"use client";
// Taps on "Stepping away" are kept on this phone until the server has them, and sent one at a time in the order they were made.
import { useSyncExternalStore } from "react";
import type { AwayTap } from "@/lib/away";
import type { MyAway } from "@/lib/data";

export interface AwayAnswer { /** Server clock, to tell a newer answer from an older one. */ now: number; view: MyAway | null; note?: string; error?: string }
type Without<T> = T extends unknown ? Omit<T, "tap" | "ageMs"> : never;
export type Tapped = Without<AwayTap>;
type Queued = Tapped & { tap: string; clock: number };

export interface AwayState {
  queue: Queued[];
  /** The last thing the server said. */
  answer: AwayAnswer | null;
  trouble: "" | "offline" | "signed_out";
  /** Why the last tap was refused, or what became of it. */
  says: string;
}
const EMPTY: AwayState = { queue: [], answer: null, trouble: "", says: "" };
const TIMEOUT_MS = 10_000;
/** Then it says nothing about today any more. */
const TOO_OLD_MS = 12 * 60 * 60_000;
const POLL_MS = 45_000;

class Outbox {
  private state: AwayState;
  private listeners = new Set<() => void>();
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private poll: ReturnType<typeof setInterval> | undefined;
  private wait = 2000;

  constructor(private key: string, private url: string) {
    this.state = { ...EMPTY, queue: this.stored() };
  }
  private stored(): Queued[] {
    try {
      const v = JSON.parse(localStorage.getItem(this.key) ?? "[]") as Queued[];
      return Array.isArray(v) ? v.filter((t) => t && typeof t.op === "string" && typeof t.clock === "number" && Date.now() - t.clock < TOO_OLD_MS) : [];
    } catch {
      return [];
    }
  }
  private set(patch: Partial<AwayState>) {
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
    if (this.listeners.size === 1) {
      window.addEventListener("online", this.now);
      document.addEventListener("visibilitychange", this.now);
      this.poll = setInterval(this.look, POLL_MS);
    }
    void this.send();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size) return;
      window.removeEventListener("online", this.now);
      document.removeEventListener("visibilitychange", this.now);
      clearInterval(this.poll);
    };
  };

  tap = (what: Tapped) => {
    const clock = Date.now();
    this.set({ queue: [...this.state.queue, { ...what, clock, tap: `${clock.toString(36)}${Math.random().toString(36).slice(2, 10)}` }], says: "" });
    this.wait = 2000;
    void this.send();
  };
  now = () => {
    if (document.visibilityState !== "visible") return;
    this.wait = 2000;
    if (this.state.queue.length) void this.send();
    else void this.look();
  };
  /** Who is on the way changes by itself. */
  private look = async () => {
    if (this.busy || this.state.queue.length || document.visibilityState !== "visible") return;
    try {
      const res = await fetch(this.url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      const answer = (await res.json()) as AwayAnswer;
      if (res.ok && !this.state.queue.length) this.set({ answer });
    } catch {
      // What is on the screen is a minute older than it could be.
    }
  };

  private async send(): Promise<void> {
    const [first] = this.state.queue;
    if (this.busy || !first) return;
    this.busy = true;
    clearTimeout(this.timer);
    const { clock, ...tap } = first;
    let status = 0;
    let body: AwayAnswer = { now: 0, view: null };
    try {
      const res = await fetch(this.url, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...tap, ageMs: Math.max(0, Date.now() - clock) }),
        signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true,
      });
      status = res.status;
      body = (await res.json()) as AwayAnswer;
    } catch {
      status = 0;
    }
    this.busy = false;
    if (status === 401) return this.set({ trouble: "signed_out" });
    if (status >= 200 && status < 500 && status !== 0) {
      this.wait = 2000;
      this.set({
        queue: this.state.queue.filter((t) => t.tap !== first.tap), trouble: "",
        ...("view" in body && { answer: body }), ...((body.error || body.note) && { says: `${body.error ?? body.note}`.replace(/([^.?!])$/, "$1.") }),
      });
      return this.send();
    }
    this.set({ trouble: "offline" });
    this.timer = setTimeout(() => void this.send(), this.wait);
    this.wait = Math.min(this.wait * 2, 30_000);
  }
}

// One per case for as long as the tab lives, so leaving the page and coming back finds the same taps.
const boxes = new Map<string, Outbox>();
function outboxFor(showVendorId: number, slug: string): Outbox | null {
  if (typeof window === "undefined") return null;
  const key = `showswap:away:${showVendorId}`;
  let box = boxes.get(key);
  if (!box) boxes.set(key, (box = new Outbox(key, `/my-shows/${slug}/away`)));
  return box;
}
const none = () => () => {};
export function useAwayBox(showVendorId: number, slug: string) {
  const box = outboxFor(showVendorId, slug);
  return { state: useSyncExternalStore(box?.subscribe ?? none, box?.get ?? (() => EMPTY), () => EMPTY), tap: box?.tap };
}
