"use client";
// Sends what ./kept.ts has, and says how it stands. One per account and show for as long as the tab lives, so that the page can be left
// and opened again. What is sent is how a line is now, and never a step, so an answer that got lost only means sending it once more.
import { ourAnswer } from "@/components/answer";
import { useMemo, useSyncExternalStore } from "react";
import type { QuickLine, QuickResult } from "@/lib/data";
import { BOUGHT, isBought } from "@/lib/tables/line";
import { isSent, readQuick, sign, kindOf, textOf, writeQuick, type KeptLine } from "./kept";

export interface BoxState {
  lines: KeptLine[];
  shown: number; looked: number;
  /** How many more the server takes. */
  room: number;
  offline: boolean; busy: boolean;
  /** Why nothing is taken at the moment: signed out, or the case was taken down. The lines stay. */
  trouble: string;
  /** The line that was taken out last, once the server knows: the card, which stays in My cards. */
  out?: { key: string; card: number };
}
export interface Known { lines: readonly QuickLine[]; shown: number; looked: number; room: number }
const EMPTY: BoxState = { lines: [], shown: 0, looked: 0, room: Infinity, offline: false, busy: false, trouble: "" };
const TIMEOUT_MS = 12_000, FIRST_WAIT = 2000, MAX_WAIT = 30_000;
/** A grade is tapped right after the card: both go in one request. */
const SETTLE_MS = 3500;
/** Not for a card that was bought: its shape was said before. Somebody may be looking for it this minute. */
const BOUGHT_MS = 150;
/** As many as the server takes in one request. */
const MOST_LINES = 80;
/** How long a phone keeps the list of what was bought, after it has arrived. */
const BOUGHT_KEPT_MS = 12 * 3600_000;
/** When a line was made, from its key. */
export const boughtAt = (key: string) => parseInt(key.slice(BOUGHT.length), 36) || 0;

export class Box {
  private state: BoxState;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private wait = FIRST_WAIT;
  private met: Known | null = null;

