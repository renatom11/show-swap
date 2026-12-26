"use client";
// "Take a number" on the page of a table and at a stop of the walk, and the number once somebody has one. Their call is on every page (./LineBar).
import { useEffect, useState } from "react";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { Button } from "@/components/ui/Button";
import { NO_HOLD, lastWords, numberSays, type LineHere as Here, type MyNumber } from "@/lib/line/words";
import { Ring } from "../ring/Ask";
import { aloud } from "../aloud";
import { Unheard } from "./Unheard";
import { ask, mineAt, show, tell, useLine } from "./kept";

export interface LineHereProps {
  who: number | null; slug: string; table: number; vendor: string; here: Here;
  /** What they may have come for, of what is in this case. */
  cards: { id: number; title: string }[];
  signIn: string;
  walk?: boolean;
}
const BUSY = "Busy? Take a number";
const PLAIN = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";

export function LineHere({ who, slug, table, vendor, here, cards, signIn, walk }: LineHereProps) {
  const s = useLine(who), kept = s.kept?.slug === slug ? s.kept.numbers.find((n) => n.table === table) : undefined;
  const [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false), [had, setHad] = useState(false);
  // Taken on another phone, or this page is newer than what this one knows.
  const told = here.mine && `${here.mine.id}.${here.mine.state}.${here.mine.before}`, same = kept && `${kept.id}.${kept.state}.${kept.before}` === told;
  useEffect(() => { if (who && told && !same) void ask(who, slug); /* once for each answer of the server */ }, [who, slug, told]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = kept ?? (had ? undefined : here.mine ?? undefined);
  const send = async (id: number, say: "take" | "leave" | "card" | "back", card = 0) => {
    setBusy(true);
    const w = await tell(who!, slug, id, say, card), now = mineAt(table);
    setWrong(w);
    setBusy(false);
    if (w) return aloud("");
    setHad(true);
    if (say === "leave") aloud(`You gave number ${mine?.number ?? ""} up. You can undo that.`, "number-given");
    else if (say === "card") aloud(card ? "They see what you come for." : "They don’t see what you come for.");
    else if (now) aloud(`You have number ${now.number}${say === "back" ? " again" : ""}. ${numberSays(now).how}.`, "number");
  };
  const trouble = wrong && <p role="alert" className="mt-2 leading-snug font-bold text-danger-text wrap-anywhere">{wrong}</p>;

  if (mine?.state === "waiting") return <Waiting who={who} n={mine} walk={walk} cards={cards} busy={busy} send={send} trouble={trouble} />;
  if (mine?.state === "called") return <p id="number" className="mb-4 flex flex-wrap items-center gap-x-4 text-lg"><span className="wrap-anywhere"><b>{numberSays(mine).how}.</b> {numberSays(mine).now}</span> <button type="button" className={PLAIN} onClick={() => show(mine.id)}>Show it</button></p>;
  const gave = s.gave && s.gave.slug === slug && s.gave.table === table && !s.gave.strip ? s.gave : null;
  const undo = gave && <p id="number-given" className={cx("flex flex-wrap items-center gap-x-4", walk && "mt-2")} data-line-given><span>You gave number {gave.number} up.</span><button type="button" disabled={busy} onClick={() => send(gave.id, "back")} className={PLAIN}>Undo</button></p>;
  if (!here.can) return undo || here.ended ? <>{undo}{here.ended && <p className={walk ? "mt-2 leading-snug" : "flex min-h-11 items-center leading-snug"} data-no-numbers>{here.last === undefined ? "No numbers here now. Walk up and ask." : lastWords(here.last, here.served)}</p>}</> : null;
  const take = who ? <Button variant="secondary" disabled={busy} onClick={() => send(table, "take")}>{busy ? "One moment…" : "Take a number"}</Button> : <Button variant="secondary" href={signIn}>Sign in to take a number</Button>;
  // How many wait is said to everybody. The button is in sight only where the table itself calls numbers.
  if (!here.used) {
    return (
      <div className={walk ? "mt-2" : "min-w-0"} data-line-here>
        {undo}
        <p className="leading-snug">{who ? <button type="button" disabled={busy} onClick={() => send(table, "take")} className={PLAIN}>{busy ? "One moment…" : walk ? "Too busy here? Take a number" : BUSY}</button> : !walk && (here.word ? <>Busy? {here.word}. <Link href={signIn} className={`${PLAIN} inline-flex items-center`}>Sign in to take a number</Link> or ask at the table for one.</> : <Link href={signIn} className={`${PLAIN} inline-flex items-center`}>{BUSY}</Link>)}{who && here.word && `. ${here.word}.`}</p>
        {trouble}
      </div>
    );
  }
  return (
    <section aria-label="Take a number" className={walk ? "mt-4 border-t border-line pt-4" : "mb-6 max-w-3xl rounded-xl border border-line bg-surface px-4 py-3"} data-line-here>
      {undo}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-48 leading-snug wrap-anywhere"><b>{here.word ? `${here.word}.` : "They call numbers here."}</b> Look around, and ShowSwap shows when it is your turn.</p>
        {take}
        {!who && here.word && <p className="basis-full">Or ask at the table for one.</p>}
      </div>
      <p className="mt-1 text-sm text-muted">{NO_HOLD}</p>
      {trouble}
      <span className="sr-only">{vendor}</span>
    </section>
  );
}

function Waiting({ who, n, walk, cards, busy, send, trouble }: { who: number | null; n: MyNumber; walk?: boolean; cards: LineHereProps["cards"]; busy: boolean; send: (id: number, say: "leave" | "card", card?: number) => void; trouble: React.ReactNode }) {
  const chosen = cards.find((c) => c.id === n.card);
  const says = numberSays(n);
  return (
    <section id="number" aria-label="Your number" className={walk ? "mt-4 border-t border-line pt-4" : "mb-6 w-full max-w-3xl rounded-xl border-2 border-line-strong bg-surface px-4 py-3"} data-line-mine>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="felt min-w-20 shrink-0 rounded-lg px-3 py-2 text-center"><span className="block text-sm leading-none font-bold">Number</span><span className="type-number mt-1 block text-5xl leading-none">{n.number}</span></p>
        <div className="min-w-0 flex-1 basis-40" role="status">
          <p className="type-title text-xl">{says.how}</p>
          <p className="leading-snug">{says.now}</p>
          {says.more && <p className="leading-snug text-muted">{says.more}</p>}
        </div>
      </div>
      {who !== null && <Unheard who={who} n={n} />}
      {cards.length > 0 && (chosen
        ? <p className="mt-2 leading-snug wrap-anywhere">They see that number {n.number} comes for <b>{chosen.title}</b>. <button type="button" disabled={busy} className={PLAIN} onClick={() => send(n.id, "card", 0)}>Don’t say</button></p>
        : (
          <details className="mt-1">
            <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">Say what you come for</summary>
            <p className="leading-snug">They see the card with your number, never your name.</p>
            <ul className="mt-2 flex flex-wrap gap-2 pb-1">{cards.map((c) => <li key={c.id} className="min-w-0"><button type="button" disabled={busy} onClick={() => send(n.id, "card", c.id)} className="min-h-11 rounded-lg border-2 border-line-strong px-3 py-1.5 text-left font-bold wrap-anywhere hover:border-ink">{c.title}</button></li>)}</ul>
          </details>
        ))}
      <details className="mt-1" data-line-how>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">How it works</summary>
        <p className="leading-snug">Leave a page of ShowSwap open: within a minute your turn shows on it by itself, and a screen reader says it. If the line stands still for a long time, we tell you. {walk && n.before > 0 && "You can go on to the next stop meanwhile. "}{NO_HOLD}</p>
        {who !== null && <Ring who={who} why="line" className="mt-3 pb-1" />}
      </details>
      <button type="button" disabled={busy} onClick={() => send(n.id, "leave")} className={PLAIN}>Give the number up</button>
      {trouble}
    </section>
  );
}
