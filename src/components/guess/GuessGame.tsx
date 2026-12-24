"use client";
// One slab, one tap, the answer. What the label says is not on this page before the guess: it comes with the reply (./box).
import { useEffect, useRef, type ReactNode } from "react";
import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { Button, Notice } from "@/components/ui";
import type { ToGuess } from "@/lib/data";
import type { Spread } from "@/lib/guess/eye";
import { gradesOf } from "@/lib/guess/scale";
import type { GuessTold } from "@/lib/guess/told";
import { answerKey, putGuess, useGuesses } from "./box";
import { SlabLabel } from "./SlabLabel";

export function GuessGame({ who, slug, table, slab, before, all }: { /** User id, 0 signed out. */ who: number; slug: string; table: number; slab: ToGuess; /** They have guessed it already. */ before: GuessTold | null; /** The other covered slabs of this table. */ all: { href: string; n: number } | null }) {
  const { unsent, told: now, trouble, lost } = useGuesses(who), name = answerKey(who, slab.key), told = before ?? now[name] ?? null, fresh = Boolean(now[name]);
  const waits = told ? undefined : unsent.find((x) => x.key === slab.key && (x.who === who || !x.who)), said = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (fresh) said.current?.focus({ preventScroll: true }); }, [fresh]);
  const grades = gradesOf(slab.company);
  const [company, grade] = told ? told.answer.label.split(" ") : [slab.company, undefined];
  return (
    <div data-guess={told ? "told" : waits ? "waits" : "open"} className="-mx-4 overflow-x-clip px-4">
      <SlabLabel name={slab.name} line={slab.line} company={company} grade={grade === undefined ? undefined : Number(grade)} fresh={fresh} />
      {told ? <Told told={told} fresh={fresh} slug={slug} heading={(text) => <h2 ref={said} tabIndex={-1} className="type-display text-3xl outline-none">{text}</h2>} /> : waits?.sent && lost ? (
        <div role="status" className="mt-5 text-center">
          <p className="type-display text-3xl">You said {waits.guess}.</p>
          <p className="mx-auto mt-2 max-w-md">No signal just now, and the answer is not on your phone. It comes to this page as soon as there is some. Or ask at the table to lift the note.</p>
        </div>
      ) : (
        <>
          <div className="mt-4 text-center">
            <p className="text-lg leading-snug font-bold wrap-anywhere">{slab.name}</p>
            {slab.line && <p className="leading-snug text-muted wrap-anywhere">{slab.line}</p>}
            {/* In the place of the question, where it is in sight, and with its height: nothing moves under a thumb. */}
            <div className="mt-3 grid items-center leading-snug *:col-start-1 *:row-start-1">
              <h2 className={cx(waits && "invisible")}>Look at the card, not at your phone: corners, edges, surface, centering. What did {slab.company} give it?</h2>
              <p role="status" className="font-bold text-balance">{waits && (waits.sent ? `You said ${waits.guess}. Lifting the note…` : `You said ${waits.guess}. Thumb slipped? Tap another now.`)}</p>
            </div>
          </div>
          {trouble[name] && <Notice tone="error" className="mt-4">{trouble[name]}</Notice>}
          <div role="group" aria-label={`Your guess, in ${slab.company} grades`} className="mx-auto mt-4 grid max-w-md grid-cols-4 gap-2">
            {/* Whole grades in the first and third column, their halves beside them. */}
            {grades.map((g) => (
              <button
                key={g} type="button" aria-pressed={waits?.guess === g} aria-disabled={waits?.sent || undefined} onClick={() => putGuess({ who, slug, table, key: slab.key, guess: g })}
                className={cx("type-number min-h-13 touch-manipulation rounded-lg border-2 hover:border-ink active:bg-ink active:text-bg", Number.isInteger(g) ? "text-2xl" : "text-xl", waits?.guess === g ? "border-ink bg-ink text-bg" : cx("border-line-strong", Number.isInteger(g) ? "bg-surface" : "bg-sunken text-muted"), !grades.includes(9.5) && g === 10 && "col-span-2")}
              >{g}</button>
            ))}
          </div>
          <p className="mt-4 text-center text-sm text-muted">One guess, and it stands. Nobody sees who guessed what.</p>
          {all && <p className="text-center"><Link href={all.href} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Not this card? See all {all.n}</Link></p>}
        </>
      )}
    </div>
  );
}

function Told({ told: { answer, eye, next, join }, fresh, slug, heading }: { told: GuessTold; fresh: boolean; slug: string; heading: (text: ReactNode) => ReactNode }) {
  return (
    <div className={cx("mt-5 text-center", fresh && "guess-said")}>
      {heading(<><span className="inline-block">{answer.label}.</span> <span className="inline-block">{`You said ${answer.said}.`}</span></>)}
      <p className="mt-1 text-lg">{answer.off}</p>
      {answer.others && <Others spread={answer.others} grade={Number(answer.label.split(" ")[1])} said={answer.said} />}
      <div className="mx-auto mt-5 max-w-md rounded-xl border border-line bg-surface px-4 py-3 text-left">
        <h3 className="type-title">Your eye</h3>
        <p className="mt-0.5 leading-snug">{eye}</p>
        {join && <Link href={join} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Sign up to keep it</Link>}
      </div>
      <Button href={next?.href ?? `/shows/${slug}`} size="lg" variant={next ? "primary" : "secondary"} className="mt-5 w-full max-w-md">{next?.text ?? "Back to the show"}</Button>
    </div>
  );
}

/** How many said what, as dots over the grades: three people are three dots, a hundred are columns. */
function Others({ spread: { bars, words }, grade, said }: { spread: Spread; grade: number; said: number }) {
  const most = Math.max(...bars.map((b) => b.people)), up = [...bars].reverse();
  return (
    <figure className="mx-auto mt-5 max-w-md">
      <div aria-hidden="true" className="flex justify-center gap-1">
        {up.map((b) => (
          <div key={b.grade} className="flex max-w-12 min-w-0 flex-1 flex-col justify-end">
            <div className="flex h-20 flex-col justify-end"><div className={cx("w-full rounded-t-sm", b.grade === grade ? "bg-primary" : "bg-line-strong")} style={{ height: b.people ? `${Math.max(8, (b.people / most) * 100)}%` : 0 }} /></div>
            <div className={cx("border-t-2 border-ink pt-1 text-center text-sm tabular-nums", (b.grade === grade || b.grade === said) && "font-bold")}>{b.grade}</div>
            <div className="min-h-[1.25em] text-center text-xs leading-tight">{b.grade === grade ? "label" : b.grade === said ? "you" : ""}</div>
          </div>
        ))}
      </div>
      <figcaption className="mt-1 text-sm text-balance">{words}</figcaption>
    </figure>
  );
}
