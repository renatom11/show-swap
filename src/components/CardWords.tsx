import { wordsOn, type AtShow } from "@/lib/card-words";

/** "What do these words mean?": one small line until somebody taps it. */
export function CardWords({ card, at }: { card: Parameters<typeof wordsOn>[0]; at: AtShow }) {
  const words = wordsOn(card, at);
  if (!words.length) return null;
  return (
    <details className="group" data-words>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-sm font-bold underline decoration-2 underline-offset-4 [&::-webkit-details-marker]:hidden">What do these words mean?</summary>
      <dl className="space-y-2 rounded-xl border border-line bg-surface px-4 py-3 leading-snug">
        {words.map((w) => <div key={w.word}><dt className="inline font-bold">{w.word}: </dt><dd className="inline">{w.means}</dd></div>)}
      </dl>
    </details>
  );
}
