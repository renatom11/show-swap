"use client";
// Every card in the photo in one go: how many rows, a handle on each corner card, and the rest lies between them (src/lib/glass/photo.ts).
// With a plan of the case the marks have their names already. Without one the cards are named from left to right, the likeliest first.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Crop } from "@/components/casephoto/Crop";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { Button, Input } from "@/components/ui";
import { FULL, MAX_DOTS, type CasePhoto, type Spot } from "@/lib/casephoto/spot";
import { normalizeText } from "@/lib/db/text";
import { firstEnds, layMarks, likeliest, marksAt, rowsOfMarks, type Ends } from "@/lib/glass/photo";
import { MAX_IN_ROW, MAX_ROWS, rowWords } from "@/lib/glass/plan";
import type { DeskCard } from "./PhotoDesk";

export interface Marked extends Spot { card: number }
interface Props { photo: CasePhoto; cards: readonly DeskCard[]; /** Which card they planned where. */ plan: readonly (readonly number[])[] | null; onMark: (marks: Marked[]) => void; onClose: () => void }
const FIRST = 10, SAVE_MS = 4000, LINK = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";
const whole = (n: number) => Math.min(FULL, Math.max(0, Math.round(n)));
/** Never mind the rows between: only the outer two need a place of their own. */
const fit = (ends: readonly (Ends | null)[], n: number): (Ends | null)[] => (n === ends.length ? [...ends] : n === 1 ? [ends[0]] : ends.length === 1 ? firstEnds(new Array(n).fill(8)) : Array.from({ length: n }, (_, r) => (r === 0 ? ends[0] : r === n - 1 ? ends[ends.length - 1] : null)));

