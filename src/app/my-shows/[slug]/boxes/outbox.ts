// Boxes are changed on the phone first and sent when there is signal, so the answers are right at once. The queue lives in localStorage.
import { ourAnswer } from "@/components/answer";
import { useMemo, useSyncExternalStore } from "react";
import { MAX_OPS, applyOp, type BoxOp, type OpsAnswer } from "@/lib/boxes/plan";
import type { Box } from "@/lib/boxes/types";

interface State { queue: BoxOp[]; /** Sent since this tab opened, and when the server wrote it: newer than a page from before. */ done: { op: BoxOp; at: string }[]; offline: boolean; trouble: string }
const EMPTY: State = { queue: [], done: [], offline: false, trouble: "" };
const TIMEOUT_MS = 10_000, FIRST_WAIT = 2000;

export class Outbox {
  private state: State;
  private listeners = new Set<() => void>();
  private busy = false;
  private wait = FIRST_WAIT;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private who: number, private url: string) {
    let queue: BoxOp[] = [];
    try {
      const v = JSON.parse(localStorage.getItem(this.key) ?? "[]") as BoxOp[];
      if (Array.isArray(v)) queue = v.filter((o) => o && typeof o.op === "string");
    } catch {}
    this.state = { ...EMPTY, queue };
  }
  private get key() { return `showswap:boxes:${this.who}`; }
  private set(patch: Partial<State>) {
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
  say = (op: BoxOp) => {
    // Without storage or signal for hours: the newest say the most.
    this.set({ queue: [...this.state.queue, op].slice(-200), trouble: "" });
    this.now();
  };
  private async send(): Promise<void> {
    const ops = this.state.queue.slice(0, MAX_OPS);
    if (this.busy || !ops.length) return;
    this.busy = true;
    clearTimeout(this.timer);
    let status = 0, told: OpsAnswer = {};
    try {
      const res = await fetch(this.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who: this.who, ops }), signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true });
      const ours = await ourAnswer<OpsAnswer>(res, "at");
      if (ours) { status = res.status; told = ours; }
    } catch {}
    this.busy = false;
    // Signed out, or as somebody else: it waits until they are back.
    if (status === 401 || status === 409) return this.set({ trouble: "You are signed out. Sign in again and it is saved." });
    if (status && status < 500) {
      this.wait = FIRST_WAIT;
      const at = told.at;
      this.set({ queue: this.state.queue.slice(ops.length), offline: false, done: at ? [...this.state.done, ...ops.map((op) => ({ op, at }))] : this.state.done, trouble: told.error ?? "" });
      return this.send();
    }
    this.set({ offline: true });
    this.timer = setTimeout(() => void this.send(), this.wait);
    this.wait = Math.min(this.wait * 2, 30_000);
  }
}

const boxes = new Map<number, Outbox>();
const none = () => () => {};
export interface Plan { boxes: Box[]; at: string; /** The vendor's account. */ who: number }

/** The boxes as they are after everything that was tapped here. */
export function useBoxes(plan: Plan, slug: string) {
  let box = boxes.get(plan.who);
  if (!box && typeof window !== "undefined") boxes.set(plan.who, (box = new Outbox(plan.who, `/my-shows/${slug}/boxes/ops`)));
  const state = useSyncExternalStore(box?.subscribe ?? none, box?.get ?? (() => EMPTY), () => EMPTY);
  const now = useMemo(() => [...state.done.filter((d) => d.at > plan.at).map((d) => d.op), ...state.queue].reduce(applyOp, plan.boxes), [state.done, state.queue, plan]);
  return { boxes: now, say: box?.say, waiting: state.queue.length, offline: state.offline, trouble: state.trouble };
}
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
