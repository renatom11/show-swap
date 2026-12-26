"use client";
// The number pad for what a vendor said: one hand, a loud hall, big keys, and gone again after "Save". It never shows what another table
// said, because the person opposite can see it: nor does the page behind it, for as long.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/cx";
import { HowMany } from "@/components/HowMany";
import { Button } from "@/components/ui";
import { MAX_WORDS, onePerNote, parseMoney, press, pressAll, saidWords, shown, typedFrom, type Answer, type Asked, type Note, type Said, type Wanted } from "@/lib/told/told";

export interface PadProps {
  /** Of one table. More than one: the first question is which. */
  cards: readonly Asked[];
  /** Written down before, to be put right. */
  note?: Note;
  onSave: (asked: Asked, answer: Answer) => void;
  /** They bought it: for how much, 0 when they do not write it down, which of their wants it was for, and how many. */
  onBuy?: (asked: Asked, cents: number, want: Wanted | undefined, n: number) => void;
  /** Of a card: the wants of theirs that it is one of, and what they were told for it last. */
  wantsOf?: (card: number) => readonly Wanted[];
  /** How many a table keeps for them, where that is more than one. */
  heldOf?: (card: number) => number;
  toldFor?: (asked: Asked) => number;
  /** They have written down before that they bought this very one. Then it is asked whether this is a second, and `onSame` when it is not. */
  hadOf?: (asked: Asked) => boolean;
  onSame?: (asked: Asked) => void;
  /** Of the money they brought: what is left, or by how much this sum is more. */
  leftFor?: (cents: number) => string;
  onDelete?: () => void;
  /** Another question altogether: what they got for a card that they had bought and sold again. 0: no amount. */
  got?: { cents: number; n: number; onSave: (cents: number) => void };
  onClose: () => void;
}
const NO_SLAB = /#raw$/;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "<"];
const KEY_NAME: Record<string, string> = { ".": "Point", "<": "Delete the last digit" };