export function WholeCase({ photo, cards, plan, onMark, onClose }: Props) {
  const by = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const [start] = useState(() => {
    // Marked before: a new photo of the same case, or one that was half done. The handles are nearly right.
    const had = photo.dots.length >= 6 ? rowsOfMarks(photo.dots, photo) : [], ok = had.length > 0 && had.length <= MAX_ROWS && had.every((r) => r.length > 1 && r.length <= MAX_IN_ROW);
    const rows = plan ? plan.map((r) => r.length) : ok ? had.map((r) => r.length) : [8, 8, 8];
    return { rows, ends: ok && had.length === rows.length ? had.map((r): Ends => [r[0], r[r.length - 1]]) : firstEnds(rows) };
  });
  const [rows, setRows] = useState<number[]>(start.rows), [ends, setEnds] = useState<(Ends | null)[]>(start.ends), [planned, setPlanned] = useState(plan !== null), [naming, setNaming] = useState(false);
  const lines = layMarks(rows, ends), places = lines.flat();
  const row = (n: number, at: number) => { setRows((all) => all.map((x, i) => (i === at ? n : x))); };
  const count = (n: number) => { setRows((all) => Array.from({ length: n }, (_, i) => all[i] ?? all[all.length - 1])); setEnds((e) => fit(e, n)); };
  /** Marks elsewhere in the photo stay, unless their card has a new place. */
  const others = (marks: readonly Marked[]) => { const at = new Set(marksAt(places, photo.dots, photo)); return photo.dots.filter((d) => !at.has(d) && !marks.some((m) => m.card === d.show_card_id)).map((d): Marked => ({ card: d.show_card_id, x: d.x, y: d.y })); };
  const names = planned && plan ? plan.flat() : null, sure = names?.filter((id) => by.has(id)).length ?? 0;
  const all = () => { const marks = places.flatMap((p, i): Marked[] => (names && by.has(names[i]) ? [{ card: names[i], ...p }] : [])); onMark([...marks, ...others(marks)].slice(0, MAX_DOTS)); onClose(); };

  if (naming) return <Naming {...{ photo, cards, by, places, rows }} onMark={(marks) => onMark([...marks, ...others(marks)].slice(0, MAX_DOTS))} onClose={onClose} onBack={() => setNaming(false)} />;
  const step = "grid size-11 shrink-0 place-items-center rounded-lg border-2 border-line-strong bg-surface text-2xl leading-none font-bold hover:border-ink disabled:opacity-45";
  const stepper = (label: string, n: number, least: number, most: number, set: (n: number) => void) => (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" className={step} disabled={n <= least} aria-label={`${label}: one less`} onClick={() => set(n - 1)}>−</button>
      <b className="type-number w-8 text-center text-xl" aria-live="polite">{n}</b>
      <button type="button" className={step} disabled={n >= most} aria-label={`${label}: one more`} onClick={() => set(n + 1)}>+</button>
    </span>
  );
  return (
    <div className="mt-3" data-whole>
      <p className="mb-2 leading-snug"><b>Drag the white rings onto the outer cards.</b> The marks between them follow.{rows.length > 2 && " A row in the middle that is off has rings of its own."}</p>
      <Corners photo={photo} rows={rows} ends={ends} lines={lines} names={names} onMove={(r, side, to) => setEnds((e) => e.map((x, i) => { if (i !== r) return x; const was = x ?? [lines[r][0], lines[r][lines[r].length - 1]] as const; return side === 0 ? [to, was[1]] : [was[0], to]; }))} />
      <div className="mt-4 space-y-3">
        {planned ? (
          <>
            <Button size="lg" disabled={!sure} onClick={all}>Mark {plural(sure, "card")}</Button>
            <p className="leading-snug">Named as in the plan of your case. <button type="button" className={LINK} onClick={() => setPlanned(false)}>It is laid differently</button></p>
          </>
        ) : (
          <>
            <div className="max-w-md rounded-xl border border-line bg-surface p-3">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><b>Rows</b>{stepper("Rows", rows.length, 1, MAX_ROWS, count)}</div>
              <ul className="mt-1 border-t border-line pt-1">{rows.map((n, r) => <li key={r} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1"><span>{rows.length === 1 ? "Cards in it" : rowWords(r, rows.length)}</span>{stepper(rowWords(r, rows.length), n, 1, MAX_IN_ROW, (x) => row(x, r))}</li>)}</ul>
            </div>
            <Button size="lg" disabled={places.length > MAX_DOTS} onClick={() => setNaming(true)}>Name the {plural(places.length, "card")}</Button>
          </>
        )}
        <p><button type="button" className={LINK} onClick={onClose}>Cancel</button></p>
      </div>
    </div>
  );
}

const lay = (s: Spot) => ({ left: `${s.x / 100}%`, top: `${s.y / 100}%` });
function Corners({ photo, rows, ends, lines, names, onMove }: { photo: CasePhoto; rows: readonly number[]; ends: readonly (Ends | null)[]; lines: readonly (readonly Spot[])[]; names: readonly number[] | null; onMove: (row: number, side: 0 | 1, to: Spot) => void }) {
  const box = useRef<HTMLDivElement>(null), [held, setHeld] = useState<{ row: number; side: 0 | 1; dx: number; dy: number } | null>(null);
  const at = (r: number, side: 0 | 1) => ends[r]?.[side] ?? lines[r][side === 0 ? 0 : lines[r].length - 1];
  const down = (e: PointerEvent, r: number, side: 0 | 1) => {
    const b = box.current!.getBoundingClientRect(), p = at(r, side);
    // The ring stays where it is under the finger, and does not jump to it.
    setHeld({ row: r, side, dx: p.x - ((e.clientX - b.left) / b.width) * FULL, dy: p.y - ((e.clientY - b.top) / b.height) * FULL });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = held, b = box.current?.getBoundingClientRect();
    if (d && b) onMove(d.row, d.side, { x: whole(((e.clientX - b.left) / b.width) * FULL + d.dx), y: whole(((e.clientY - b.top) / b.height) * FULL + d.dy) });
  };
  const up = () => setHeld(null);
  const keys = (e: KeyboardEvent, r: number, side: 0 | 1) => {
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!by) return;
    e.preventDefault();
    const n = e.shiftKey ? 25 : 120, p = at(r, side);
    onMove(r, side, { x: whole(p.x + by[0] * n), y: whole(p.y + by[1] * n) });
  };
  const handles = rows.flatMap((n, r) => (n > 1 ? [{ r, side: 0 as const }, { r, side: 1 as const }] : [{ r, side: 0 as const }]));
  const loupe = held && at(held.row, held.side);
  return (
    // On a phone from edge to edge: the cards are as large as they can be under a finger.
    <div ref={box} className="relative max-sm:-mx-4 sm:overflow-hidden sm:rounded-xl" data-corners style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.src} alt="Your photo" width={photo.width} height={photo.height} draggable={false} className="size-full max-w-none select-none" />
      <svg aria-hidden="true" viewBox={`0 0 ${FULL} ${FULL}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
        {lines.map((line, r) => <polyline key={r} points={line.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />)}
      </svg>
      {lines.flat().map((p, i) => <span key={i} aria-hidden="true" data-preview className={cx("pointer-events-none absolute size-[13px] -translate-1/2 rounded-full border-2 border-[#171500] shadow-[0_0_0_1.5px_#fff]", names && !names[i] ? "bg-transparent opacity-60" : "bg-[#ffe23d]")} style={lay(p)} />)}
      {handles.map(({ r, side }) => {
        const outer = r === 0 || r === rows.length - 1;
        return (
          <button
            key={`${r}:${side}`} type="button" data-handle={`${r}:${side}`} aria-label={`${side ? "Last" : "First"} card of the ${rowWords(r, rows.length).toLowerCase()}. Arrow keys move it`}
            onPointerDown={(e) => down(e, r, side)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => keys(e, r, side)}
            className="absolute grid size-[48px] -translate-1/2 cursor-grab touch-none place-items-center rounded-full active:cursor-grabbing" style={lay(at(r, side))}
          ><span aria-hidden="true" className={cx("rounded-full border-white shadow-[0_0_0_2px_#171500,inset_0_0_0_2px_#171500]", outer ? "size-[40px] border-[5px]" : "size-[26px] border-[3px]")} /></button>
        );
      })}
      {/* What is under the finger, in the corner across from it. */}
      {loupe && <span className={cx("pointer-events-none absolute w-[120px] shadow-case", loupe.x < FULL / 2 ? "right-2" : "left-2", loupe.y < FULL / 2 ? "bottom-2" : "top-2")}><Crop photo={photo} spots={[loupe]} ratio={1} alt="" /></span>}
    </div>
  );
}

function Naming({ photo, cards, by, places, rows, onMark, onClose, onBack }: { photo: CasePhoto; cards: readonly DeskCard[]; by: ReadonlyMap<number, DeskCard>; places: readonly Spot[]; rows: readonly number[]; onMark: (marks: Marked[]) => void; onClose: () => void; onBack: () => void }) {
  /** 0: skipped. Undefined: not asked yet. A mark that was there already has its name. */
  const [names, setNames] = useState<(number | undefined)[]>(() => marksAt(places, photo.dots, photo).map((d) => d?.show_card_id));
  const [i, setI] = useState(() => Math.max(0, names.findIndex((n) => n === undefined))), [typed, setTyped] = useState("");
  const wait = useRef<{ marks: Marked[]; timer: ReturnType<typeof setTimeout> } | null>(null), send = useRef(onMark), top = useRef<HTMLDivElement>(null);
  useEffect(() => { send.current = onMark; });
  useEffect(() => { top.current?.scrollIntoView({ block: "start" }); }, []);
  const flush = useCallback(() => { const w = wait.current; if (!w) return; clearTimeout(w.timer); wait.current = null; send.current(w.marks); }, []);
  useEffect(() => { window.addEventListener("pagehide", flush); return () => { window.removeEventListener("pagehide", flush); flush(); }; }, [flush]);

  const marks = (all: readonly (number | undefined)[]) => places.flatMap((p, k): Marked[] => (all[k] ? [{ card: all[k], ...p }] : []));
  const next = (id: number) => {
    const all = names.map((x, k) => (k === i ? id : x)), after = all.findIndex((x, k) => k > i && x === undefined), to = after < 0 ? all.indexOf(undefined) : after;
    setNames(all);
    setTyped("");
    clearTimeout(wait.current?.timer);
    wait.current = { marks: marks(all), timer: setTimeout(flush, SAVE_MS) };
    // Their thumb is on the list, and stays there: the same place on the screen for the next card.
    if (to < 0) { flush(); onClose(); } else setI(to);
  };
  let r = 0, first = 0;
  while (i >= first + rows[r]) first += rows[r++];
  const used = new Map<number, number>();
  names.forEach((id, k) => { if (id && k !== i) used.set(id, (used.get(id) ?? 0) + 1); });
  // What lies beside it says most, and then the card behind it.
  const beside = [i - 1, i - 2, i + 1].filter((k) => k >= first && k < first + rows[r]).flatMap((k) => by.get(names[k] ?? 0) ?? []);
  const words = normalizeText(typed).split(" ").filter(Boolean);
  const found = likeliest(cards, used, beside).filter((c) => { if (!words.length) return true; const text = ` ${normalizeText(`${c.name} ${c.sub}`)}`; return words.every((w) => text.includes(` ${w}`)); }).slice(0, words.length ? 20 : FIRST);
  const done = names.filter(Boolean).length;
  return (
    <div ref={top} className="mt-3 scroll-mt-20" data-naming>
      <div className="flex gap-3">
        <Crop photo={{ ...photo, dots: places.map((p) => ({ ...p, show_card_id: 0, card_id: 0 })) }} spots={[places[i]]} ratio={0.8} alt="The card to name" className="w-[128px] shrink-0 self-start sm:w-[200px]" />
        <div className="min-w-0 flex-1">
          <p className="type-title text-lg leading-tight" aria-live="polite">Which card is this?</p>
          <p className="text-sm text-muted">{rowWords(r, rows.length)}, {i - first + 1} of {rows[r]}</p>
          <div className="relative mt-2 w-full max-w-[220px]" aria-hidden="true" style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.src} alt="" className="size-full rounded-md" />
            {places.map((p, k) => <span key={k} className={cx("absolute -translate-1/2 rounded-full", k === i ? "z-10 size-[16px] border-[3px] border-white shadow-[0_0_0_1.5px_#171500]" : names[k] ? "size-[8px] border border-[#171500] bg-[#ffe23d]" : "size-[5px] bg-white/80")} style={lay(p)} />)}
          </div>
        </div>
      </div>
      <Input aria-label="Find a card by its name" placeholder="Name, set or grade" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && words.length && found[0]) { e.preventDefault(); next(found[0].id); } }} autoComplete="off" autoCapitalize="none" enterKeyHint="next" className="mt-3" />
      <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-2">
        {found.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => next(c.id)} className="flex h-full min-h-13 w-full flex-col justify-center rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-left leading-tight hover:bg-sunken">
              {/* Ten of them and the card itself fit on one screen: the grade and the set say which one it is, and typing shows the rest. */}
              <b className={cx("wrap-anywhere", !words.length && "line-clamp-1")}>{c.name}</b><span className={cx("text-sm text-muted wrap-anywhere", !words.length && "line-clamp-1")}>{c.sub}</span>
              {(used.get(c.id) ?? 0) >= Math.max(1, c.many) ? <span className="text-sm font-bold">Marked already</span> : c.status === "sold" ? <span className="text-sm font-bold">Sold</span> : c.status === "traded" ? <span className="text-sm font-bold">Traded</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {!found.length && <p className="my-2">No card in your case is called that. Skip it, and add it later with a tap in the photo.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <Button variant="secondary" onClick={() => next(0)}>Skip</Button>
        {i > 0 && <button type="button" className={LINK} onClick={() => { setTyped(""); setI(i - 1); }}>One back</button>}
        <button type="button" className={LINK} onClick={() => { flush(); onClose(); }}>{done ? `Done, ${plural(done, "card")} marked` : "Cancel"}</button>
        {!done && <button type="button" className={LINK} onClick={onBack}>Move the rings</button>}
      </div>
    </div>
  );
}
