"use client";
// "Lay out my case", on the phone. The proposal is there when the page opens. Tap two cards to swap them, or one to take it out; then the
// list to lay it with, then the photo. Nothing is saved before the vendor has touched something, and every tap works without signal.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWhere } from "@/app/my-shows/[slug]/boxes/useWhere";
import type { BoxDeskData } from "@/app/my-shows/[slug]/boxes/desk";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { Button, Input, Notice } from "@/components/ui";
import { normalizeText } from "@/lib/db/text";
import { addCase, addRow, again, changes, comesOut, firstPlan, goOn, gone, pin, put, setRow, swap, takeOut } from "@/lib/glass/edit";
import { MAX_CASES, MAX_IN_ROW, MAX_ROWS, nextFor, placeWords, reasons, rowTheme, rowWords, size, spots, type GlassCard, type GlassPlan } from "@/lib/glass/plan";
import { unpackRows, type PackedRows } from "@/lib/rows";
import { GlassCase } from "./GlassCase";
import { forgetGlass, putGlass, useGlass } from "./taps";

export interface GlassDeskProps { who: number; showId: number; slug: string; cards: PackedRows<GlassCard>; plan: GlassPlan | null; /** Which state of the plan that is. */ v: string; rows: number[][] | null; /** Photos of the case there are. */ photos: number; boxes: BoxDeskData | null }
const SAVE_MS = 1500, FIRST = 6;
const LINK = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";
const sub = (c: GlassCard) => [cardGradeLine({ ...c, condition: "" }), cardSetLine(c)].filter(Boolean).join(" · ");
const why: Partial<Record<GlassCard["can"], string>> = { sold: "sold", held: "on hold", home: "not at the show", missing: "reported missing" };
const and = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function GlassDesk({ who, showId, slug, cards: packed, plan: sent, v, rows, photos, boxes }: GlassDeskProps) {
  const [cards] = useState<readonly GlassCard[]>(() => unpackRows(packed)), by = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const base = `/shows/${slug}`, { unsent, trouble, lost } = useGlass(who, showId);
  /** What the server needs to know of the page a plan was made on. */
  const [after] = useState(v), on = useCallback((p: GlassPlan) => ({ after, of: p.at.map((id) => by.get(id)?.card_id ?? 0) }), [after, by]);
  const [plan, setPlan] = useState<GlassPlan>(() => {
    // Changed here without signal, and the server does not know yet.
    const last = unsent.at(-1), laid = unsent.find((u) => u.laid)?.plan.at ?? sent?.laid ?? null;
    const known = last ? { ...last.plan, laid } : sent;
    return known ? goOn(cards, known) : firstPlan(cards, rows);
  });
  const [past, setPast] = useState<{ plan: GlassPlan; text: string }[]>([]), [touched, setTouched] = useState(sent !== null || unsent.length > 0);
  const [picked, setPicked] = useState<number | null>(null), [picking, setPicking] = useState(false), [shaping, setShaping] = useState(false), [view, setView] = useState<"case" | "list">("case"), [said, setSaid] = useState("");
  const panel = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), wait = useRef<{ plan: GlassPlan; timer: ReturnType<typeof setTimeout> } | null>(null);

  const flush = useCallback(() => {
    const w = wait.current;
    if (!w) return;
    clearTimeout(w.timer);
    wait.current = null;
    putGlass(who, base, showId, w.plan, false, on(w.plan));
  }, [who, base, showId, on]);
  const save = (next: GlassPlan) => { clearTimeout(wait.current?.timer); wait.current = { plan: next, timer: setTimeout(flush, SAVE_MS) }; };
  useEffect(() => { window.addEventListener("pagehide", flush); return () => { window.removeEventListener("pagehide", flush); flush(); }; }, [flush]);
  useEffect(() => { if (picked !== null) panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [picked, picking]);

  const change = (next: GlassPlan, text: string) => {
    if (next === plan) return;
    setPast((all) => [...all.slice(-30), { plan, text }]);
    setPlan(next);
    setTouched(true);
    setSaid(text);
    setPicked(null);
    setPicking(false);
    save(next);
  };
  const undo = () => { const last = past.at(-1); if (!last) return; setPast(past.slice(0, -1)); setPlan(last.plan); setSaid(`Undone: ${last.text}`); setPicked(null); save(last.plan); };
  const name = (i: number) => by.get(plan.at[i])?.name ?? "the empty place";
  const pick = (i: number) => {
    if (picked === i) { setPicked(null); setPicking(false); }
    else if (picked !== null && !picking) change(swap(plan, picked, i), `${name(picked)} and ${name(i)} changed places.`);
    else { setPicked(i); setPicking(!plan.at[i]); setSaid(""); }
  };
  const shape = (next: GlassPlan) => change(touched ? next : again(cards, { ...next, at: next.at }), `Laid for ${shapeWords(next.cases)}.`);

  const all = spots(plan.cases), diff = changes(plan), everLaid = plan.laid !== null, left = gone(cards, plan), fresh = new Set(everLaid ? diff.map((d) => d.i) : []);
  const full = plan.at.filter(Boolean).length, card = picked === null ? undefined : by.get(plan.at[picked]);
  const go = (to: "case" | "list") => { flush(); if (to === "list" && !touched) { putGlass(who, base, showId, plan, false, on(plan)); setTouched(true); } setPicked(null); setPicking(false); setSaid(""); setView(to); top.current?.scrollIntoView({ block: "start" }); };
  const lay = () => { clearTimeout(wait.current?.timer); wait.current = null; putGlass(who, base, showId, plan, true, on(plan)); setPlan({ ...plan, laid: [...plan.at] }); setPast([]); setView("case"); setSaid("Your list says so too now."); top.current?.scrollIntoView({ block: "start" }); };

  if (!full) return <p className="mt-3 max-w-xl text-lg leading-snug">There is no card in your case that could go under the glass. Cards that are at home, on hold or in a lot stay out of it.</p>;
  return (
    <div ref={top} className="mt-2 scroll-mt-24">
      {trouble && <Notice tone="error" className="mb-3"><p>{trouble}</p><button type="button" className={LINK} onClick={() => { forgetGlass(`${showId}:laid`); forgetGlass(`${showId}:plan`); location.reload(); }}>Load it again</button></Notice>}
      {view === "list" ? (
        <LayList key={showId} {...{ cards, by, plan, showId, slug, boxes }} only={everLaid ? new Set(diff.map((d) => d.i)) : null} onBack={() => go("case")} onLaid={lay} />
      ) : (
        <>
          <p className="mb-3 max-w-2xl text-lg leading-snug" data-lead>
            {everLaid && !diff.length ? <><b>Your glass is laid.</b> Take the photo now, and every card in it is marked at once.</>
              : left.n > 0 ? <><b>{plural(left.n, "card")} left your glass{left.cards.length > 0 && left.cards.length === left.n && <>: {and(left.cards.slice(0, 5).map((c) => `${c.name} (${why[c.can] ?? "gone"})`))}{left.n > 5 && ` and ${left.n - 5} more`}</>}.</b> The next best {fresh.size === 1 ? "one is" : "ones are"} outlined in yellow. Everything else stays where it is.</>
                : everLaid ? <><b>{plural(diff.length, "place")} changed</b> since you laid it, outlined in yellow.</>
                  : <>{plural(full, "card")} of yours for this glass: what people here look for in the middle, and what belongs together side by side. <b>Tap two cards to swap them.</b></>}
          </p>
          <GlassCase cards={cards} by={by} plan={plan} picked={picked} fresh={fresh} onPick={pick} />
          <div ref={panel} className="scroll-mt-20 scroll-mb-28">
            <p role="status" className={cx("mt-2 flex flex-wrap items-center gap-x-4 leading-snug", (picked !== null || said || past.length > 0) && "min-h-11")}>
              {picked !== null && !picking ? <span><b>Tap another card</b> to swap the two.</span> : said && <span className="wrap-anywhere">{said}</span>}
              {past.length > 0 && picked === null && <button type="button" className={LINK} onClick={undo}>Undo</button>}
            </p>
            {picked !== null && card && !picking && (
              <div className="rounded-xl border-2 border-line-strong bg-surface p-3" data-panel>
                <div className="flex flex-wrap gap-3">
                  <CardFace card={card} className="w-20! shrink-0 self-start sm:w-28!" />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="type-title text-lg wrap-anywhere">{card.name}</p>
                    <p className="text-sm text-muted wrap-anywhere">{sub(card)}</p>
                    <ul className="mt-1 leading-snug">{reasons(cards, plan.cases, plan.at, picked).map((r) => <li key={r}>{r}</li>)}</ul>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => { const next = takeOut(cards, plan, picked), now = by.get(next.at[picked]); change(next, now ? `${card.name} is out, ${now.name} is in.` : `${card.name} is out.`); }}>Take it out</Button>
                  <Button variant="secondary" onClick={() => setPicking(true)}>Another card here</Button>
                  <Button variant="ghost" aria-pressed={plan.pins.includes(card.id)} onClick={() => change(pin(plan, card.id), plan.pins.includes(card.id) ? `${card.name} can move again.` : `${card.name} stays in the glass, whatever else changes.`)}>{plan.pins.includes(card.id) ? "Pinned. Let it go" : "Pin it"}</Button>
                </div>
              </div>
            )}
            {picked !== null && picking && <Picker key={picked} {...{ cards, plan }} i={picked} where={placeWords(all[picked], plan.cases.length)} onCancel={() => { setPicking(false); setPicked(null); }} onPick={(c) => change(put(plan, picked, c.id), `${c.name} is in.`)} />}
          </div>
          {picked === null && (
            <div className="mt-3 space-y-3">
              {everLaid && !diff.length
                ? <Button size="lg" href={`/my-shows/${slug}/photo`}>{photos ? "To the photo" : "Take the photo"}</Button>
                : <Button size="lg" onClick={() => go("list")}>{everLaid ? "See what goes in" : "Lay it out, row by row"}</Button>}
              {lost && unsent.length > 0 && <p role="status" className="font-bold">No signal. This plan is on this phone, and is sent by itself later.</p>}
              {shaping
                ? <Shape plan={plan} onDone={() => setShaping(false)} onRow={(b, r, n) => shape(setRow(cards, plan, b, r, n))} onAddRow={(b) => shape(addRow(cards, plan, b))} onAddCase={() => shape(addCase(cards, plan))} onAgain={() => change(again(cards, plan), "Chosen again. Pinned cards stayed.")} />
                : <p className="leading-snug">Laid for {shapeWords(plan.cases)}. <button type="button" className={LINK} onClick={() => setShaping(true)}>My glass is different</button></p>}
              <p className="max-w-2xl text-sm text-muted">Only you see this. Cards on hold, in a lot or at home are left out, and so are those behind the case and in your personal collection, unless you put them in.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
const rowsWords = (rows: readonly number[]) => (rows.every((n) => n === rows[0]) ? `${plural(rows.length, "row")} of ${rows[0]}` : `${plural(rows.length, "row")}: ${and(rows.map(String))}`);
const shapeWords = (cases: readonly (readonly number[])[]) => (cases.length === 1 ? rowsWords(cases[0]) : `${cases.length} cases, ${size(cases)} cards`);

function Shape({ plan, onRow, onAddRow, onAddCase, onAgain, onDone }: { plan: GlassPlan; onRow: (box: number, row: number, n: number) => void; onAddRow: (box: number) => void; onAddCase: () => void; onAgain: () => void; onDone: () => void }) {
  const step = "grid size-11 shrink-0 place-items-center rounded-lg border-2 border-line-strong bg-surface text-2xl leading-none font-bold hover:border-ink disabled:opacity-45";
  return (
    <section aria-label="How your glass is laid" className="max-w-xl rounded-xl border-2 border-line-strong bg-surface p-3" data-shape>
      <h2 className="type-title text-lg">How many cards in each row?</h2>
      <p className="text-sm text-muted">Slabs take more room than raw cards, so they go in the shorter rows.</p>
      {plan.cases.map((rows, b) => (
        <div key={b} className="mt-2">
          {plan.cases.length > 1 && <h3 className="font-bold">Case {b + 1}</h3>}
          <ul>
            {rows.map((n, r) => {
              const what = `${plan.cases.length > 1 ? `Case ${b + 1}, ` : ""}${rowWords(r, rows.length)}`, last = size(plan.cases) === n;
              return (
                <li key={r} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
                  <span className="min-w-0 flex-1 basis-32">{rowWords(r, rows.length)}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <button type="button" className={step} disabled={n <= 1 && last} aria-label={n <= 1 ? `${what}: take the row away` : `${what}: one less`} onClick={() => onRow(b, r, n - 1)}>−</button>
                    <b className="type-number w-9 text-center text-xl" aria-live="polite">{n}</b>
                    <button type="button" className={step} disabled={n >= MAX_IN_ROW} aria-label={`${what}: one more`} onClick={() => onRow(b, r, n + 1)}>+</button>
                    <button type="button" className="min-h-11 px-1 text-sm underline underline-offset-4 disabled:opacity-45" disabled={last} aria-label={`${what}: take the row away`} onClick={() => onRow(b, r, 0)}>Remove</button>
                  </span>
                </li>
              );
            })}
          </ul>
          {rows.length < MAX_ROWS && <button type="button" className={LINK} onClick={() => onAddRow(b)}>Add a row</button>}
        </div>
      ))}
      <div className="mt-2 flex flex-wrap items-center gap-x-5 border-t border-line pt-2">
        <Button size="sm" className="min-h-11" onClick={onDone}>Done</Button>
        {plan.cases.length < MAX_CASES && <button type="button" className={LINK} onClick={onAddCase}>Another case</button>}
        <button type="button" className={LINK} onClick={onAgain}>Choose the cards again</button>
      </div>
    </section>
  );
}

const TAG: Partial<Record<GlassCard["can"], string>> = { behind: "Behind the case", see: "Personal collection", asked: "Somebody asked for it" };
function Picker({ cards, plan, i, where, onPick, onCancel }: { cards: readonly GlassCard[]; plan: GlassPlan; i: number; where: string; onPick: (c: GlassCard) => void; onCancel: () => void }) {
  const [typed, setTyped] = useState(""), words = normalizeText(typed).split(" ").filter(Boolean);
  const next = useMemo(() => nextFor(cards, plan.cases, plan.at, i, plan.not, true).map((c) => ({ c, text: ` ${normalizeText(`${c.name} ${sub(c)}`)}` })), [cards, plan, i]);
  const found = next.filter(({ text }) => words.every((w) => text.includes(` ${w}`)));
  return (
    <div className="rounded-xl border-2 border-line-strong bg-surface p-3" data-picker>
      <h2 className="font-bold">Which card goes here?</h2>
      <p className="mb-2 text-sm text-muted">{where}</p>
      <div className="flex items-end gap-2">
        <Input aria-label="Find a card by its name" placeholder="Name, set or grade" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" enterKeyHint="search" className="flex-1" />
        <Button variant="ghost" className="px-3!" onClick={onCancel}>Cancel</Button>
      </div>
      <ul className="mt-1 divide-y divide-line">
        {found.slice(0, words.length ? 30 : FIRST).map(({ c }) => (
          <li key={c.id}>
            <button type="button" onClick={() => onPick(c)} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left leading-tight hover:bg-sunken">
              <CardFace card={c} compact className="w-9! shrink-0" />
              <span className="min-w-0 flex-1"><b className="block wrap-anywhere">{c.name}</b><span className="block text-sm text-muted wrap-anywhere">{sub(c)}</span>{(TAG[c.can] || c.wanted > 0) && <span className="block text-sm font-semibold">{TAG[c.can] ?? `${c.wanted} people look for it at this show`}</span>}</span>
            </button>
          </li>
        ))}
      </ul>
      {!found.length && <p className="mt-2">{words.length ? "No other card of yours that could go in is called that." : "There is no other card that could go in."}</p>}
    </div>
  );
}

/** Row by row, with where each card is now. The ticks are only for the hand that lays them out, so they stay on this phone. */
function LayList({ cards, by, plan, only, showId, slug, boxes, onBack, onLaid }: { cards: readonly GlassCard[]; by: ReadonlyMap<number, GlassCard>; plan: GlassPlan; only: ReadonlySet<number> | null; showId: number; slug: string; boxes: BoxDeskData | null; onBack: () => void; onLaid: () => void }) {
  const now = useMemo(() => cards.map((c) => ({ card_id: c.card_id, location: c.can === "behind" ? "behind_case" as const : "on_floor" as const, status: "available" as const })), [cards]), where = useWhere(boxes, slug, now);
  const key = `showswap:glass-ticks:${showId}`, [everything, setEverything] = useState(only === null);
  const [ticks, setTicks] = useState<number[]>(() => { try { const k: unknown = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(k) ? k.filter((x) => typeof x === "number") : []; } catch { return []; } });
  const tick = (id: number) => { const next = ticks.includes(id) ? ticks.filter((x) => x !== id) : [...ticks, id]; setTicks(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch {} };
  const done = () => { try { localStorage.removeItem(key); } catch {} onLaid(); };
  const shown = spots(plan.cases).filter((s) => plan.at[s.i] && (everything || only?.has(s.i))), out = only ? comesOut(cards, plan) : [], groups = [...Map.groupBy(shown, (s) => `${s.box}:${s.row}`).values()];
  const line = (c: GlassCard, at: string) => (
    <li key={c.id}>
      <label className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-1 py-1.5 leading-tight hover:bg-sunken">
        <input type="checkbox" checked={ticks.includes(c.id)} onChange={() => tick(c.id)} className="size-6 shrink-0 accent-primary" />
        {at && <b className="type-number w-6 shrink-0 text-center text-lg">{at}</b>}
        <CardFace card={c} compact className="w-9! shrink-0" />
        <span className={cx("min-w-0 flex-1 basis-44", ticks.includes(c.id) && "opacity-60")}>
          <b className="block wrap-anywhere">{c.name}</b><span className="block text-sm text-muted wrap-anywhere">{sub(c)}</span>
          {(c.can === "behind" || where(c.card_id)) && <span className="block text-sm font-semibold wrap-anywhere">{c.can === "behind" ? "Behind the case now" : where(c.card_id)}</span>}
        </span>
      </label>
    </li>
  );
  return (
    <div data-list>
      <button type="button" className={LINK} onClick={onBack}>Back to the picture</button>
      {out.length > 0 && <section className="mt-2"><h2 className="type-title text-lg">Comes out</h2><ul className="divide-y divide-line">{out.map((c) => line(c, ""))}</ul></section>}
      {groups.map((row) => {
        const [s] = row, theme = rowTheme(cards, plan.at.slice(s.i - s.n, s.i - s.n + s.of));
        return (
          <section key={`${s.box}:${s.row}`} className="mt-4">
            <h2 className="type-title text-lg">{plan.cases.length > 1 && `Case ${s.box + 1}, `}{plan.cases.length > 1 ? rowWords(s.row, s.rows).toLowerCase() : rowWords(s.row, s.rows)}{theme && everything && <span className="font-normal text-muted"> · {theme}</span>}</h2>
            <p className="text-sm text-muted">{everything ? "From left to right" : "Counted from the left"}</p>
            <ol className="divide-y divide-line">{row.map((x) => line(by.get(plan.at[x.i])!, String(x.n + 1)))}</ol>
          </section>
        );
      })}
      {!everything && <button type="button" className={cx(LINK, "mt-2 block")} onClick={() => setEverything(true)}>Show the whole glass</button>}
      <div className="mt-5 border-t border-line pt-4">
        <Button size="lg" onClick={done}>They are in the glass now</Button>
        <p className="mt-2 max-w-xl text-sm text-muted">{cards.some((c) => c.can === "behind" && plan.at.includes(c.id)) ? "Cards that were behind the case are moved to the floor in your list." : "When some of them have sold, this page says what goes in their place."}</p>
      </div>
    </div>
  );
}