export function Pad({ cards, note, onSave, onBuy, wantsOf, heldOf, toldFor, hadOf, onSame, leftFor, onDelete, got, onClose }: PadProps) {
  const box = useRef<HTMLDialogElement>(null), field = useRef<HTMLInputElement>(null), id = useId();
  const [asked, setAsked] = useState<Asked | null>(cards.length === 1 ? cards[0] : null);
  const [typed, setTyped] = useState(note?.said === "number" ? typedFrom(note.cents) : got?.cents ? typedFrom(got.cents) : "");
  const [mood, setMood] = useState<Note["mood"]>(note?.mood ?? "");
  const [more, setMore] = useState(note?.more ?? false);
  const [words, setWords] = useState(note?.words ?? "");
  const [writing, setWriting] = useState(Boolean(note?.words));
  // The second question, after "I bought it": what was paid, and for whom it is.
  const [buying, setBuying] = useState(false), [two, setTwo] = useState(false), [forWant, setForWant] = useState(0), [many, setMany] = useState(0);

  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); return () => d?.close(); }, []);
  useEffect(() => { if (asked) field.current?.focus({ preventScroll: true }); }, [asked]);
  // Nothing behind this asks the server, and so nothing takes it away while somebody types (src/lib/poll.ts).
  useEffect(() => { document.documentElement.dataset.quiet = ""; return () => { delete document.documentElement.dataset.quiet; }; }, []);

  const cents = parseMoney(typed.replace(/\.$/, ""));
  const save = (said: Said) => {
    if (!asked || (said === "number" && cents === null)) return;
    onSave(asked, { said, cents: said === "number" ? cents! : 0, mood: said === "none" ? "" : mood, more: said !== "none" && more, words });
  };
  const left = buying && leftFor?.(cents ?? 0);
  const first = asked ?? cards[0], wants = onePerNote((asked && wantsOf?.(asked.id)) || []);
  // Asked only of somebody who needs several, or for whom several are kept. A slab is one card, unless several of it are kept.
  const held = (asked && heldOf?.(asked.id)) || 0, several = held > 1 || Boolean(asked && !NO_SLAB.test(asked.key) ? false : (wants[forWant]?.copies ?? 0) > 1), n = several ? many || held || 1 : 1;
  const bought = (another = false) => {
    if (!buying) {
      if (asked && !another && hadOf?.(asked)) return setTwo(true);
      setTwo(false);
      if (cents === null && asked) { const told = toldFor?.(asked) || (note?.cents ?? 0); setTyped(told ? typedFrom(told) : ""); }
      setBuying(true);
      field.current?.focus({ preventScroll: true });
    } else if (asked) onBuy!(asked, cents ?? 0, wants[forWant], n);
  };
  return (
    <dialog
      ref={box} aria-labelledby={`${id}t`} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="mx-auto mt-auto mb-0 max-h-dvh w-full max-w-none overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-xl bg-surface p-0 text-ink backdrop:bg-black/95 md:my-auto md:max-w-sm md:rounded-xl" data-told-pad
    >
      <div className="felt @container"><div className="flex flex-wrap items-center gap-x-3 px-4 py-2">
        {!got && <span className="type-number max-w-[40%] shrink-0 rounded-md bg-[#ffe23d] px-2 py-0.5 text-xl leading-tight wrap-anywhere text-[#171500]"><span className="sr-only">Booth </span>{first.booth || "TBA"}</span>}
        <p className="order-last min-w-0 basis-full text-sm leading-tight wrap-anywhere @min-[18rem]:order-none @min-[18rem]:flex-1">{asked ? <><b className="line-clamp-2">{[asked.name, asked.label].filter(Boolean).join(", ")}</b>{!got && <span className="line-clamp-1 text-on-felt-muted">{asked.vendor}</span>}</> : <b>{first.vendor}</b>}</p>
        <button type="button" onClick={onClose} className="ml-auto min-h-12 shrink-0 px-1 font-bold underline underline-offset-4">Close</button>
      </div></div>
      {!asked ? (
        <div className="space-y-2 px-4 py-3">
          <h2 id={`${id}t`} className="type-title text-xl">Which card?</h2>
          {cards.map((c) => (
            <button key={c.id} type="button" onClick={() => setAsked(c)} className="block min-h-14 w-full rounded-lg border-2 border-line-strong px-3 py-2 text-left leading-tight hover:border-ink">
              <b className="wrap-anywhere">{c.name}, {c.label}</b><span className="block text-sm text-muted wrap-anywhere">{c.line}</span>
            </button>
          ))}
        </div>
      ) : two ? (
        <div className="space-y-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]" data-bought-before>
          <h2 id={`${id}t`} className="type-title text-xl">You bought this one already</h2>
          <p>Is this a second one?</p>
          <Button size="lg" block onClick={() => onSame!(asked)}>No, it is the same one</Button>
          <Button size="lg" block variant="secondary" onClick={() => bought(true)}>Yes, I bought another</Button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (got) got.onSave(cents ?? 0); else if (buying) bought(); else save("number"); }} className="px-4 pt-2">
          <h2 id={`${id}t`} className="font-bold">{got ? (got.n > 1 ? `What did you get for all ${got.n}?` : "What did you get?") : buying ? (n > 1 ? `What did you pay for all ${n}?` : "What did you pay?") : note ? "What they told you" : "What did they tell you?"}</h2>
          <p className="text-sm leading-snug text-muted">Only on this phone. {got ? "Nobody else sees it." : "The vendor never sees it."}</p>
          {buying && several && <HowMany value={String(n)} onChange={(e) => setMany(Number(e.target.value))} className="mt-2 w-32" />}
          <label className="flex items-baseline justify-center gap-1 border-b-2 border-line-strong focus-within:border-ink">
            <span className="sr-only">{got ? "What you got, in dollars" : buying ? "What you paid, in dollars" : "The number they said, in dollars"}</span>
            <span aria-hidden="true" className="type-number text-3xl text-muted">$</span>
            {/* No keyboard of the phone's over the keys below. A real one still types here, and a number can be pasted. */}
            <input
              ref={field} value={shown(typed)} inputMode="none" autoComplete="off" onChange={(e) => setTyped(pressAll(e.target.value))}
              onPaste={(e) => { e.preventDefault(); const c = parseMoney(e.clipboardData.getData("text").trim()); if (c) setTyped(typedFrom(c)); }}
              style={{ width: `${Math.max(1, shown(typed).length) + 0.4}ch` }} placeholder="0" className="type-number max-w-[85%] min-w-0 bg-transparent py-0.5 text-center text-5xl leading-tight outline-none placeholder:text-muted" data-told-number
            />
          </label>
          {left && <p className="mt-1 text-center text-sm font-bold" translate="no" data-left-for>{left}</p>}
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {KEYS.map((k) => (
              <button key={k} type="button" aria-label={KEY_NAME[k]} onClick={() => setTyped((t) => press(t, k))} className="type-number min-h-13 touch-manipulation rounded-lg border-2 border-line-strong bg-surface text-2xl hover:border-ink active:bg-sunken">{k === "<" ? "⌫" : k}</button>
            ))}
          </div>
          {buying && wants.length > 1 && (
            <div role="group" aria-label="For whom is it?" className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="w-full text-sm font-bold">{wants.some((w) => w.note) ? "For whom is it?" : "Which one on your list is it?"}</span>
              {wants.map((w, i) => <Chip key={w.id} on={forWant === i} onTap={() => setForWant(i)}>{w.note || w.query}</Chip>)}
              <Chip on={forWant < 0} onTap={() => setForWant(-1)}>None of them</Chip>
            </div>
          )}
          {buying && wants.length === 1 && wants[0].note && <p className="mt-2 font-bold wrap-anywhere">For {wants[0].note}</p>}
          {!buying && !got && <><div role="group" aria-label="What else they said" className="mt-2 flex flex-wrap gap-1.5">
            <Chip on={mood === "firm"} onTap={() => setMood(mood === "firm" ? "" : "firm")}>They will not go lower</Chip>
            <Chip on={mood === "might"} onTap={() => setMood(mood === "might" ? "" : "might")}>Maybe lower</Chip>
            <Chip on={more} onTap={() => setMore(!more)}>Only if I buy more than one</Chip>
            {!writing && <Chip onTap={() => setWriting(true)}>A few words</Chip>}
          </div>
          {writing && (
            <label className="mt-2 block text-sm font-bold">
              A few words
              {/* Some browsers send what is typed away to check its spelling. */}
              <input value={words} onChange={(e) => setWords(e.target.value)} maxLength={MAX_WORDS} autoFocus={!note} autoComplete="off" spellCheck={false} className="mt-1 h-12 w-full rounded-lg border-2 border-line-strong bg-surface px-3 text-base font-normal" />
            </label>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-2">
            <Chip on={note?.said === "offer"} onTap={() => save("offer")}>They ask what I would pay</Chip>
            <Chip on={note?.said === "none"} onTap={() => save("none")}>They did not say</Chip>
            {onDelete && <Chip onTap={onDelete}>Delete it</Chip>}
          </div></>}
          <div className="sticky bottom-0 -mx-4 mt-2 border-t border-line bg-surface px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            {got ? <Button type="submit" size="lg" block>{cents === null ? "No amount" : `Got ${saidWords({ said: "number", cents })}`}</Button> : buying ? <Button type="submit" size="lg" block>{cents === null ? n > 1 ? `Bought ${n}, without a price` : "Bought, without a price" : `Bought${n > 1 ? ` ${n}` : ""} for ${saidWords({ said: "number", cents })}`}</Button> : (
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="lg" className="flex-1 basis-36 px-2!" disabled={cents === null}>{cents === null ? "Tap in the number" : `Save ${saidWords({ said: "number", cents })}`}</Button>
                {onBuy && <Button variant="secondary" size="lg" className="flex-1 basis-36 px-2!" onClick={() => bought()}>I bought it</Button>}
              </div>
            )}
          </div>
        </form>
      )}
    </dialog>
  );
}

/** `on` left out: it does something, and is not a switch. */
function Chip({ on, onTap, children }: { on?: boolean; onTap: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onTap} className={cx("min-h-11 flex-auto touch-manipulation rounded-lg border-2 px-2.5 text-sm leading-tight font-bold", on ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink")}>{children}</button>;
}