  constructor(private who: number, private slug: string) {
    this.state = { ...EMPTY, lines: readQuick(who, slug).filter((l) => !isBought(l) || !isSent(l) || Date.now() - boughtAt(l.key) < BOUGHT_KEPT_MS) };
  }
  private set(patch: Partial<BoxState>) {
    this.state = { ...this.state, ...patch };
    if (patch.lines) writeQuick(this.who, this.slug, patch.lines);
    for (const l of this.listeners) l();
  }
  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) {
      window.addEventListener("online", this.now);
      document.addEventListener("visibilitychange", this.leaving);
      window.addEventListener("pagehide", this.leaving);
    }
    this.soon(0);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size) return;
      window.removeEventListener("online", this.now);
      document.removeEventListener("visibilitychange", this.leaving);
      window.removeEventListener("pagehide", this.leaving);
    };
  };
  /** What the server knew when it made the page: lines from another phone come in, and those that were taken out elsewhere go. */
  meet = (known: Known) => {
    if (this.met === known) return;
    // Back on the page: cards may have been sold on My case since.
    if (this.met) { this.state = { ...this.state, room: known.room }; this.met = known; return; }
    this.met = known;
    const theirs = new Map(known.lines.map((l) => [l.key, l])), mine = this.state.lines, had = new Set(mine.map((l) => l.key));
    this.state = {
      ...this.state, shown: known.shown, looked: known.looked, room: known.room,
      lines: [...known.lines.filter((l) => !had.has(l.key)).map((l) => ({ ...l, sent: sign(l) })), ...mine.filter((l) => theirs.has(l.key) || !isSent(l) || l.error).map((l) => (textOf(l.sent) === l.text ? { ...l, read: theirs.get(l.key)?.read ?? l.read } : l)).map((l) => (l.error && !theirs.has(l.key) ? { ...l, out: true } : l))],
    };
  };
  add = (line: Omit<QuickLine, "key">): void => {
    const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    this.set({ lines: [...this.state.lines, { ...line, key, sent: "" }] });
    this.soon();
  };
  /** "I bought it". The key, to follow it and to take it back. */
  buy = (line: Omit<QuickLine, "key">): string => {
    const key = `${BOUGHT}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    this.set({ lines: [...this.state.lines, { ...line, key, sent: "" }] });
    this.soon(BOUGHT_MS);
    return key;
  };
  change = (key: string, patch: Partial<QuickLine> & Pick<KeptLine, "who" | "kinds">): void => {
    this.set({ lines: this.state.lines.map((l) => (l.key === key ? { ...l, ...(patch.text !== undefined && { who: undefined, kinds: undefined, kind: undefined, where: undefined }), ...patch, error: undefined, asks: undefined } : l)) });
    // Somebody may be on their way for it.
    this.soon(isBought({ key }) || patch.gone ? BOUGHT_MS : SETTLE_MS);
  };
  /** "Put it back": the line that was taken out, as it was. */
  back = (line: KeptLine): void => {
    const now = { ...line, gone: undefined, back: true, error: undefined };
    this.set({ lines: this.state.lines.some((l) => l.key === line.key) ? this.state.lines.map((l) => (l.key === line.key ? now : l)) : [...this.state.lines, now] });
    this.soon(BOUGHT_MS);
  };
  private now = () => { this.wait = FIRST_WAIT; void this.send(); };
  private leaving = () => { if (document.visibilityState === "hidden") void this.send(); };
  private soon(ms = SETTLE_MS) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.send(), ms);
  }
  private async send(): Promise<void> {
    const waiting = this.state.lines.filter((l) => !isSent(l)).slice(0, MOST_LINES);
    if (this.state.busy || !waiting.length) return;
    clearTimeout(this.timer);
    this.set({ busy: true });
    let status = 0, told: Partial<QuickResult> & { error?: string } = {};
    try {
      const res = await fetch(`/my-shows/${this.slug}/quick/cards`, {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true,
        body: JSON.stringify({ who: this.who, lines: waiting.map(({ key, text, sent, grader, grade, condition, cert, gone, back, of, behind, one, kind, where }) => back && isSent({ key, text, sent, grader, grade, condition, cert, kind }) ? { key, text: "", back } : ({ key, text, back, ...(textOf(sent) === text && { same: true }), grader, grade, condition, cert, gone, of, behind, one, ...(where && { where }), ...(kind !== kindOf(sent) && { kind }) })) }),
      });
      const ours = await ourAnswer<typeof told>(res, "lines");
      if (ours) { status = res.status; told = ours; }
    } catch {}
    if (status === 200 && told.lines) {
      const was = new Map(waiting.map((l) => [l.key, sign(l)])), results = told.lines, went = waiting.findLast((l) => l.gone && results[l.key]?.card);
      this.wait = FIRST_WAIT;
      this.set({
        busy: false, offline: false, trouble: "", shown: told.shown ?? 0, looked: told.looked ?? 0, room: told.room ?? Infinity, ...(went && { out: { key: went.key, card: results[went.key].card! } }),
        lines: this.state.lines.flatMap((l) => {
          const sent = was.get(l.key), r = results[l.key];
          if (sent === undefined || !r) return [l];
          // It cannot be taken out: it stands there again, with the reason.
          if (l.gone && r.error) return [{ ...l, gone: undefined, sent: sign({ ...l, gone: undefined }), error: r.error }];
          if (l.gone && sent === sign(l)) return [];
          // Back in the case: from here on a line like any other.
          if (l.back && sent === sign(l)) { const { back: _, ...line } = l; void _; return [{ ...line, sent: sign(line), error: r.error, out: r.out, ...(r.read && { read: r.read }) }]; }
          const { who, kinds, ...line } = l, now = who?.length === 0 ? who : sent === sign(l) ? r.who : undefined, kind = kinds?.length === 0 ? kinds : sent === sign(l) ? r.kinds ?? (textOf(l.sent) === l.text && !l.kind ? kinds : undefined) : undefined;
          return [{ ...line, ...(r.read && textOf(sent) === l.text && { read: r.read }), sent, error: sent === sign(l) ? r.error : undefined, out: sent === sign(l) ? r.out : undefined, asks: sent === sign(l) ? r.asks : undefined, ...(now && { who: now }), ...(kind && { kinds: kind }), ...(r.copies !== undefined && { copies: r.copies }) }];
        }),
      });
      // Typed while that was on its way.
      const left = this.state.lines.filter((l) => !isSent(l));
      if (left.length) this.soon(left.some(isBought) ? BOUGHT_MS : SETTLE_MS);
      return;
    }
    if (status && status < 500) return this.set({ busy: false, offline: false, trouble: status === 401 ? "You are signed out. Sign in again on this phone and your cards are sent." : (told.error ?? "That could not be saved.").replace(/([^.?!])$/, "$1.") });
    this.set({ busy: false, offline: true });
    this.soon(this.wait);
    this.wait = Math.min(this.wait * 2, MAX_WAIT);
  }
}

const boxes = new Map<string, Box>();
const none = () => () => {};
export function useQuickBox(who: number, slug: string, known?: Known) {
  const id = `${who}:${slug}`;
  let box = boxes.get(id);
  if (!box && typeof window !== "undefined") boxes.set(id, (box = new Box(who, slug)));
  if (known) box?.meet(known);
  // What the server draws: the same as the phone will, but for lines that never arrived.
  const served = useMemo((): BoxState => (known ? { ...EMPTY, shown: known.shown, looked: known.looked, room: known.room, lines: known.lines.map((l) => ({ ...l, sent: sign(l) })) } : EMPTY), [known]);
  return { state: useSyncExternalStore(box?.subscribe ?? none, box?.get ?? (() => EMPTY), () => served), add: box?.add, buy: box?.buy, change: box?.change, back: box?.back };
}
