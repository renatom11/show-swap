"use client";

import Link from "@/components/Link";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AwayTag, type Away } from "@/components/away/AwayTag";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { cardsShown } from "@/lib/tables/hall";
import { NO_CARDS_LINE, noCards } from "@/lib/tables/none";
import type { FloorMap } from "@/lib/floormap";
import { CrowdKey, CrowdShape, type CrowdSpot } from "./CrowdShape";
import { BoothShape, HallShape, UNIT } from "./shapes";
import { HOW_TO_WALK, wayHref } from "./way";

export interface MapVendor { id: number; name: string; cards: number; /** The case lists only part of what is at the table. */ partial?: number; /** Nobody is at the table right now. */ away?: Away }
export interface FloorMapViewProps {
  map: FloorMap;
  /** Booth label -> who is there. */
  vendors: Record<string, MapVendor[]>;
  /** With a card search: booth label -> matching cards. Only these booths stand out and can be tapped. */
  matches?: Record<string, number>;
  /** Aisles with a crowd in them (crowdOn in src/lib/data/crowd.ts). */
  crowd?: readonly CrowdSpot[];
  /** The booth their walk goes to next. */
  next?: string;
  /** Where their number is next or called: before `next`. `booth` is "" when it is not on the map, `says` is the title of turnSays. */
  turn?: { booth: string; says: string };
  /** Booth to open first. */
  initial?: string;
  /** /shows/<slug> */
  base: string;
  /** Tailwind max-height for the scrolling area. */
  maxHeight?: string;
  /** Ordinary links, for the saved copy of a show: next/link would try to load the pages ahead, with no network. */
  plainLinks?: boolean;
  className?: string;
}

/** Pixels per square. "Whole hall" is the width of the frame. */
const ZOOMS = [34, 46, 62, 84];
const zoomButton = "grid size-11 place-items-center rounded-lg border-2 border-line-strong bg-surface text-xl font-bold hover:border-ink disabled:opacity-45";

