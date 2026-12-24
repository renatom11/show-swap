"use client";
// The phone as a digging list: only the numbers that are missing, large, in the order of the box. One thumb marks, the other hand digs.
import { useEffect, useState, type ReactNode } from "react";
import { NOT_KNOWN, askFor, inBoxOrder, saysWords, type DigSet, type DigSort, type DigTable } from "@/lib/dig/boxes";
import { slotLabel } from "@/lib/sets/checklist";
import { cx } from "../cx";
import { plural } from "../format";
import { digBox, keepMark, keepTable, markKey, readDig, unsentMarks } from "./kept";

export interface DiggingProps { who: number; slug: string; table: DigTable; /** From the copy on the phone, without signal. */ saved?: boolean; /** "Add to my cards", when there is signal: gets how many are found. */ children?: ReactNode }

export function Digging({ who, slug, table, saved, children }: DiggingProps) {
  const base = `/shows/${slug}`, { unsent, trouble, lost } = digBox.use();
  // A saved list may be older than what was tapped since.
  const [before] = useState(() => (saved ? readDig(slug, who)?.marks ?? {} : {}));
  const [taps, setTaps] = useState<Record<string, boolean>>({});
  // Once sent they are gone from the outbox, and this page does not know them yet.
  useEffect(() => {
    const old = unsentMarks(who);
    if (Object.keys(old).length) void Promise.resolve().then(() => setTaps((t) => ({ ...old, ...t })));
  }, [who]);
  useEffect(() => { if (!saved) keepTable(slug, who, table); }, [saved, slug, who, table]);
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null, gone = false;
    const hold = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }, () => {}); };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => { gone = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, []);

  const waiting = unsent.filter((m) => m.who === who);
  const has = new Set(table.boxes.flatMap((b) => b.sets.flatMap((s) => s.found.map((f) => markKey(s.id, f)))));
  const marked = [Object.entries(before), waiting.map((m) => [markKey(m.dig, m.slot), m.on] as const), Object.entries(taps)].flat();
  for (const [k, on] of marked) if (on) has.add(k); else has.delete(k);
  const all = [...new Set(table.boxes.flatMap((b) => b.sets.flatMap((s) => s.slots.map((x) => markKey(s.id, x)))))], found = all.filter((k) => has.has(k)).length;
  const tap = (set: number, slot: string) => {
    const key = markKey(set, slot), on = !has.has(key);
    setTaps((t) => ({ ...t, [key]: on }));
    keepMark(slug, who, key, on);
    digBox.put({ who, base, at: Date.now(), dig: set, slot, on });
    if (on) try { navigator.vibrate?.(30); } catch {}
  };
  const wrong = all.map((k) => trouble[k]).find(Boolean);

  return (
    <div data-digging>
      {table.boxes.map((b, i) => (
        <section key={i} aria-label={`Box ${i + 1}`} className="mb-8">
          <p className="mb-3 leading-snug wrap-anywhere">Ask for <b>{askFor(b)}</b>: {saysWords(b.says)}. <b>{b.sort === "set" ? "It is in number order." : b.sort === "name" ? "It is sorted by name." : "It is not sorted, so go through it with these in mind."}</b></p>
          {b.sets.map((s) => <Numbers key={s.id} set={s} sort={b.sort} has={has} tap={tap} only={b.sets.length === 1 && b.says.length === 1} />)}
        </section>
      ))}
      <p className="mb-4 text-sm text-muted">{NOT_KNOWN} Tap a number when you have it in your hand. Tap again to undo.</p>
      {wrong && <p role="alert" className="mb-4 font-bold text-danger-text">{wrong}</p>}
      <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 -mx-1 rounded-xl border-2 border-line-strong bg-surface p-3 shadow-case md:bottom-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="type-number min-w-0 flex-1 text-xl leading-tight" role="status" data-count>{found} found<span className="text-muted"> · {all.length - found} to go</span></p>
          {children && <div className={cx("max-w-full", (!found || waiting.length > 0) && "[&_button]:hidden")}>{children}</div>}
        </div>
        {waiting.length > 0 && lost && <p className="mt-1 text-sm">No signal. What you tapped is safe on this phone and is sent by itself.</p>}
        {saved && found > 0 && !(waiting.length && lost) && <p className="mt-1 text-sm">With signal you can put {found === 1 ? "it" : "them"} in your collection here.</p>}
      </div>
    </div>
  );
}

function Numbers({ set, sort, has, tap, only }: { set: DigSet; sort: DigSort; has: ReadonlySet<string>; tap: (set: number, slot: string) => void; only: boolean }) {
  const order = inBoxOrder(set, sort), byName = sort === "name" && order.some((s) => set.names[s]);
  return (
    <div className="mb-6">
      <h2 className={cx("type-title mb-2 text-xl wrap-anywhere", only && "sr-only")}>{set.name}<span className="font-normal text-muted">{` · ${plural(set.slots.length, "number")}`}</span></h2>
      {!set.sure && <p className="mb-2 text-sm text-muted">No divider says {set.name}, but it is from that time. Worth a look.</p>}
      <ul className={byName ? "divide-y divide-line overflow-hidden rounded-xl border border-line" : "grid grid-cols-[repeat(auto-fill,minmax(min(5.25rem,46%),1fr))] gap-2"}>
        {order.map((slot) => {
          const on = has.has(markKey(set.id, slot)), name = set.names[slot] ?? "";
          return (
            <li key={slot} className="min-w-0">
              <button
                type="button" aria-pressed={on} onClick={() => tap(set.id, slot)}
                className={cx(
                  "w-full touch-manipulation select-none", on ? "bg-primary text-on-primary" : "bg-surface",
                  byName ? "flex min-h-14 items-center gap-3 px-4 py-2 text-left" : cx("flex h-full min-h-19 flex-col items-center justify-center rounded-lg border-2 px-1 py-1.5 text-center", on ? "border-primary" : "border-line-strong"),
                )}
              >
                {byName ? (
                  <>
                    <span className="min-w-0 flex-1 text-[min(1.5rem,7vw)] leading-tight font-bold wrap-anywhere">{name || `Number ${slotLabel(slot)}`}</span>
                    <span className="type-number shrink-0 text-2xl">{on && "✓ "}{name && slotLabel(slot)}</span>
                  </>
                ) : (
                  <>
                    <span className="type-number text-4xl leading-none">{slotLabel(slot)}</span>
                    <span className="mt-1 line-clamp-1 max-w-full text-sm leading-tight wrap-anywhere">{on ? "✓ Found" : name}</span>
                  </>
                )}
                <span className="sr-only">{on ? ", found. Tap to undo" : ", missing"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
