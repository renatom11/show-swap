"use client";

import {
  useEffect, useId, useMemo, useRef, useState, useTransition, type FormEvent, type KeyboardEvent, type MouseEvent, type PointerEvent,
} from "react";
import { cx } from "@/components/cx";
import { BoothShape, LandmarkShape, UNIT } from "@/components/floormap/shapes";
import { plural } from "@/components/format";
import Link from "@/components/Link";
import { Button, Checkbox, Input, Notice, Panel, Select } from "@/components/ui";
import {
  LANDMARKS, LANDMARK_LABEL, MAP_LIMITS, addNumbers, addRows, cleanLabel, isNoBooth, nextLabel, placeVendors, type FloorMap, type LandmarkKind,
} from "@/lib/floormap";
import { saveMapAction, type MapSaved } from "./actions";
import { extent, itemAt, labelTaken, moved, nameOf, problem, toDoc, toMap, wholeRow, type Doc, type Item } from "./doc";

type Tool = "select" | "booth" | "erase" | LandmarkKind;
interface Cell { x: number; y: number }
interface Drag { from: Cell; to: Cell; ids: ReadonlySet<number> }
const NONE: ReadonlySet<number> = new Set();
const CELLS = [22, 34, 46];
const UNDO_STEPS = 60;
const ARROWS: Record<string, Cell> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

const errorText = (e: unknown) => (e instanceof Error ? e.message : "That did not work.");

export interface MapEditorProps {
  showId: number;
  initial: FloorMap;
  vendors: { name: string; booth: string; /** Where to write to them. */ write?: string }[];
  publicHref: string;
  /** This page, to look at what somebody else saved. */
  editHref: string;
  /** Names what `initial` was read from, so a save can tell that it changed meanwhile. */
  version: string;
  /** How many tables the organizer said there are. 0: they did not. */
  tables: number;
}

