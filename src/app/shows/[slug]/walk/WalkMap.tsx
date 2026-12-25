"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { SayAloud } from "@/components/aloud";
import { cx } from "@/components/cx";
import { CrowdKey, CrowdShape, type CrowdSpot } from "@/components/floormap/CrowdShape";
import { BoothShape, HallShape, UNIT } from "@/components/floormap/shapes";
import { Steps } from "@/components/route/Steps";
import { Button, Input, SubmitButton } from "@/components/ui";
import type { FloorMap } from "@/lib/floormap";
import type { Cell } from "@/lib/route";
import type { FormState } from "../../../cards/_lib/options";
import { walkHereAction } from "./actions";

export interface MapStop { number: number; booth: string; path: Cell[] }
export interface WalkMapProps {
  showId: number;
  map: FloorMap;
  /** In walking order. The first is the one to go to now. */
  stops: MapStop[];
  /** Aisles with a crowd in them. */
  crowd?: readonly CrowdSpot[];
  /** Labels of booths already seen to. */
  done: string[];
  start: { kind: "entrance" | "booth"; label: string; at: Cell } | null;
  /** The show is on, so people can say where they are. */
  live: boolean;
  /** To the first stop, in words. Said again below the map to somebody who has just said there where they are. */
  way?: string[];
  /** Next in line, or called, at a table: that comes before the stop, unless it is the stop (`first`: it is not). */
  turn?: { title: string; text: string; steps: string[]; first: boolean } | null;
  /** One way and no round: this name stands beside its end instead of a number on top of it. "" when the map says it there already. */
  only?: string;
}

/** Pixels per square up close: a booth is then big enough to tap. */
const CLOSE = 36;
const mid = (c: Cell) => ({ x: (c.x + 0.5) * UNIT, y: (c.y + 0.5) * UNIT });

/** The line somebody walks, ending at the edge of the booth. */
function line(path: Cell[], booth: Cell | undefined): string {
  const points = path.map(mid);
  const end = points[points.length - 1];
  if (end && booth) points.push({ x: end.x + (mid(booth).x - end.x) * 0.5, y: end.y + (mid(booth).y - end.y) * 0.5 });
  return points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join("");
}

/** The name of a booth next to it, on the side where nobody walks up to it, and never on it or outside the map. */
function Beside({ name, booth, from, size, map }: { name: string; booth: Cell; from: Cell | undefined; size: number; map: FloorMap }) {
  const w = size * (0.7 * name.length + 0.7), h = size * 1.4, { x, y } = mid(booth), half = UNIT / 2 + 2, wide = map.cols * UNIT, high = map.rows * UNIT;
  const up = -h - half, down = half, left = Math.min(Math.max(x - w / 2, 1), wide - w - 1);
  const over = { x: left, y: y + up }, under = { x: left, y: y + down }, before = { x: x - half - w, y: y - h / 2 }, after = { x: x + half, y: y - h / 2 };
  const dx = from ? from.x - booth.x : 0, dy = from ? from.y - booth.y : 1;
  const sides = dy > 0 ? [over, after, before, under] : dy < 0 ? [under, after, before, over] : dx > 0 ? [before, over, under, after] : [after, over, under, before];
  const at = sides.find((s) => s.x >= 0 && s.y >= 0 && s.x + w <= wide && s.y + h <= high) ?? sides[0];
  return (
    <g transform={`translate(${at.x} ${at.y})`} data-beside={name}>
      <rect width={w} height={h} rx={size * 0.3} strokeWidth={size * 0.1} className="fill-[#171500] stroke-[#ffe23d]" />
      <text x={w / 2} y={h / 2 + size * 0.36} textAnchor="middle" fontSize={size} className="type-number fill-[#ffe23d]">{name}</text>
    </g>
  );
}

