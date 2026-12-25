"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { notFor } from "@/lib/pricing/types";
import { Button } from "@/components/ui";
import type { DeckCard } from "@/lib/data";
import { Learner, portrait, type Answer } from "@/lib/taste";
import { finishWarmUpAction } from "./actions";

export interface WarmUpGameProps {
  showId: number;
  slug: string;
  /** Whose half-finished round this phone may pick up again. */
  who: number | null;
  deck: DeckCard[];
  least: number;
  most: number;
  /** What they said at other shows: no need to ask that again. */
  known: Answer[];
}
interface Said { id: number; liked: boolean }

/** How far to the side counts as an answer, in pixels. */
const FAR = 84;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One card at a time. Everything is worked out on the phone, so a round goes on without signal; only the end needs some. */
export function WarmUpGame({ showId, slug, who, deck, least, most, known }: WarmUpGameProps) {
  const router = useRouter();
  const key = `showswap:warm-up:${slug}:${who ?? ""}`;
  const [said, setSaid] = useState<Said[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const cards = useMemo(() => new Map(deck.map((c) => [c.id, c])), [deck]);

  // A reload, or a phone that closed the tab, does not start over.
  useEffect(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(key) ?? "[]") as Said[];
      const good = Array.isArray(kept) ? kept.filter((s) => cards.has(s?.id)).slice(0, most) : [];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the server cannot know what this tab was doing
      if (good.length) setSaid(good);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);
  const remember = useCallback((next: Said[]) => {
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch {}
  }, [key]);

  const { card, answers } = useMemo(() => {
    const learner = new Learner(deck, known);
    const answers: Answer[] = said.map((s) => ({ card: cards.get(s.id)!, liked: s.liked }));
    for (const a of answers) learner.answer(a.card, a.liked);
    return { answers, card: said.length >= most ? null : (learner.next(deck, said.length >= least) as DeckCard | null) };
  }, [deck, known, cards, said, least, most]);

  const save = useCallback(async (round: Said[]) => {
    setSaving(true);
    setFailed(null);
    try {
      const r = await finishWarmUpAction(showId, round);
      if (r.ok) {
        try { sessionStorage.removeItem(key); } catch {}
        router.replace(`/shows/${slug}/warm-up`);
        router.refresh();
        window.scrollTo(0, 0);
        return;
      }
      setFailed(r.message);
    } catch {
      setFailed("No signal right now. Your answers are safe on this device: try again when you have some, and we’ll find the booths.");
    }
    setSaving(false);
  }, [key, router, showId, slug]);

  // ---- the card under the thumb
  const front = useRef<HTMLDivElement>(null);
  const ghosts = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; dx: number } | null>(null);
  const place = (dx: number, moving: boolean) => {
    const el = front.current;
    if (!el) return;
    el.style.transition = moving ? "none" : "transform 180ms ease-out";
    el.style.transform = dx ? `translateX(${dx}px)${calm() ? "" : ` rotate(${dx / 22}deg)`}` : "";
    el.style.setProperty("--yes", String(Math.min(1, Math.max(0, dx / FAR))));
    el.style.setProperty("--no", String(Math.min(1, Math.max(0, -dx / FAR))));
  };

  const answer = useCallback((liked: boolean) => {
    if (!card || saving) return;
    // The old card flies off by itself while the next one is already there to be looked at.
    const el = front.current;
    if (el && ghosts.current && !calm()) {
      const ghost = el.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-warm-card");
      const from = el.style.transform || "translateX(0px)";
      ghost.style.setProperty(liked ? "--yes" : "--no", "1");
      ghosts.current.append(ghost);
      ghost.animate([{ transform: from, opacity: 1 }, { transform: `translateX(${liked ? 120 : -120}%) rotate(${liked ? 16 : -16}deg)`, opacity: 0 }], { duration: 300, easing: "ease-in", fill: "forwards" })
        .finished.finally(() => ghost.remove());
    }
    place(0, true);
    const next = [...said, { id: card.id, liked }];
    setSaid(next);
    remember(next);
    const learner = new Learner(deck, known);
    for (const s of next) learner.answer(cards.get(s.id)!, s.liked);
    if (next.length >= most || !learner.next(deck, next.length >= least)) void save(next);
  }, [card, cards, deck, known, least, most, remember, said, save, saving]);
  const undo = useCallback(() => {
    if (!said.length || saving) return;
    const next = said.slice(0, -1);
    setFailed(null);
    setSaid(next);
    remember(next);
  }, [remember, said, saving]);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [popover]")) return;
      const k = e.key.toLowerCase();
      if (k === "arrowright" || k === "y") answer(true);
      else if (k === "arrowleft" || k === "n") answer(false);
      else if (k === "backspace" || k === "u") undo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [answer, undo]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0 };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.dx = e.clientX - d.x;
    if (Math.abs(d.dx) > 6 && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
    place(d.dx, true);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (e.type === "pointerup" && Math.abs(d.dx) >= FAR) answer(d.dx > 0);
    else place(0, false);
  };

  if (!card) return <Finish answers={answers} failed={failed} busy={saving} retry={() => void save(said)} undo={undo} />;

  const grade = cardGradeLine(card);
  const nth = said.length + 1;
  return (
    <div className="flex flex-col items-center">
      <div className="flex w-full max-w-md items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/30" aria-hidden="true">
          <div className="h-full rounded-full bg-[#ffe23d] transition-[width] duration-200" style={{ width: `${(100 * said.length) / most}%` }} />
        </div>
        <p className="type-number text-on-felt-muted">Card {nth}<span className="sr-only"> of at most {most}</span></p>
        <button type="button" onClick={undo} className={cx("-my-2 min-h-11 px-1 font-bold underline decoration-2 underline-offset-4", !said.length && "invisible")}>Undo</button>
      </div>

      <h1 className="type-display mt-4 text-center text-2xl md:text-4xl">Would you cross the hall for this?</h1>

      <div className="relative mt-4 w-[min(17rem,72vw,calc((100dvh-30.5rem-var(--notice,0rem))*0.714))] min-w-36 md:w-[min(20rem,calc((100dvh-27rem-var(--notice,0rem))*0.714))]">
        <div
          ref={front} data-warm-card={card.id} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="relative z-10 cursor-grab touch-pan-y select-none active:cursor-grabbing"
        >
          <div key={card.id} className="warm-in"><CardFace card={card} /></div>
          <span aria-hidden="true" className="type-display absolute top-[12%] left-0 -rotate-12 rounded-lg border-4 border-[#ffe23d] bg-[#171500] px-3 py-1 text-heading text-[#ffe23d]" style={{ opacity: "var(--yes, 0)" }}>Yes</span>
          <span aria-hidden="true" className="type-display absolute top-[12%] right-0 rotate-12 rounded-lg border-4 border-white bg-[#171500] px-3 py-1 text-heading text-white" style={{ opacity: "var(--no, 0)" }}>No</span>
        </div>
        <div ref={ghosts} aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 *:absolute *:inset-0" />
      </div>

      <div aria-live="polite" className="mt-3 flex min-h-26 w-full max-w-md flex-col items-center text-center">
        <p className="type-title line-clamp-2 text-xl wrap-anywhere">{card.name}</p>
        <p className="line-clamp-2 leading-snug text-on-felt">{[grade, cardSetLine(card)].filter(Boolean).join(" · ")}</p>
        <MarketValue layout="chip" className="mt-1.5" value={card.cents !== null && card.source ? { cents: card.cents, source: card.source, not_for: notFor(card.source, card) } : null} />
      </div>

      <div className="mt-3 grid w-full max-w-md grid-cols-2 gap-3">
        <button type="button" onClick={() => answer(false)} className="min-h-16 rounded-xl border-2 border-white/70 bg-black/20 text-xl font-bold hover:bg-black/35 active:translate-y-px">No</button>
        <button type="button" onClick={() => answer(true)} className="min-h-16 rounded-xl bg-primary text-xl font-bold text-on-primary hover:bg-primary-hover active:translate-y-px">Yes</button>
      </div>
      <p className="mt-3 hidden text-sm text-on-felt md:block">Arrow keys work too: left for no, right for yes, Backspace to undo.</p>
    </div>
  );
}

/** The last card is answered. With signal this is on screen for a blink. */
function Finish({ answers, failed, busy, retry, undo }: { answers: Answer[]; failed: string | null; busy: boolean; retry: () => void; undo: () => void }) {
  const p = failed ? portrait(answers) : null;
  return (
    <div className="mx-auto max-w-xl py-10 text-center md:py-16">
      {p ? (
        <>
          <h1 className="type-display text-heading md:text-5xl">{p.title}</h1>
          <div className="mt-4 space-y-1 text-lg text-on-felt">{p.because.map((b) => <p key={b}>{b}</p>)}</div>
          <p role="alert" className="mt-6 rounded-lg bg-black/25 px-4 py-3 font-semibold">{failed}</p>
        </>
      ) : (
        <h1 className="type-display text-heading md:text-5xl" role="status">Finding your booths…</h1>
      )}
      <div className={cx("mt-6 flex flex-wrap justify-center gap-3", busy && !failed && "invisible")}>
        <Button size="lg" onClick={retry} disabled={busy}>Find my booths</Button>
        <button type="button" onClick={undo} disabled={busy} className="min-h-14 px-4 font-bold underline decoration-2 underline-offset-4">Undo the last one</button>
      </div>
    </div>
  );
}
