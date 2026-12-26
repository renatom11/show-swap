"use client";
// Taps on the round count on the phone at once and are sent when there is signal. Every one can be sent twice.
import { ourAnswer } from "@/components/answer";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { MAX_OPS, addOp, applyOps, type SellOp, type SellPlan } from "@/lib/sell/plan";
import { readSell, writeSell } from "./kept";

interface State { plan: SellPlan | null; ops: SellOp[]; trouble: string; unsafe: boolean; /** Could not be sent just now. */ offline: boolean }
const NONE: State = { plan: null, ops: [], trouble: "", unsafe: false, offline: false };
const TIMEOUT_MS = 10_000, FIRST_WAIT = 2000;

export class Keeper {
  private state: State = NONE;
  private listeners = new Set<() => void>();
  private busy = false;
  private wait = FIRST_WAIT;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private who: number, private slug: string) {
    const k = readSell(who, slug);
    if (k) this.state = { ...NONE, plan: k.plan, ops: k.ops };
  }
  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    if (this.state.plan && ("plan" in patch || "ops" in patch)) this.state.unsafe = !writeSell(this.who, this.slug, this.state.plan, this.state.ops);
    for (const l of this.listeners) l();
  }
  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    window.addEventListener("online", this.now);
    void this.send();
    return () => { this.listeners.delete(listener); if (!this.listeners.size) window.removeEventListener("online", this.now); };
  };
  private now = () => { this.wait = FIRST_WAIT; void this.send(); };
  /** What the server just made. Taps it has not heard of yet still count on top of it. */
  learn = (plan: SellPlan) => { if (this.state.plan !== plan) this.set({ plan }); };
  tap = (op: SellOp) => { this.set({ ops: addOp(this.state.ops, op), trouble: "" }); this.now(); };
  calm = () => this.set({ trouble: "" });
  private async send(): Promise<void> {
    const sent = this.state.ops.slice(0, MAX_OPS);
    if (this.busy || !sent.length) return;
    this.busy = true;
    clearTimeout(this.timer);
    let status = 0, body: { plan?: SellPlan; trouble?: string; error?: string } = {};
    try {
      const res = await fetch(`/api/sell/${this.slug}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who: this.who, ops: sent }), signal: AbortSignal.timeout(TIMEOUT_MS) });
      const told = await ourAnswer<typeof body>(res, "plan");
      if (told) { status = res.status; body = told; }
    } catch {}
    this.busy = false;
    if (status === 401 || status === 409) return this.set({ trouble: "You are signed out, so what you tapped was not saved to your account. Sign in again on this phone and it is sent." });
    if (status && status < 500) {
      const ops = this.state.ops.filter((o) => !sent.includes(o));
      this.wait = FIRST_WAIT;
      this.set({ ops, plan: body.plan ?? this.state.plan, trouble: body.error ?? body.trouble ?? "", offline: false });
      if (ops.length) void this.send();
      return;
    }
    this.set({ offline: true });
    this.timer = setTimeout(() => void this.send(), this.wait);
    this.wait = Math.min(this.wait * 2, 60_000);
  }
}
const keepers = new Map<string, Keeper>();
const nothing = () => () => {};
function keeperOf(who: number, slug: string): Keeper | undefined {
  const key = `${who}:${slug}`;
  if (!keepers.has(key) && typeof window !== "undefined") keepers.set(key, new Keeper(who, slug));
  return keepers.get(key);
}
/** They cleared the money of the day (src/components/told/Notebook.tsx): its old sales and their "Undo" go with it. Only that is said, and no amount. */
export const forgetSales = (who: number, slug: string): void => { if (who) keeperOf(who, slug)?.tap({ op: "forget", at: Date.now() }); };
/** `server`: the plan this page was made with. Null: there is no signal, and the last one is used. */
export function useSell(who: number, slug: string, server: SellPlan | null) {
  const keeper = keeperOf(who, slug);
  const state = useSyncExternalStore(keeper?.subscribe ?? nothing, keeper?.get ?? (() => NONE), () => NONE);
  useEffect(() => { if (server) keeper?.learn(server); }, [keeper, server]);
  const base = state.plan ?? server;
  const plan = useMemo(() => base && applyOps(base, state.ops), [base, state.ops]);
  // An undo without signal: the cards come back when it has been sent.
  const undoing = useMemo(() => new Set(state.ops.flatMap((o) => (o.op === "undo" ? [o.at] : []))), [state.ops]);
  return { plan, undoing, tap: keeper?.tap, calm: keeper?.calm, waiting: state.ops.length, offline: state.offline, trouble: state.trouble, unsafe: state.unsafe };
}
