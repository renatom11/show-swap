"use client";
// Ticks are written to this phone first and sent when there is signal, so a tap always counts: through a dead zone, a double
// tap, or a reload. The queue lives in localStorage; the server puts ticks in order by when they were tapped.
import type { SameAnswer, SameAsk } from "@/lib/same-day";
import { ourAnswer } from "@/components/answer";
import { useSyncExternalStore } from "react";
import type { PackDo } from "@/lib/data";
import { MAX_BATCH, enqueue, family, type Held, type QueuedTick, type TicksAnswer } from "./ticks";

export type SavedTick = QueuedTick & { saved_at: string };
export interface OutboxState {
  /** Tapped, not on the server yet. */
  queue: QueuedTick[];
  /** Sent since this tab opened. Newer than a page that was read before `saved_at`. */
  saved: SavedTick[];
  trouble: "" | "offline" | "signed_out";
  /** The last tick that was refused, in words. */
  error: string;
  /** Not put in yet: they are at another show on the same day, and that is asked first. */
  asks: { tick: QueuedTick; ask: SameAsk }[];
}
const EMPTY: OutboxState = { queue: [], saved: [], trouble: "", error: "", asks: [] };
const TIMEOUT_MS = 12_000;

function deviceId(): string {
  try {
    const have = localStorage.getItem("showswap:device");
    if (have) return have;
    const made = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("showswap:device", made);
    return made;
  } catch {
    return "";
  }
}

export class Outbox {
  private state = EMPTY;
  private listeners = new Set<() => void>();
  private sending = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private wait = 1500;

  constructor(private key: string, private url: string) {
    this.state = { ...EMPTY, queue: this.stored() };
  }

  private stored(): QueuedTick[] {
    try {
      const v = JSON.parse(localStorage.getItem(this.key) ?? "[]") as QueuedTick[];
      return Array.isArray(v) ? v.filter((t) => t && typeof t.cardId === "number" && typeof t.clock === "number") : [];
    } catch {
      return [];
    }
  }
  private set(patch: Partial<OutboxState>) {
    this.state = { ...this.state, ...patch };
    if (patch.queue) {
      try {
        if (patch.queue.length) localStorage.setItem(this.key, JSON.stringify(patch.queue));
        else localStorage.removeItem(this.key);
      } catch {
        // Private mode with no storage: the ticks still go out, they just would not survive a reload.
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
    }
    void this.send();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        window.removeEventListener("online", this.now);
        document.removeEventListener("visibilitychange", this.now);
      }
    };
  };

  tick = (cardIds: readonly number[], what: PackDo | ((cardId: number) => PackDo), /** Of a row with several copies. */ copies?: { n?: number; held?: Held; took?: number }) => {
    let queue = this.state.queue;
    for (const cardId of cardIds) {
      const clock = Math.max(Date.now(), ...queue.map((t) => t.clock + 1), ...this.state.saved.map((t) => t.clock + 1));
      queue = enqueue(queue, { cardId, do: typeof what === "function" ? what(cardId) : what, clock, ...(copies?.n ? copies : copies?.held && { held: copies.held }) });
    }
    this.set({ queue, error: "" });
    void this.send();
  };
  /** One answer for all of them. "There": they stay where they are, and nothing is sent. */
  answer = (where: SameAnswer) => {
    const { asks } = this.state;
    let { queue } = this.state;
    for (const { tick } of where.do === "there" ? [] : asks) queue = enqueue(queue, { ...tick, where, clock: Math.max(Date.now(), ...queue.map((t) => t.clock + 1), tick.clock + 1) });
    this.set({ queue, asks: [] });
    void this.send();
  };
  clearError = () => this.set({ error: "" });
  now = () => {
    this.wait = 1500;
    void this.send();
  };

  private async send(): Promise<void> {
    if (this.sending || !this.state.queue.length) return;
    this.sending = true;
    clearTimeout(this.timer);
    const batch = this.state.queue.slice(0, MAX_BATCH);
    let status = 0;
    let body: TicksAnswer = {};
    try {
      const device = deviceId();
      const res = await fetch(this.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticks: batch.map((t) => ({ ...t, device, ageMs: Math.max(0, Date.now() - t.clock) })) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        keepalive: true,
      });
      const ours = await ourAnswer<TicksAnswer>(res, "results");
      if (ours) { status = res.status; body = ours; }
    } catch {
      status = 0;
    }
    this.sending = false;

    if (status === 401) return this.set({ trouble: "signed_out" });
    if (status === 200 && body.results) {
      this.wait = 1500;
      const sent = new Set(batch.map((t) => t.clock));
      const refused = body.results.filter((r) => r.outcome !== "saved");
      const asks = refused.flatMap((r) => { const t = batch.findLast((x) => x.cardId === r.cardId); return r.asks && t ? [{ tick: t, ask: r.asks }] : []; }), told = refused.filter((r) => !r.asks);
      const bad = new Set(refused.map((r) => r.cardId));
      const saved = [
        ...this.state.saved.filter((s) => s.n || !batch.some((t) => t.cardId === s.cardId && family(t.do) === family(s.do))),
        ...batch.filter((t) => !bad.has(t.cardId)).map((t) => ({ ...t, saved_at: body.saved_at ?? "" })),
      ];
      // A tick made while this was on its way has another clock, so it stays in the queue.
      this.set({ queue: this.state.queue.filter((t) => !sent.has(t.clock)), saved, trouble: "", ...(asks.length && { asks: [...this.state.asks.filter((a) => !bad.has(a.tick.cardId)), ...asks] }), ...(told.length ? { error: told[0].message } : {}) });
      return this.send();
    }
    if (status >= 400 && status < 500) {
      const sent = new Set(batch.map((t) => t.clock));
      return this.set({ queue: this.state.queue.filter((t) => !sent.has(t.clock)), trouble: "", error: body.error ?? "Those ticks were refused." });
    }
    this.set({ trouble: "offline" });
    this.timer = setTimeout(() => void this.send(), this.wait);
    this.wait = Math.min(this.wait * 2, 30_000);
  }
}

// One per case for as long as the tab lives, so leaving the page and coming back finds the same ticks.
const boxes = new Map<string, Outbox>();
export function outboxFor(showVendorId: number, slug: string): Outbox | null {
  if (typeof window === "undefined") return null;
  const key = `showswap:pack:${showVendorId}`;
  let box = boxes.get(key);
  if (!box) boxes.set(key, (box = new Outbox(key, `/my-shows/${slug}/pack/ticks`)));
  return box;
}

const none = () => () => {};
export function useOutbox(showVendorId: number, slug: string) {
  const box = outboxFor(showVendorId, slug);
  const state = useSyncExternalStore(box?.subscribe ?? none, box?.get ?? (() => EMPTY), () => EMPTY);
  return { state, tick: box?.tick, clearError: box?.clearError, answer: box?.answer, retry: box?.now };
}
