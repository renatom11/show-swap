"use client";
// "What are these cards?", once for a whole list: on the check page of the import, and for cards from before in My case. What the site takes from
// cards with the same name is shown as numbers, and a card nobody knows stays open until the vendor says.
import { useState } from "react";
import { cx } from "./cx";

export interface SportLine { key: string; label: string; /** "": nobody knows. */ sport: string }
const FOUR = ["Baseball", "Basketball", "Football", "Hockey"], MORE = ["Soccer", "Racing", "Boxing", "Wrestling", "Non-sport", "Pokemon", "Magic", "Yu-Gi-Oh!"];
const Tap = ({ busy, onTap, children }: { busy: boolean; onTap: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={() => { if (!busy) onTap(); }} className={cx("min-h-12 max-w-full rounded-lg border-2 border-line-strong px-4 py-2 text-left font-bold wrap-anywhere hover:border-ink", busy && "opacity-60")}>{children}</button>
);
/** "7 baseball · 1 hockey · 2 we don’t know". */
export function sportCount(lines: readonly SportLine[]): string {
  const by = new Map<string, number>();
  for (const l of lines) by.set(l.sport, (by.get(l.sport) ?? 0) + 1);
  const open = by.get("") ?? 0;
  by.delete("");
  return [...[...by].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${n} ${/^(?:Pokemon|Magic|Yu)/.test(s) ? s : s.toLowerCase()}`), ...(open ? [`${open} we don’t know`] : [])].join(" · ");
}

/** `onSay`: what they said, by key. It may say only some of them. */
export function SportAsk({ lines, busy, onSay }: { lines: readonly SportLine[]; busy: boolean; onSay: (said: Record<string, string>) => void }) {
  const [more, setMore] = useState(false), [walk, setWalk] = useState<{ at: number; said: Record<string, string> } | null>(null);
  const open = lines.filter((l) => !l.sport), seen = [...new Set(lines.map((l) => l.sport).filter(Boolean))].sort((a, b) => lines.filter((l) => l.sport === b).length - lines.filter((l) => l.sport === a).length);
  // Two sports are there already: then one tap is about the others alone, and makes no baseball player of Gretzky.
  const rest = seen.length > 1 && open.length > 0, about = rest ? open : lines, all = (sport: string) => onSay(Object.fromEntries(about.map((l) => [l.key, sport])));
  const first = [...seen, ...FOUR.filter((s) => !seen.includes(s))], word = (s: string) => (/^(?:Pokemon|Magic|Yu)/.test(s) ? s : s.toLowerCase());
  const next = (sport: string) => {
    const l = open[walk!.at], said = sport ? { ...walk!.said, [l.key]: sport } : walk!.said;
    if (walk!.at + 1 < open.length) setWalk({ at: walk!.at + 1, said }); else { setWalk(null); onSay(said); }
  };
  if (walk && open[walk.at]) return (
    <div>
      <p className="text-sm text-muted">{walk.at + 1} of {open.length}</p>
      <p className="mt-1 text-lg font-bold wrap-anywhere" role="status">{open[walk.at].label}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[...first, ...(more ? MORE.filter((s) => !seen.includes(s)) : [])].map((s) => <Tap key={s} busy={busy} onTap={() => next(s)}>{s}</Tap>)}
        {!more && <Tap busy={busy} onTap={() => setMore(true)}>Another</Tap>}
        <Tap busy={busy} onTap={() => next("")}>I don’t know</Tap>
      </div>
      <button type="button" onClick={() => { const { said } = walk; setWalk(null); if (Object.keys(said).length) onSay(said); }} className="mt-2 min-h-11 font-bold underline underline-offset-4">Stop here</button>
    </div>
  );
  return (
    <div>
      {seen.length > 0 && <p className="font-bold">{sportCount(lines)}</p>}
      <p className="mt-1 text-sm text-muted wrap-anywhere">{seen.length > 0 && "From cards with the same names. "}{open.length > 0 && `${seen.length ? "Not known: " : ""}${open.slice(0, 6).map((l) => l.label).join(", ")}${open.length > 6 ? ` and ${open.length - 6} more` : ""}.`}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {open.length === 0 && <Tap busy={busy} onTap={() => onSay({})}>That is right</Tap>}
        {(open.length > 0 || more) && (rest || seen.length === 1 ? seen.slice(0, 2) : FOUR).map((s) => <Tap key={s} busy={busy} onTap={() => all(s)}>{rest ? `The other ${open.length === 1 ? "one is" : `${open.length} are`} ${word(s)}` : lines.length === 1 ? s : `All ${word(s)}`}</Tap>)}
        {open.length > 0 && seen.length > 0 && <Tap busy={busy} onTap={() => setWalk({ at: 0, said: {} })}>Go through the {open.length === 1 ? "unsure one" : `${open.length} unsure ones`}</Tap>}
        {open.length > 1 && !seen.length && <Tap busy={busy} onTap={() => setWalk({ at: 0, said: {} })}>One by one</Tap>}
        {more ? [...FOUR, ...MORE].filter((s) => !seen.slice(0, 2).includes(s) && (seen.length > 0 || !FOUR.includes(s))).map((s) => <Tap key={s} busy={busy} onTap={() => all(s)}>{rest ? `The other ${open.length} are ${word(s)}` : `All ${word(s)}`}</Tap>)
          : <Tap busy={busy} onTap={() => setMore(true)}>Another sport or game</Tap>}
        {open.length > 0 && <Tap busy={busy} onTap={() => onSay({})}>{seen.length ? "Leave the rest open" : "Leave it"}</Tap>}
      </div>
    </div>
  );
}
