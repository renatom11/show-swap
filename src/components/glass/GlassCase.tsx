"use client";
// The case itself: a rail, felt, and the rows as they lie, the back row a little further away. Every place is a button.
import { useRef, useState, type KeyboardEvent } from "react";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine } from "@/components/format";
import { cx } from "@/components/cx";
import { placeWords, rowTheme, rowWords, spots, type GlassCard, type GlassPlan } from "@/lib/glass/plan";

/** What a face needs. The condition is not printed on it. */
export const sayCard = (c: GlassCard) => [c.name, cardGradeLine({ ...c, condition: "" }), c.set_name].filter(Boolean).join(", ");

export function GlassCase({ cards, by, plan, picked, fresh, onPick }: { cards: readonly GlassCard[]; by: ReadonlyMap<number, GlassCard>; plan: GlassPlan; picked: number | null; /** Places that are not as they lay. */ fresh: ReadonlySet<number>; onPick: (i: number) => void }) {
  const all = spots(plan.cases), [stop, setStop] = useState(0), box = useRef<HTMLDivElement>(null), into = Math.min(stop, all.length - 1);
  const walk = (e: KeyboardEvent, i: number) => {
    const s = all[i], level = (d: number) => { const rows = [...new Set(all.map((x) => `${x.box}:${x.row}`))], to = rows[rows.indexOf(`${s.box}:${s.row}`) + d], there = all.filter((x) => `${x.box}:${x.row}` === to); return there[Math.min(there.length - 1, Math.round(((s.n + 0.5) / s.of) * there.length - 0.5))]?.i ?? i; };
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowDown" ? level(1) : e.key === "ArrowUp" ? level(-1) : e.key === "Home" ? s.i - s.n : e.key === "End" ? s.i - s.n + s.of - 1 : -1;
    if (to < 0 || to >= all.length) return;
    e.preventDefault();
    setStop(to);
    box.current?.querySelector<HTMLElement>(`[data-place="${to}"]`)?.focus();
  };
  return (
    <div ref={box} className="space-y-4">
      {plan.cases.map((rows, b) => (
        <section key={b} aria-label={plan.cases.length > 1 ? `Case ${b + 1}` : "Your case"} className="overflow-hidden rounded-xl border-[6px] border-line-strong bg-line-strong shadow-case">
          {plan.cases.length > 1 && <h2 className="type-title bg-surface px-3 py-1.5">Case {b + 1}</h2>}
          <div className="felt relative px-1.5 pt-2 pb-3 sm:px-4 sm:pt-3 sm:pb-5">
            {rows.map((n, r) => {
              const here = all.filter((s) => s.box === b && s.row === r), theme = rowTheme(cards, here.map((s) => plan.at[s.i])), far = rows.length > 1 ? 1 - r / (rows.length - 1) : 0;
              return (
                <div key={r} role="group" aria-label={`${rowWords(r, rows.length)}${theme && `: ${theme}`}`} className={cx(r > 0 && "mt-1.5 sm:mt-3")} style={{ marginInline: `${far * 3.5}%` }}>
                  <p aria-hidden="true" className="px-1 text-xs leading-tight text-on-felt-muted sm:text-sm">{rowWords(r, rows.length)}{theme && <> · <span className="text-on-felt">{theme}</span></>}</p>
                  {/* A long row is wider than a phone: it moves sideways, and the cards stay large enough to tap. */}
                  <div className="overflow-x-auto px-[3px] pt-1.5 pb-1.5 [scrollbar-width:thin]">
                    <div className="mx-auto grid gap-x-px border-b-[3px] border-[#0a2e22] pb-1 shadow-[0_3px_0_rgb(255_255_255/0.10)] sm:gap-x-2" style={{ gridTemplateColumns: `repeat(${n}, minmax(28px, 1fr))`, maxWidth: `${n * 7.5}rem`, minWidth: `${n * 29}px` }}>
                      {here.map((s) => {
                        const c = by.get(plan.at[s.i]), on = picked === s.i;
                        return (
                          <button
                            key={s.i} type="button" data-place={s.i} tabIndex={s.i === into ? 0 : -1} aria-pressed={on} onFocus={() => setStop(s.i)} onKeyDown={(e) => walk(e, s.i)} onClick={() => onPick(s.i)}
                            aria-label={`${placeWords(s, plan.cases.length)}: ${c ? sayCard(c) : "empty"}${fresh.has(s.i) ? ", goes in" : ""}${c && plan.pins.includes(c.id) ? ", stays here" : ""}`}
                            className={cx("relative rounded-[4px] transition-transform", on ? "z-10 -translate-y-1 outline-3 outline-white" : fresh.has(s.i) && "outline-3 outline-[#ffe23d]")}
                          >
                            {c ? <CardFace card={c} className="max-sm:[&_.face-foot]:hidden max-sm:[&_.face-name]:hidden" /> : <span className="grid aspect-5/7 place-items-center rounded-[4px] border-2 border-dashed border-on-felt-muted text-on-felt-muted">+</span>}
                            {c && plan.pins.includes(c.id) && <span aria-hidden="true" className="absolute -top-1 left-1/2 size-3 -translate-x-1/2 rounded-full border-2 border-[#171500] bg-[#ff8a5c] shadow-[0_1px_2px_rgb(0_0_0/0.5)]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
            {/* The glass. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(112deg,transparent_22%,rgb(255_255_255/0.07)_22.3%_31%,transparent_31.3%_35%,rgb(255_255_255/0.05)_35.3%_38%,transparent_38.3%)]" />
          </div>
        </section>
      ))}
    </div>
  );
}