export function WalkMap({ showId, map, stops, crowd, done, start, live, way, turn, only }: WalkMapProps) {
  const [close, setClose] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  // The words at the top of the page changed, a few screens up: they are here as well, and read out.
  const [moved, setMoved] = useState(false);
  const here = async (prev: FormState, form: FormData) => {
    const r = await walkHereAction(showId, prev, form);
    if (!r.error) setMoved(true);
    return r;
  };
  const at = new Map(map.booths.map((b) => [b.label, b]));
  const next = stops[0];
  const target = next && at.get(next.booth);

  /** Puts a square in the middle of the frame. */
  const centre = (c: Cell) => {
    const el = frame.current;
    if (!el || !svg.current) return;
    const cell = svg.current.getBoundingClientRect().width / map.cols;
    el.scrollTo((c.x + 0.5) * cell - el.clientWidth / 2, (c.y + 0.5) * cell - el.clientHeight / 2);
  };
  // Up close, follow the walk to each new stop.
  useEffect(() => {
    if (close && target) centre(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the stop or the zoom changes
  }, [next?.booth]);

  const zoom = (to: boolean, around?: Cell) => {
    setClose(to);
    if (to) requestAnimationFrame(() => around && centre(around));
    else setPicked(null);
  };
  const tap = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const c = { x: Math.floor(((e.clientX - box.left) / box.width) * map.cols), y: Math.floor(((e.clientY - box.top) / box.height) * map.rows) };
    // Seen whole, booths are too small to hit: the first tap goes closer.
    if (box.width / map.cols < CLOSE - 10) return zoom(true, c);
    if (live) setPicked(map.booths.find((b) => b.x === c.x && b.y === c.y)?.label ?? null);
  };

  // Marks keep their size on screen whatever the size of the hall.
  const r = close ? 9 : Math.max(9, map.cols * 0.46);
  const wide = close ? 4 : Math.max(4, map.cols * 0.16);
  const numbers = new Set(stops.map((s) => s.booth));
  const pins = [...stops].reverse();
  const you = start && mid(start.at);
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface">
      <div ref={frame} className="max-h-[60dvh] overflow-auto overscroll-x-contain rounded-t-xl" tabIndex={-1}>
        <svg
          ref={svg} viewBox={`0 0 ${map.cols * UNIT} ${map.rows * UNIT}`} style={{ width: close ? `max(100%, ${map.cols * CLOSE}px)` : "100%" }}
          className="mx-auto block h-auto max-w-none cursor-pointer select-none" onClick={tap} role="img"
          aria-label={only !== undefined ? `Map of the hall with the way${only && ` to booth ${only}`}` : `Map of the hall with your route: ${stops.map((s) => `${s.number}, booth ${s.booth}`).join("; ") || "no stops left"}`}
        >
          <HallShape map={map} big={!close} />
          {crowd && <CrowdShape areas={crowd} cols={map.cols} />}
          {map.booths.map((b) => (
            <g key={b.label} transform={`translate(${b.x * UNIT} ${b.y * UNIT})`} data-booth={b.label}>
              <BoothShape label={b.label} tone={numbers.has(b.label) || picked === b.label ? "hit" : done.includes(b.label) ? "vendor" : "plain"} />
            </g>
          ))}
          <g fill="none" strokeLinejoin="round" strokeLinecap="round">
            {pins.map((s) => s !== next && (
              <path key={s.number} d={line(s.path, at.get(s.booth))} className="stroke-ink/55" strokeWidth={wide * 0.5} strokeDasharray={`${wide * 0.2} ${wide * 1.1}`} />
            ))}
            {next && <path d={line(next.path, target)} className="stroke-surface" strokeWidth={wide * 1.7} />}
            {next && <path d={line(next.path, target)} className="stroke-primary" strokeWidth={wide} data-current-path />}
          </g>
          {you && (
            <g transform={`translate(${you.x} ${you.y})`}>
              <circle r={r * 0.72} className="fill-primary stroke-surface" strokeWidth={r * 0.28} />
            </g>
          )}
          {only && target && <Beside name={only} booth={target} from={next.path.at(-1)} size={r * 1.5} map={map} />}
          {pins.map((s) => {
            const b = at.get(s.booth);
            if (!b || only !== undefined) return null;
            const now = s === next;
            const size = now ? r * 1.25 : r;
            const { x, y } = mid(b);
            return (
              <g key={s.number} transform={`translate(${x} ${y})`} data-stop={s.number}>
                <circle r={size} strokeWidth={size * 0.16} className={now ? "fill-[#ffe23d] stroke-[#171500]" : "fill-[#171500] stroke-[#ffe23d]"} />
                <text y={size * 0.42} textAnchor="middle" fontSize={size * 1.2} className={cx("type-number", now ? "fill-[#171500]" : "fill-[#ffe23d]")}>{s.number}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-1 text-sm">
        <Button variant="ghost" size="sm" className="-ml-3" onClick={() => zoom(!close, target ?? start?.at)}>{close ? "Whole hall" : "Closer"}</Button>
        <ul className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
          {start && <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3.5 rounded-full bg-primary" />{start.kind === "entrance" ? "Entrance" : `You, at ${start.label}`}</li>}
          {next && <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-1 w-5 rounded-full bg-primary" />{only === undefined ? `To stop ${next.number}` : only ? `To ${only}` : "The way"}</li>}
          {crowd && <CrowdKey areas={crowd} />}
        </ul>
      </div>
      {live && moved && start && (
        <div id="you-are" className="@container border-t border-line px-3 py-3 leading-snug" data-you-are>
          <SayAloud text={`${turn ? `${turn.title}. ${turn.steps.join(" ")} ` : ""}You are at ${start.kind === "entrance" ? "the entrance" : start.label}.${turn?.first ? next ? ` After that: booth ${next.booth}.` : "" : next ? ` To booth ${next.booth}: ${way?.join(" ") ?? ""}` : ""}`} at="you-are" />
          {turn && <div className="mb-3" data-turn-first><p className="type-title text-lg wrap-anywhere">{turn.title}</p><p>{turn.text}</p>{turn.first && <Steps steps={turn.steps} className="mt-1" />}</div>}
          <p className="type-title text-lg">{start.kind === "entrance" ? "You are at the entrance." : `You are at ${start.label}.`}</p>
          {turn?.first ? next && <p className="font-bold">After that: booth {next.booth}.</p> : (
            <>
              {next && way && <p className="font-bold">To booth {next.booth}:</p>}
              {way && <Steps steps={way} className="mt-1" />}
            </>
          )}
        </div>
      )}
      {live && (
        // A new key puts the tapped booth in the box.
        <ActionForm key={picked ?? start?.label} action={here} className="border-t border-line p-3">
          <div className="flex flex-wrap items-end gap-2">
            <Input
              label="Somewhere else? Tap your booth, or type it" name="booth" defaultValue={picked ?? ""} placeholder="C12" maxLength={40}
              autoComplete="off" autoCapitalize="characters" required className="min-w-0 grow-999 basis-36"
            />
            <SubmitButton variant={picked ? "primary" : "secondary"} pendingLabel="Finding…" className="grow">I’m here</SubmitButton>
          </div>
        </ActionForm>
      )}
      {live && start?.kind === "booth" && (
        <ActionForm action={here} className="px-3 pb-2">
          <SubmitButton variant="ghost" size="sm" className="-ml-3">I’m at the entrance</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
