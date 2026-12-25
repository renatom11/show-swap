"use client";
// "Take a number" on the page of a table and at a stop of the walk, and the number once somebody has one. Their call is on every page (./LineBar).
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NOT_TODAY } from "@/lib/away";
import { NO_HOLD, beforeWords, waitWords, type LineHere as Here, type MyNumber } from "@/lib/line/words";
import { Ring } from "../ring/Ask";
import { ask, show, tell, useLine } from "./kept";

export interface LineHereProps {
  who: number | null; slug: string; table: number; vendor: string; here: Here;
  /** What they may have come for, of what is in this case. */
  cards: { id: number; title: string }[];
  signIn: string;
  walk?: boolean;
}
const PLAIN = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";

export function LineHere({ who, slug, table, vendor, here, cards, signIn, walk }: LineHereProps) {
  const s = useLine(who), kept = s.kept?.slug === slug ? s.kept.numbers.find((n) => n.table === table) : undefined;
  const [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false), [had, setHad] = useState(false);
  // Taken on another phone, or this page is newer than what this one knows.
  const told = here.mine && `${here.mine.id}.${here.mine.state}.${here.mine.before}`, same = kept && `${kept.id}.${kept.state}.${kept.before}` === told;
  useEffect(() => { if (who && told && !same) void ask(who, slug); /* once for each answer of the server */ }, [who, slug, told]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = kept ?? (had ? undefined : here.mine ?? undefined);
  const send = async (id: number, say: "take" | "leave" | "card", card = 0) => { setBusy(true); const w = await tell(who!, slug, id, say, card); setWrong(w); setBusy(false); if (!w) setHad(true); };
  const trouble = wrong && <p role="alert" className="mt-2 leading-snug font-bold text-danger-text wrap-anywhere">{wrong}</p>;

  if (mine?.state === "waiting") return <Waiting who={who} n={mine} walk={walk} cards={cards} busy={busy} send={send} trouble={trouble} />;
  if (mine?.state === "called") return <p id="number" className="mb-4 flex flex-wrap items-center gap-x-4 text-lg font-bold">Number {mine.number}: it is your turn. <button type="button" className={PLAIN} onClick={() => show(mine.id)}>Show it</button></p>;
  if (!here.can) return null;
  const take = who ? <Button variant="secondary" disabled={busy} onClick={() => send(table, "take")}>{busy ? "One moment…" : "Take a number"}</Button> : <Button variant="secondary" href={signIn}>Sign in to take a number</Button>;
  if (walk && !here.used) {
    return (
      <div className="mt-2" data-line-here>
        {who && <button type="button" disabled={busy} onClick={() => send(table, "take")} className={PLAIN}>Too busy here? Take a number</button>}
        {trouble}
      </div>
    );
  }
  return (
    <section aria-label="Take a number" className={walk ? "mt-4 border-t border-line pt-4" : "mb-6 max-w-3xl rounded-xl border border-line bg-surface px-4 py-3"} data-line-here>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-48 leading-snug wrap-anywhere"><b>{here.word ? `${here.word}.` : here.used ? "They call numbers here." : "Too busy at the table?"}</b> Look around, and ShowSwap shows when it is your turn.</p>
        {take}
      </div>
      <p className="mt-1 text-sm text-muted">{NO_HOLD}</p>
      {trouble}
      <span className="sr-only">{vendor}</span>
    </section>
  );
}

function Waiting({ who, n, walk, cards, busy, send, trouble }: { who: number | null; n: MyNumber; walk?: boolean; cards: LineHereProps["cards"]; busy: boolean; send: (id: number, say: "leave" | "card", card?: number) => void; trouble: React.ReactNode }) {
  const chosen = cards.find((c) => c.id === n.card);
  const how = n.away === NOT_TODAY ? "Nobody is at the table today. You keep your place, in case they come." : n.away ? `Nobody is at the table until about ${n.away}. You keep your place.`
    : n.quiet ? `Nobody was called for ${n.quiet} minutes. They may not be looking at their phone: walk over and look, or give the number up.`
    : n.before === 0 ? "Stay close to the table." : waitWords(n) || (n.untried ? "They have not called anybody yet. We tell you if nobody does." : "");
  return (
    <section id="number" aria-label="Your number" className={walk ? "mt-4 border-t border-line pt-4" : "mb-6 max-w-3xl rounded-xl border-2 border-line-strong bg-surface px-4 py-3"} data-line-mine>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="felt min-w-20 shrink-0 rounded-lg px-3 py-2 text-center"><span className="block text-sm leading-none font-bold">Number</span><span className="type-number mt-1 block text-5xl leading-none">{n.number}</span></p>
        <div className="min-w-0 flex-1 basis-40" role="status">
          <p className="type-title text-xl">{beforeWords(n.before)}</p>
          {how && <p className="leading-snug">{how}</p>}
        </div>
      </div>
      <p className="mt-3 leading-snug">{n.before > 0 && (walk ? "Go on to the next stop meanwhile. " : "Go on looking around. ")}Your turn shows on every page here. {NO_HOLD}</p>
      {who !== null && <Ring who={who} why="line" className="mt-3" />}
      {cards.length > 0 && (chosen
        ? <p className="mt-2 leading-snug wrap-anywhere">They see that number {n.number} comes for <b>{chosen.title}</b>. <button type="button" disabled={busy} className={PLAIN} onClick={() => send(n.id, "card", 0)}>Don’t say</button></p>
        : (
          <details className="mt-1">
            <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">Say what you come for</summary>
            <p className="leading-snug">They see the card with your number, never your name.</p>
            <ul className="mt-2 flex flex-wrap gap-2 pb-1">{cards.map((c) => <li key={c.id} className="min-w-0"><button type="button" disabled={busy} onClick={() => send(n.id, "card", c.id)} className="min-h-11 rounded-lg border-2 border-line-strong px-3 py-1.5 text-left font-bold wrap-anywhere hover:border-ink">{c.title}</button></li>)}</ul>
          </details>
        ))}
      <button type="button" disabled={busy} onClick={() => send(n.id, "leave")} className={PLAIN}>Give the number up</button>
      {trouble}
    </section>
  );
}
