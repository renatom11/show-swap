"use client";
// A minute at a pretend table: a line, three replies, and why the one they chose works. It is gone when it is closed.
import { useEffect, useRef, useState } from "react";
import { WORDS, type WordKey } from "@/lib/say/coach";
import { deal, ENDINGS, fill, isEnd, type Round } from "@/lib/say/practice";
import { Button } from "../ui";

export interface PracticeProps { onDone: () => void }
interface At { round: Round; key: string; last: { say: string; why: string; word?: WordKey } | null }

/** The rounds since this page was opened, so that the next one is another. */
const seen: string[] = [];
const start = (): At => ({ round: deal(seen), key: "start", last: null });

export function Practice({ onDone }: PracticeProps) {
  const [at, setAt] = useState<At>(start);
  const top = useRef<HTMLDivElement>(null), replies = useRef<HTMLDivElement>(null);
  const { round, key, last } = at, now = round.scene.talk[key], over = isEnd(now), say = (line: string) => fill(line, round);
  // The button they tapped is gone: on to the next replies, while the live part above them is read out.
  useEffect(() => {
    top.current?.closest("dialog")?.scrollTo(0, 0);
    replies.current?.focus({ preventScroll: true });
  }, [at]);
  const again = () => { seen.push(round.scene.id); setAt(start()); };
  const words = [...(last?.word ? [last.word] : []), ...(!over && now.words ? now.words : [])];
  return (
    <div ref={top} className="flex flex-1 flex-col px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]" data-practice={round.scene.id} data-at={key}>
      <p className="text-sm leading-snug text-muted">The vendor, the cards and the money are all made up. You pay with buttons.</p>
      <div role="log" aria-live="polite" aria-atomic="true" aria-relevant="additions text" className="mt-3">
        {last ? (
          <div className="mb-3">
            <p className="leading-snug wrap-anywhere"><span className="text-muted">You: </span>“{say(last.say)}”</p>
            <p className="mt-1 leading-snug font-bold" data-why><span aria-hidden="true">✓ </span>{last.why}</p>
          </div>
        ) : <p className="mb-3 text-lg leading-snug">{say(round.scene.setup)}</p>}
        <div className="felt rounded-xl px-4 py-4">
          <p className="text-sm font-bold text-on-felt-muted">The pretend vendor<span className="sr-only"> says:</span></p>
          <p className="mt-1 text-[min(1.5rem,9.5vw)] leading-snug font-bold text-balance wrap-anywhere" data-they>“{say(now.they)}”</p>
        </div>
        {words.map((w) => <p key={w} className="mt-2 text-sm leading-snug" data-word><b className="inline-block first-letter:uppercase">{WORDS[w][0]}:</b> {WORDS[w][1]}</p>)}
        {over && (
          <div className="mt-5" data-ending={now.end}>
            <h3 className="type-title text-2xl">{ENDINGS[now.end][0]}</h3>
            <p className="mt-1 text-lg leading-snug">{ENDINGS[now.end][1]}</p>
          </div>
        )}
      </div>
      <div ref={replies} tabIndex={-1} role="group" aria-label={over ? "What next" : "Your reply"} className="mt-5 space-y-2.5 outline-none">
        {over ? (
          <>
            <Button size="lg" block onClick={again}>Try another one</Button>
            <Button size="lg" block variant="secondary" onClick={onDone}>Back to what to say</Button>
          </>
        ) : (
          <>
            <p className="text-sm font-bold text-muted">What do you say? All three are fine.</p>
            {now.replies.map(([text, why, to, word]) => (
              <button
                key={text} type="button" onClick={() => setAt({ round, key: to, last: { say: text, why, word } })}
                className="block min-h-14 w-full touch-manipulation rounded-xl border-2 border-line-strong bg-surface px-4 py-3 text-left text-lg leading-snug font-bold wrap-anywhere hover:border-ink"
              >“{say(text)}”</button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