export function MapEditor({ showId, initial, vendors, publicHref, editHref, version, tables }: MapEditorProps) {
  const ids = useId();
  const [doc, setDoc] = useState<Doc>(() => toDoc(initial, 1));
  const [past, setPast] = useState<Doc[]>([]);
  const [future, setFuture] = useState<Doc[]>([]);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const newId = useRef(1_000_000);
  const opened = useRef(version);

  const [tool, setTool] = useState<Tool>("select");
  const [sel, setSel] = useState<ReadonlySet<number>>(NONE);
  const [several, setSeveral] = useState(false);
  /** The Move button was pressed: the next square tapped is where the selection goes. */
  const [placing, setPlacing] = useState(false);
  const [label, setLabel] = useState("A1");
  const [cursor, setCursor] = useState<Cell>({ x: 0, y: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [cell, setCell] = useState(34);
  const [note, setNote] = useState<{ text: string; error?: boolean }>({ text: "" });
  const [result, setResult] = useState<MapSaved | null>(null);
  const [saving, startSaving] = useTransition();

  const svg = useRef<SVGSVGElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  /** A pointer is down on something that can be dragged. */
  const holding = useRef(false);

  const map = useMemo(() => toMap(doc), [doc]);
  const dirty = JSON.stringify(map) !== saved;
  const placed = useMemo(() => placeVendors(map, vendors.filter((v) => !isNoBooth(v.booth))), [map, vendors]);
  // What the organizer would otherwise hear on the phone on the morning of the show.
  const toCheck = useMemo(() => [
    ...placed.offMap.map((v) => ({ v, says: `${v.booth}: not on the map` })),
    ...Object.entries(placed.at).filter(([, who]) => who.length > 1).flatMap(([label, who]) => who.map((v) => ({ v, says: `${label}: more than one table says so` }))),
    ...vendors.filter((v) => isNoBooth(v.booth)).map((v) => ({ v, says: "No number yet" })),
  ], [placed, vendors]);
  const selected = doc.items.filter((i) => sel.has(i.id));
  const only = selected.length === 1 ? selected[0] : null;
  const boothCount = map.booths.length;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // While something is held, the finger moves it instead of scrolling. React's own touch handlers cannot stop a scroll.
  useEffect(() => {
    const el = svg.current;
    const stop = (e: TouchEvent) => { if (holding.current && e.cancelable) e.preventDefault(); };
    el?.addEventListener("touchmove", stop, { passive: false });
    return () => el?.removeEventListener("touchmove", stop);
  }, []);

  // ---- Changes ----

  const say = (text: string, error = false) => setNote({ text, error });
  const commit = (next: Doc) => {
    setPast([...past.slice(-UNDO_STEPS), doc]);
    setFuture([]);
    setDoc(next);
    setResult(null);
  };
  const undo = () => {
    const prev = past.at(-1);
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([doc, ...future]);
    setDoc(prev);
    setSel(NONE);
    setPlacing(false);
    say("Undone.");
  };
  const redo = () => {
    const [next, ...rest] = future;
    if (!next) return;
    setPast([...past, doc]);
    setFuture(rest);
    setDoc(next);
    setSel(NONE);
    say("Done again.");
  };
  /** Commits when the changed items fit; says why not otherwise. */
  const attempt = (next: Doc, changed: ReadonlySet<number>, done: string): boolean => {
    const why = problem(next, changed);
    if (why) { say(why, true); return false; }
    commit(next);
    say(done);
    return true;
  };
  const moveBy = (which: ReadonlySet<number>, dx: number, dy: number) => {
    if ((!dx && !dy) || !which.size) return true;
    const first = doc.items.find((i) => which.has(i.id));
    return attempt(moved(doc, which, dx, dy), which, `Moved ${which.size === 1 && first ? nameOf(first) : plural(which.size, "thing")}.`);
  };
  const remove = (which: ReadonlySet<number>) => {
    const gone = doc.items.filter((i) => which.has(i.id));
    if (!gone.length) return;
    commit({ ...doc, items: doc.items.filter((i) => !which.has(i.id)) });
    setSel(NONE);
    setPlacing(false);
    say(`Deleted ${gone.length === 1 ? nameOf(gone[0]) : plural(gone.length, "thing")}. Undo brings ${gone.length === 1 ? "it" : "them"} back.`);
  };

  /** What a tap, a click or Enter does on one square. */
  const act = (at: Cell, additive: boolean) => {
    const hit = itemAt(doc, at.x, at.y);
    setCursor(at);
    if (placing && selected.length) {
      // The first thing selected lands on the square; the rest keep their places around it.
      if (moveBy(sel, at.x - selected[0].x, at.y - selected[0].y)) setPlacing(false);
      return;
    }
    if (tool === "erase") {
      if (hit) remove(new Set([hit.id]));
      return;
    }
    // Tapping something that is there always selects it, whatever is being added.
    if (hit) {
      const next = additive || several ? new Set(sel) : new Set<number>();
      if ((additive || several) && next.has(hit.id)) next.delete(hit.id);
      else next.add(hit.id);
      setSel(next);
      const who = hit.type === "booth" ? placed.at[hit.label]?.map((v) => v.name).join(" and ") : "";
      say(`${nameOf(hit)}${who ? ` (${who})` : ""} ${next.has(hit.id) ? "selected" : "not selected"}.${next.size > 1 ? ` ${next.size} selected.` : ""}`);
      return;
    }
    if (tool === "select") {
      if (!additive && !several) setSel(NONE);
      return;
    }
    const id = newId.current++;
    if (tool === "booth") {
      let clean: string;
      try { clean = cleanLabel(label); } catch (e) { return say(errorText(e), true); }
      if (labelTaken(doc, clean)) return say(`Booth ${clean} is already on the map. Change the next label.`, true);
      if (boothCount >= MAP_LIMITS.maxBooths) return say(`A map can have up to ${MAP_LIMITS.maxBooths} booths.`, true);
      const item: Item = { id, type: "booth", label: clean, x: at.x, y: at.y, w: 1, h: 1 };
      if (!attempt({ ...doc, items: [...doc.items, item] }, new Set([id]), `Added Booth ${clean}.`)) return;
      // The next free number, so a row can be tapped out square by square.
      let next = nextLabel(clean);
      while (next && labelTaken(doc, next)) next = nextLabel(next);
      setLabel(next);
      return;
    }
    const kind = LANDMARKS.find((l) => l.kind === tool)!;
    if (map.landmarks.length >= MAP_LIMITS.maxLandmarks) return say(`A map can have up to ${MAP_LIMITS.maxLandmarks} landmarks.`, true);
    // Near a wall the shape is pushed back into the hall.
    const w = Math.min(kind.w, doc.cols);
    const h = Math.min(kind.h, doc.rows);
    const item: Item = { id, type: "landmark", kind: kind.kind, x: Math.min(at.x, doc.cols - w), y: Math.min(at.y, doc.rows - h), w, h };
    if (attempt({ ...doc, items: [...doc.items, item] }, new Set([id]), `Added ${kind.label}.`)) {
      setSel(new Set([id]));
      setTool("select");
    }
  };

  // ---- Pointer: a click acts on a square; dragging something moves it ----

  const cellOf = (e: { clientX: number; clientY: number }): Cell => {
    const r = svg.current!.getBoundingClientRect();
    const clamp = (n: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(n)));
    return { x: clamp(((e.clientX - r.left) / r.width) * doc.cols, doc.cols), y: clamp(((e.clientY - r.top) / r.height) * doc.rows, doc.rows) };
  };
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    dragged.current = false;
    if (e.button !== 0 || placing || tool === "erase") return;
    const from = cellOf(e);
    const hit = itemAt(doc, from.x, from.y);
    if (!hit) return;
    // With a finger, only something already selected can be dragged: any other drag scrolls the map.
    if (!sel.has(hit.id) && e.pointerType === "touch") return;
    holding.current = true;
    setDrag({ from, to: from, ids: sel.has(hit.id) ? sel : new Set([hit.id]) });
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const to = cellOf(e);
    if (to.x === drag.to.x && to.y === drag.to.y) return;
    if (!dragged.current) {
      dragged.current = true;
      svg.current?.setPointerCapture(e.pointerId);
    }
    setDrag({ ...drag, to });
  };
  const onPointerUp = () => {
    holding.current = false;
    if (!drag) return;
    if (dragged.current) {
      setSel(drag.ids);
      moveBy(drag.ids, drag.to.x - drag.from.x, drag.to.y - drag.from.y);
    }
    setDrag(null);
  };
  const onClick = (e: MouseEvent<SVGSVGElement>) => {
    if (dragged.current) { dragged.current = false; return; }
    act(cellOf(e), e.shiftKey || e.metaKey || e.ctrlKey);
  };

  // ---- Keyboard ----

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const cmd = e.metaKey || e.ctrlKey;
    const arrow = ARROWS[key];
    if (arrow) {
      e.preventDefault();
      if (e.shiftKey || e.altKey) { moveBy(sel, arrow.x, arrow.y); return; }
      const to = { x: Math.min(doc.cols - 1, Math.max(0, cursor.x + arrow.x)), y: Math.min(doc.rows - 1, Math.max(0, cursor.y + arrow.y)) };
      setCursor(to);
      const hit = itemAt(doc, to.x, to.y);
      say(`Column ${to.x + 1}, row ${to.y + 1}: ${hit ? `${nameOf(hit)}${sel.has(hit.id) ? ", selected" : ""}` : "empty"}.`);
      const el = grid.current;
      if (el) {
        const [left, top] = [to.x * cell, to.y * cell];
        if (left < el.scrollLeft + cell) el.scrollLeft = left - cell;
        else if (left + 2 * cell > el.scrollLeft + el.clientWidth) el.scrollLeft = left + 2 * cell - el.clientWidth;
        if (top < el.scrollTop + cell) el.scrollTop = top - cell;
        else if (top + 2 * cell > el.scrollTop + el.clientHeight) el.scrollTop = top + 2 * cell - el.clientHeight;
      }
    } else if (key === "Enter" || key === " ") {
      e.preventDefault();
      act(cursor, e.shiftKey);
    } else if (key === "Delete" || key === "Backspace") {
      e.preventDefault();
      const hit = itemAt(doc, cursor.x, cursor.y);
      remove(sel.size ? sel : new Set(hit ? [hit.id] : []));
    } else if (key === "Escape") {
      setSel(NONE);
      setPlacing(false);
      setTool("select");
    } else if (key === "m" && !cmd && sel.size) {
      setPlacing(true);
      say("Go to the new place and press Enter.");
    } else if (key === "z" && cmd) {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    } else if (key === "y" && cmd) {
      e.preventDefault();
      redo();
    } else if (key === "a" && cmd) {
      e.preventDefault();
      setSel(new Set(doc.items.map((i) => i.id)));
    }
  };

  const pickTool = (t: Tool) => {
    setTool(t);
    setPlacing(false);
    setSel(NONE);
    say("");
  };
  const save = (over = false) => {
    const sending = JSON.stringify(map);
    startSaving(async () => {
      try {
        const r = await saveMapAction(showId, map, over ? null : opened.current);
        setResult(r);
        if (r.ok) {
          setSaved(sending);
          opened.current = r.version ?? "";
        }
      } catch {
        setResult({ ok: false, message: "Could not reach the site. Your changes are still here: try again." });
      }
    });
  };

  // While dragging, the picture shows where things would land.
  const offset = drag ? { x: drag.to.x - drag.from.x, y: drag.to.y - drag.from.y } : { x: 0, y: 0 };
  const floating = drag && (offset.x || offset.y) ? drag.ids : NONE;
  const ordered = [...doc.items].sort((a, b) => Number(sel.has(a.id) || floating.has(a.id)) - Number(sel.has(b.id) || floating.has(b.id)));
  const dropBlocked = floating.size > 0 && problem(moved(doc, floating, offset.x, offset.y), floating) !== null;
  const doing = placing
    ? "Tap the new place."
    : tool === "select" ? (sel.size ? "Drag to move, or use the buttons under the map." : "Tap a booth or landmark to select it.")
    : tool === "booth" ? `Tap an empty square to add ${label ? `booth ${label.toUpperCase()}` : "a booth"}.`
    : tool === "erase" ? "Tap a booth or landmark to delete it."
    : `Tap where the ${LANDMARK_LABEL[tool].toLowerCase()} should go. You can resize it after.`;

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_auto_auto_auto_1fr] lg:items-start">
      <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-span-5 lg:row-start-1">
        <fieldset>
          <legend className="mb-1.5 text-sm font-bold">What a tap does</legend>
          <div className="flex flex-wrap gap-2">
            <ToolButton on={tool === "select"} onClick={() => pickTool("select")}>Select</ToolButton>
            <ToolButton on={tool === "booth"} onClick={() => pickTool("booth")}>Add booth</ToolButton>
            <ToolButton on={tool === "erase"} onClick={() => pickTool("erase")}>Delete</ToolButton>
            <label className="sr-only" htmlFor={`${ids}-landmark`}>Add a landmark</label>
            <select
              id={`${ids}-landmark`} value={LANDMARKS.some((l) => l.kind === tool) ? tool : ""}
              onChange={(e) => pickTool((e.target.value || "select") as Tool)}
              className={cx("min-h-11 rounded-full border-2 px-3 text-base font-bold", LANDMARKS.some((l) => l.kind === tool) ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface")}
            >
              <option value="">Add landmark…</option>
              {LANDMARKS.map((l) => <option key={l.kind} value={l.kind}>{l.label}</option>)}
            </select>
          </div>
        </fieldset>
        {tool === "booth" && (
          <Input
            label="Next booth label" value={label} maxLength={MAP_LIMITS.maxLabel} autoCapitalize="characters" autoComplete="off" className="max-w-44"
            onChange={(e) => setLabel(e.target.value)}
          />
        )}
        <p className="min-h-6 text-sm font-semibold">{doing}</p>

        <div className="overflow-hidden rounded-xl border-2 border-line-strong bg-surface">
          <div
            ref={grid} tabIndex={0} role="application" aria-label="Floor map editor" aria-describedby={`${ids}-keys`} onKeyDown={onKeyDown}
            className="group max-h-[65dvh] overflow-auto overscroll-x-contain -outline-offset-4"
          >
            <svg
              ref={svg} width={doc.cols * cell} height={doc.rows * cell} viewBox={`0 0 ${doc.cols * UNIT} ${doc.rows * UNIT}`}
              className={cx("mx-auto block max-w-none select-none", tool === "select" && !placing ? "cursor-default" : "cursor-crosshair")}
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { holding.current = false; setDrag(null); }} onClick={onClick}
              aria-hidden="true"
            >
              <defs>
                <pattern id={`${ids}-grid`} width={UNIT} height={UNIT} patternUnits="userSpaceOnUse">
                  <path d={`M${UNIT} 0H0V${UNIT}`} fill="none" className="stroke-line" strokeWidth={0.6} />
                </pattern>
              </defs>
              <rect width={doc.cols * UNIT} height={doc.rows * UNIT} className="fill-sunken" />
              <rect width={doc.cols * UNIT} height={doc.rows * UNIT} fill={`url(#${ids}-grid)`} />
              {ordered.map((i) => {
                const off = floating.has(i.id) ? offset : { x: 0, y: 0 };
                const on = sel.has(i.id) || floating.has(i.id);
                return (
                  <g
                    key={i.id} transform={`translate(${(i.x + off.x) * UNIT} ${(i.y + off.y) * UNIT})`}
                    opacity={floating.has(i.id) && dropBlocked ? 0.4 : 1}
                    style={{ cursor: tool === "select" && !placing ? "move" : undefined }}
                  >
                    {i.type === "booth"
                      ? <BoothShape label={i.label} tone={on ? "hit" : placed.at[i.label] ? "vendor" : "plain"} />
                      : <LandmarkShape mark={i} selected={on} />}
                  </g>
                );
              })}
              <rect
                x={cursor.x * UNIT} y={cursor.y * UNIT} width={UNIT} height={UNIT} fill="none" strokeWidth={2.5}
                className="pointer-events-none stroke-focus opacity-0 group-focus-visible:opacity-100"
              />
            </svg>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line p-2">
            <ZoomButton label="Zoom out" disabled={cell === CELLS[0]} onClick={() => setCell(CELLS[CELLS.indexOf(cell) - 1])}>−</ZoomButton>
            <ZoomButton label="Zoom in" disabled={cell === CELLS[CELLS.length - 1]} onClick={() => setCell(CELLS[CELLS.indexOf(cell) + 1])}>+</ZoomButton>
            <Button size="sm" variant="ghost" onClick={undo} disabled={!past.length}>Undo</Button>
            <Button size="sm" variant="ghost" onClick={redo} disabled={!future.length}>Redo</Button>
            <span className="ml-auto px-1 text-sm text-muted tabular-nums">{plural(boothCount, "booth")}</span>
          </div>
        </div>
        <p role={note.error ? "alert" : "status"} className={cx("min-h-6 text-sm", note.error ? "font-semibold text-danger-text" : "text-muted")}>{note.text}</p>

        {selected.length > 0 && (
          <Panel title={only ? nameOf(only) : `${selected.length} selected`} actions={<Button size="sm" variant="ghost" onClick={() => { setSel(NONE); setPlacing(false); }}>Done</Button>}>
            {only?.type === "booth" && placed.at[only.label] && (
              <p className="mb-3 text-sm">{placed.at[only.label].map((v) => v.name).join(" and ")} gave this booth number.</p>
            )}
            <div className="flex flex-wrap items-end gap-3">
              {only?.type === "booth" && (
                <LabelForm
                  key={`${only.id}-${only.label}`} label={only.label}
                  onSave={(text) => {
                    try {
                      const clean = cleanLabel(text);
                      if (labelTaken(doc, clean, only.id)) throw new Error(`Booth ${clean} is already on the map.`);
                      if (clean === only.label) return;
                      commit({ ...doc, items: doc.items.map((i) => (i.id === only.id && i.type === "booth" ? { ...i, label: clean } : i)) });
                      say(`Renamed to Booth ${clean}.`);
                    } catch (e) {
                      say(errorText(e), true);
                    }
                  }}
                />
              )}
              {only?.type === "landmark" && (["w", "h"] as const).map((side) => (
                <NumberField
                  key={`${only.id}-${side}-${only[side]}`} label={side === "w" ? "Width" : "Depth"} value={only[side]} min={1} max={side === "w" ? doc.cols : doc.rows}
                  onSave={(n) => attempt({ ...doc, items: doc.items.map((i) => (i.id === only.id ? { ...i, [side]: n } : i)) }, sel, "Resized.")}
                />
              ))}
              <Button size="md" variant={placing ? "primary" : "secondary"} aria-pressed={placing} onClick={() => setPlacing(!placing)}>{placing ? "Tap the new place" : "Move"}</Button>
              {only?.type === "booth" && <Button variant="secondary" onClick={() => setSel(wholeRow(doc, only))}>Select its row</Button>}
              <Button variant="danger" onClick={() => remove(sel)}>Delete</Button>
            </div>
          </Panel>
        )}
        <Checkbox label="Select several" hint="Each tap adds to the selection. With a mouse, hold Shift instead." checked={several} onChange={(e) => setSeveral(e.target.checked)} />
        <details className="text-sm">
          <summary className="min-h-11 py-2.5 font-bold">Using the keyboard</summary>
          <p id={`${ids}-keys`} className="text-muted">
            Arrow keys go from square to square. Enter does what a tap does. Shift and an arrow key move the selection one square. M, then Enter on another square, moves it there. Delete removes it, Escape lets go, and Control or Command Z undoes.
          </p>
        </details>
      </div>

      <RowsPanel
        className={boothCount === 0 ? "max-lg:order-first" : undefined}
        tables={tables}
        onAdd={(add) => {
          const next = add(map);
          const added = next.booths.length - boothCount;
          const fresh = toDoc(next, newId.current);
          newId.current += fresh.items.length;
          commit(fresh);
          setSel(NONE);
          say(`Added ${plural(added, "booth")}.`);
        }}
      />

      <Panel title="Size of the hall">
        <div className="flex flex-wrap items-end gap-3">
          {(["cols", "rows"] as const).map((side) => (
            <NumberField
              key={`${side}-${doc[side]}`} label={side === "cols" ? "Squares wide" : "Squares deep"} value={doc[side]}
              min={Math.max(side === "cols" ? MAP_LIMITS.minCols : MAP_LIMITS.minRows, extent(doc)[side])}
              max={side === "cols" ? MAP_LIMITS.maxCols : MAP_LIMITS.maxRows}
              onSave={(n) => { commit({ ...doc, [side]: n }); setCursor({ x: 0, y: 0 }); say("Hall resized."); }}
            />
          ))}
        </div>
        <p className="mt-2 text-sm text-muted">One square is one booth. Leave empty squares for aisles.</p>
        {doc.items.length > 0 && (
          <Button size="sm" variant="ghost" className="mt-3 -ml-3" onClick={() => remove(new Set(doc.items.map((i) => i.id)))}>Clear the whole map</Button>
        )}
      </Panel>

      {boothCount > 0 && toCheck.length > 0 && (
        <Panel title="Booth numbers to check">
          <p className="text-sm text-muted">Every vendor types their own number and can change it in My case. Visitors go where it says.</p>
          <ul className="mt-2 divide-y divide-line">
            {toCheck.map(({ v, says }, i) => (
              <li key={i} className="py-2">
                <p className="font-semibold wrap-anywhere">{v.name}</p>
                <p className="flex flex-wrap items-center justify-between gap-x-3 text-sm wrap-anywhere"><span>{says}</span>{v.write && <Link href={v.write} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Write to them</Link>}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-10 space-y-2 rounded-xl border border-line-strong bg-surface p-3 shadow-case md:bottom-3 lg:static lg:col-start-2 lg:row-start-1 lg:shadow-none">
        {result && <Notice tone={result.ok ? "success" : "error"}>{result.message}</Notice>}
        {result?.changed && (
          <div className="flex flex-wrap gap-2">
            <Button href={editHref} target="_blank" variant="secondary" size="sm">See the saved map</Button>
            <Button onClick={() => save(true)} disabled={saving} variant="danger" size="sm">Use mine instead</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => save()} disabled={saving || !dirty}>{saving ? "Saving…" : "Save map"}</Button>
          {dirty ? <span className="text-sm font-semibold">Not saved yet</span> : boothCount > 0 && <Button href={publicHref} variant="ghost" size="sm">What visitors see</Button>}
        </div>
      </div>
    </div>
  );
}

function ToolButton({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button" aria-pressed={on} onClick={onClick}
      className={cx("min-h-11 rounded-full border-2 px-4 font-bold", on ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink")}
    >
      {children}
    </button>
  );
}
function ZoomButton({ label, children, ...rest }: { label: string; children: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} className="grid size-11 place-items-center rounded-lg border-2 border-line-strong bg-surface text-xl font-bold hover:border-ink disabled:opacity-45" {...rest}>
      {children}
    </button>
  );
}

/** Applies on Enter or when the field is left. */
function NumberField({ label, value, min, max, onSave }: { label: string; value: number; min: number; max: number; onSave: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  const apply = () => {
    const n = Math.round(Number(text));
    const ok = text.trim() !== "" && Number.isFinite(n);
    const next = ok ? Math.min(max, Math.max(min, n)) : value;
    setText(String(next));
    if (next !== value) onSave(next);
  };
  return (
    <Input
      label={label} type="number" inputMode="numeric" min={min} max={max} value={text} className="w-32"
      onChange={(e) => setText(e.target.value)} onBlur={apply} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }}
    />
  );
}
function LabelForm({ label, onSave }: { label: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(label);
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); onSave(text); }}>
      <Input label="Booth label" value={text} maxLength={MAP_LIMITS.maxLabel} autoCapitalize="characters" autoComplete="off" className="w-32" onChange={(e) => setText(e.target.value)} />
      {text.trim().toUpperCase() !== label && <Button type="submit">Rename</Button>}
    </form>
  );
}

function RowsPanel({ onAdd, className, tables }: { onAdd: (add: (map: FloorMap) => FloorMap) => void; className?: string; tables: number }) {
  const [error, setError] = useState(""), [straight, setStraight] = useState(false);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (name: string) => String(f.get(name) ?? "");
    const num = (name: string) => (text(name).trim() === "" ? 0 : Number(text(name)));
    try {
      const how = { aisleEvery: num("aisleEvery"), gapEvery: num("gapEvery"), direction: text("direction") === "down" ? "down" as const : "across" as const };
      onAdd((map) => (straight
        ? addNumbers(map, { ...how, first: num("first"), last: num("last"), rows: num("rows") })
        : addRows(map, { ...how, from: text("from"), to: text("to"), perRow: num("perRow"), twoDigits: f.get("twoDigits") !== null })));
      setError("");
    } catch (err) {
      setError(`${errorText(err)}.`);
    }
  };
  return (
    <Panel title="Add rows of booths" className={className}>
      <form onSubmit={submit} className="space-y-4">
        <Select
          label="How they are numbered" name="style" value={straight ? "straight" : "rows"} onChange={(e) => setStraight(e.target.value === "straight")}
          options={[{ value: "rows", label: "By row: A1, A2, B1 or 101, 201" }, { value: "straight", label: "Straight through: 1, 2, 3" }]}
        />
        {straight ? (
          <div key="straight" className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] items-end gap-3">
            <Input label="First number" name="first" type="number" inputMode="numeric" min={1} max={9999} defaultValue={1} required />
            <Input label="Last number" name="last" type="number" inputMode="numeric" min={1} max={9999} defaultValue={tables || ""} required />
            <Input label="Rows" name="rows" type="number" inputMode="numeric" min={1} max={MAP_LIMITS.maxRows} defaultValue={4} required />
          </div>
        ) : (
          <div key="rows" className="grid grid-cols-3 gap-3">
            <Input label="From row" name="from" defaultValue="A" required maxLength={2} autoCapitalize="characters" autoComplete="off" />
            <Input label="To row" name="to" defaultValue="D" maxLength={2} autoCapitalize="characters" autoComplete="off" />
            <Input label="Booths each" name="perRow" type="number" inputMode="numeric" min={1} max={MAP_LIMITS.maxCols} defaultValue={12} required />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Input label="Aisle after" name="aisleEvery" type="number" inputMode="numeric" min={0} max={99} defaultValue={2} hint="rows. 0 for none." />
          <Input label="Gap after" name="gapEvery" type="number" inputMode="numeric" min={0} max={99} defaultValue={0} hint="booths, for a cross aisle. 0 for none." />
        </div>
        <Select label="Rows run" name="direction" options={[{ value: "across", label: "Left to right" }, { value: "down", label: "Top to bottom" }]} />
        {!straight && <Checkbox label="Two-digit numbers" hint="A01 instead of A1" name="twoDigits" />}
        <p className="text-sm text-muted">{straight ? "35 tables in 4 rows make rows of 9, 9, 9 and 8." : "Use numbers for rows (1 to 5) to get booths 101, 102 and so on."} New rows go next to what is already there.</p>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" variant="secondary" block>Add rows</Button>
      </form>
    </Panel>
  );
}