/** The hall, drawn to be read on a phone: it scrolls inside its frame, zooms with buttons, and booths open a panel. */
export function FloorMapView({ map, vendors, matches, crowd, next, turn, initial, base, maxHeight = "max-h-[70dvh]", plainLinks, className }: FloorMapViewProps) {
  // null: at least 34px a square, wider when the frame has the room. Works before (and without) JavaScript.
  const [zoom, setZoom] = useState<number | "fit" | null>(null);
  const [open, setOpen] = useState<string | null>(initial ?? null);
  /** Only what somebody taps opens over the map. A booth that the page was opened with is in the middle of it, and stands under it in words. */
  const [tapped, setTapped] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** Brings a booth to the middle of the frame, or of what the panel about it leaves of the frame, without moving the page. */
  const centre = useCallback((label: string | undefined, smooth = false) => {
    const el = scroller.current;
    const booth = map.booths.find((b) => b.label === label);
    if (!el || !svg.current || !booth) return;
    const cell = svg.current.getBoundingClientRect().width / map.cols;
    const calm = !smooth || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({
      left: (booth.x + 0.5) * cell - el.clientWidth / 2,
      top: (booth.y + 0.5) * cell - Math.max(cell, (el.clientHeight - (smooth ? panel.current?.offsetHeight ?? 0 : 0)) / 2),
      behavior: calm ? "auto" : "smooth",
    });
  }, [map]);
  // Start at the booth asked for, or with every match in view when they are close enough together, else at the biggest.
  useEffect(() => {
    const first = initial || turn?.booth || next;
    if (first) return centre(first);
    const hits = matches ? map.booths.filter((b) => matches[b.label]) : [];
    const el = scroller.current;
    if (!el || !svg.current || !hits.length || !matches) return;
    const cell = svg.current.getBoundingClientRect().width / map.cols;
    const [xs, ys] = [hits.map((b) => b.x), hits.map((b) => b.y)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...ys), Math.max(...ys) + 1];
    if ((right - left + 1) * cell <= el.clientWidth && (bottom - top + 1) * cell <= el.clientHeight) {
      el.scrollTo(((left + right) / 2) * cell - el.clientWidth / 2, ((top + bottom) / 2) * cell - el.clientHeight / 2);
    } else {
      centre(hits.reduce((a, b) => (matches[b.label] > matches[a.label] ? b : a)).label);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only where it starts; the parent remounts it for a new search
  }, []);

  /** Zoom around whatever is in the middle of the frame. */
  const zoomTo = (next: number | "fit") => {
    const el = scroller.current;
    if (el) {
      const mid = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight };
      requestAnimationFrame(() => {
        el.scrollTo(mid.x * el.scrollWidth - el.clientWidth / 2, mid.y * el.scrollHeight - el.clientHeight / 2);
      });
    }
    setZoom(next);
  };
  const step = (dir: 1 | -1) => {
    const el = scroller.current;
    if (!el || !svg.current) return;
    const cell = svg.current.getBoundingClientRect().width / map.cols;
    const fit = el.clientWidth / map.cols;
    if (dir === 1) return zoomTo(ZOOMS.find((z) => z > cell + 1) ?? ZOOMS[ZOOMS.length - 1]);
    const down = ZOOMS.findLast((z) => z < cell - 1 && z > fit);
    zoomTo(down ?? "fit");
  };

  const width = zoom === "fit" ? "100%" : zoom === null ? `max(100%, ${map.cols * ZOOMS[0]}px)` : `${map.cols * zoom}px`;
  const maxWidth = zoom === null ? `${map.cols * ZOOMS[2]}px` : undefined;
  const shown = (label: string) => (matches ? Boolean(matches[label]) : Boolean(vendors[label]?.length));
  // Who is back goes back to a full booth by itself, as the words about it do.
  const [now, setNow] = useState(0), soonest = matches ? Infinity : Math.min(...Object.values(vendors).flatMap((l) => l.flatMap((v) => (v.away && v.away.until > now ? v.away.until : []))));
  useEffect(() => {
    if (soonest === Infinity) return;
    const timer = setTimeout(() => setNow(soonest), Math.max(0, soonest - Date.now()));
    return () => clearTimeout(timer);
  }, [soonest]);
  const empty = (label: string) => !matches && Boolean(vendors[label]?.length) && vendors[label].every((v) => v.away && v.away.until > now);
  const pick = (label: string) => {
    setTapped(true);
    setOpen((cur) => (cur === label ? null : label));
    // The panel has to be there to be reckoned with.
    requestAnimationFrame(() => centre(label, true));
  };
  const onKey = (e: KeyboardEvent, label: string) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    pick(label);
  };
  const tone = (label: string) => (label === turn?.booth ? "next" as const : label === next ? (turn ? "after" as const : "next" as const) : label === open || matches?.[label] ? "hit" as const : empty(label) ? "away" as const : !matches && vendors[label]?.length ? "vendor" as const : "plain" as const);
  const layer = (label: string) => ["hit", "after", "next"].indexOf(tone(label));
  // Marked booths go on top, so their edge and count are not covered by the next booth.
  const booths = [...map.booths].sort((a, b) => layer(a.label) - layer(b.label));
  const there = open ? vendors[open] ?? [] : [];
  const VendorLink = plainLinks ? "a" : Link;

  return (
    <div className={cx("relative min-w-0 rounded-xl border border-line bg-surface", className)}>
      <div ref={scroller} className={cx("overflow-auto overscroll-x-contain rounded-t-xl", maxHeight)} tabIndex={-1}>
        <svg
          ref={svg} viewBox={`0 0 ${map.cols * UNIT} ${map.rows * UNIT}`} style={{ width, maxWidth }}
          className="mx-auto block h-auto max-w-none select-none" role="group" aria-label="Floor map"
        >
          <HallShape map={map} />
          {crowd && <CrowdShape areas={crowd} cols={map.cols} />}
          {booths.map((b) => {
            const at = `translate(${b.x * UNIT} ${b.y * UNIT})`;
            const shape = <BoothShape label={b.label} tone={tone(b.label)} count={matches?.[b.label]} dashed={empty(b.label)} />;
            if (!shown(b.label)) return <g key={b.label} transform={at} aria-hidden="true">{shape}</g>;
            const who = (vendors[b.label] ?? []).map((v) => v.name).join(" and ");
            const cards = matches ? plural(matches[b.label], "matching card") : cardsHere(vendors[b.label] ?? []);
            return (
              <g
                key={b.label} transform={at} role="button" tabIndex={0} aria-pressed={open === b.label} data-booth={b.label}
                aria-label={`Booth ${b.label}, ${who}, ${cards}${empty(b.label) ? ", nobody there now" : ""}${b.label === turn?.booth ? `. ${turn.says}` : b.label === next ? (turn ? ", after that on your walk" : ", next on your walk") : ""}`} onClick={() => pick(b.label)} onKeyDown={(e) => onKey(e, b.label)}
                className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-focus [&:focus-visible>rect]:stroke-3"
              >
                {shape}
              </g>
            );
          })}
        </svg>
      </div>

      {open && (
        <div role="status" ref={panel}
          // Stays in sight above the phone's tab bar while the map is taller than the screen.
          className={cx("border-t-2 border-line-strong bg-surface p-3 md:p-4", tapped && "sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 max-h-[calc(100dvh-var(--top-h)-var(--call-h,0px)-var(--tabs-h)-env(safe-area-inset-bottom))] overflow-y-auto shadow-case md:bottom-0")}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="type-title text-lg">
              Booth {open}
              {!!matches?.[open] && <span className="font-semibold text-muted">, {plural(matches[open], "matching card")}</span>}
            </p>
            <button type="button" onClick={() => setOpen(null)} className="-my-2 min-h-11 px-2 text-sm font-bold underline underline-offset-4">Close</button>
          </div>
          {there.length === 0 ? (
            <p className="text-muted">No vendor on ShowSwap has given this booth number.</p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {there.map((v) => (
                <li key={v.id}>
                  <VendorLink href={`${base}/vendors/${v.id}`} className="flex min-h-12 items-center justify-between gap-3 py-1 font-bold">
                    <span className="min-w-0 wrap-anywhere underline decoration-2 underline-offset-4">{v.name}</span>
                    <AwayTag away={v.away} className="mr-auto" />
                    <span className="shrink-0 text-sm tabular-nums">{cardsShown(v.cards, v.partial)}</span>
                  </VendorLink>
                </li>
              ))}
            </ul>
          )}
          {/* Not in the copy for a phone without signal: that page has to be asked for. */}
          {!plainLinks && <Link href={wayHref(base.slice("/shows/".length), open)} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{HOW_TO_WALK}</Link>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line p-2">
        <button type="button" className={zoomButton} aria-label="Zoom out" onClick={() => step(-1)} disabled={zoom === "fit"}>−</button>
        <button type="button" className={zoomButton} aria-label="Zoom in" onClick={() => step(1)} disabled={zoom === ZOOMS[ZOOMS.length - 1]}>+</button>
        <button type="button" className="min-h-11 rounded-lg px-3 text-sm font-bold underline underline-offset-4" onClick={() => zoomTo("fit")}>Whole hall</button>
        <ul className="ml-auto flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm">
          {matches
            ? <Key box="border-2 border-[#171500] bg-[#ffe23d]">Has matching cards</Key>
            : <Key box="bg-primary">Case on ShowSwap</Key>}
          {map.booths.some((b) => empty(b.label)) && <Key box="border-[1.5px] border-dashed border-ink">Nobody there now</Key>}
          {map.booths.some((b) => b.label === turn?.booth) && <Key box="border-3 border-[#171500] bg-[#ffe23d]">Your turn, first</Key>}
          {map.booths.some((b) => b.label === next) && <Key box={turn ? "border-2 border-[#ffe23d] bg-[#171500]" : "border-3 border-[#171500] bg-[#ffe23d]"}>{turn ? "After that on your walk" : "Next on your walk"}</Key>}
          <Key box="border border-line-strong bg-surface">{matches ? "Other booths" : "No case posted"}</Key>
          {crowd && <CrowdKey areas={crowd} />}
        </ul>
      </div>
    </div>
  );
}

/** A booth that says it sells none is not at "0 cards". */
const cardsHere = (at: readonly MapVendor[]) => { const n = at.reduce((sum, v) => sum + v.cards, 0); return !n && at.some(noCards) ? NO_CARDS_LINE : plural(n, "card"); };
function Key({ box, children }: { box: string; children: string }) {
  return <li className="flex items-center gap-1.5"><span aria-hidden="true" className={cx("size-4 rounded-sm", box)} />{children}</li>;
}
