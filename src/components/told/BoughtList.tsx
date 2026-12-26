"use client";
// The purchases of a show, on top of "My money and prices": how many, what they came to, for whom, and what is still missing for each of them.
// The amounts are out of the book on this phone. Copying is the only way any of it leaves here, and that is the owner's own tap.
import { useState } from "react";
import { aloud } from "@/components/aloud";
import { BoothTag } from "@/components/BoothTag";
import { Button, Input, Textarea } from "@/components/ui";
import { beenAt, bring, copiedNow, countBought, setStack, stackName, gotFor, LEFT_WORDS, leftSays, listText, paidWords, parseMoney, saidWords, shown, stillWanted, sumOf, typedFrom, writePaid, type Book, type Buy, type Stack, type Wanted } from "@/lib/told/told";
import { writeGot } from "./Got";
import { changeTold } from "./kept";
import { SMALL_LINK } from "@/components/told/ToldRow";
import { AddBought } from "./AddBought";
import { takeBack } from "./Bought";
import type { Whose } from "./useAsk";

type Row = Omit<Buy, "key">;
/** A list of what is missing that is longer than this waits behind a tap. */
const SHOWN = 8;

export function BoughtList({ who, slug, show, book, wants, heard, phase }: Pick<Whose, "who" | "slug" | "show"> & { phase: "upcoming" | "live" | "past"; book: Book; wants: readonly Wanted[]; heard: readonly Row[] | null }) {
  // Taken back here a moment ago: the page was drawn before that.
  const [gone, setGone] = useState<readonly string[]>([]), [copied, setCopied] = useState<"" | "yes" | "no">("");
  const rows: Row[] = [...book.bought, ...(heard ?? []).filter((h) => !gone.includes(h.b) && !book.bought.some((x) => x.b === h.b))].sort((a, b) => b.at - a.at);
  const left = heard ? stillWanted(wants, book, heard.map((h) => h.b)) : wants;
  // What they brought has its place from the start. After the show nobody is asked for it any more.
  if (!rows.length && phase === "past" && !book.brought && !book.into.length && !book.stacks.length) return null;
  const whoms = [...new Set([...rows.map((r) => r.whom), ...left.map((w) => w.note)])].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b)), named = whoms.some(Boolean);
  const been = beenAt(book, rows), text = () => listText(rows, left, been, book.stacks), missing = rows.filter((r) => !r.cents).length;
  // After signing out this phone has no book of the show, and one that is begun here says which show it is.
  const change = (f: (b: Book) => Book) => changeTold(who, slug, (b) => f({ ...b, show: show.name, tz: show.timezone, ends: show.ends_on }));
  const keep = () => change(copiedNow);
  const said = paidWords(book, countBought(rows)), open = phase === "live" ? [slug] : [];
  const money = <Amount key={book.brought} label="Money I brought" optional cents={book.brought} onSave={(c) => change((b) => bring(b, c))} />;
  const into = book.into.length + book.stacks.length > 0 && <ul className="mt-3 border-t border-line pt-3 text-sm">{book.stacks.map((s) => <Together key={s.at} stack={s} onGot={(c) => change((b) => setStack(b, s.at, c))} />)}{book.into.map((x) => <li key={x.b} className="wrap-anywhere">Bought at another show and sold here: {x.name}, <span translate="no">{saidWords({ said: "number", cents: x.cents })}</span></li>)}</ul>;
  if (!rows.length && !book.stacks.length) return <section aria-label="My money" className="rounded-xl border-2 border-line-strong bg-surface px-4 py-3" data-money>{said && <p className="text-lg font-bold" translate="no" data-bought-sum>{said}</p>}{money}{into}</section>;
  const copy = async () => { try { await navigator.clipboard.writeText(text()); setCopied("yes"); keep(); aloud("Copied."); } catch { setCopied("no"); } };
  return (
    <section aria-labelledby="bought-title" className="rounded-xl border-2 border-line-strong bg-surface px-4 py-3" data-bought>
      <h2 id="bought-title" className="type-title text-xl">{rows.length ? "Bought" : "Sold"}</h2>
      <p className="text-lg font-bold" translate="no" data-bought-sum>{said}</p>
      {!book.brought && missing > 0 && missing < rows.length && <p className="text-sm text-muted">{missing} of them without a price.</p>}
      {money}
      {into}
      {rows.length > 0 && whoms.map((w) => {
        const have = rows.filter((r) => r.whom === w), not = left.filter((x) => x.note === w).map((x) => ({ x, ...leftSays(x, been) }));
        const list = LEFT_WORDS.flatMap((say) => {
          const of = not.filter((n) => n.say === say);
          return of.length ? [<div key={say} className="mt-1" data-left={say}><p className="font-bold">{say}</p><ul className="list-disc pl-5">{of.map(({ x, booths }) => <li key={x.id} className="wrap-anywhere">{x.query}{x.copies > 1 && ` (${x.copies})`}{booths && <span className="text-muted">, booth {booths}</span>}</li>)}</ul></div>] : [];
        });
        return (
          <section key={w} aria-label={w || (named ? "Without a name" : "Bought")} className="mt-3 border-t border-line pt-3" data-bought-for={w}>
            {named && <h3 className="type-title flex flex-wrap items-baseline justify-between gap-x-3 text-lg"><span className="min-w-0 wrap-anywhere">{w || "Without a name"}</span>{sumOf(have) && <span className="text-base" translate="no" data-paid-for>{sumOf(have)}</span>}</h3>}
            <ul className="divide-y divide-line">{have.map((r) => <Bought key={r.b} row={r} known={heard?.find((h) => h.b === r.b)?.card ?? (heard?.some((h) => h.b === r.b) ? null : undefined)} who={who} slug={slug} onPaid={(c) => change((b) => writePaid(b, r, c))} onGot={(at, c) => writeGot(who, { tap: r.b, slug }, at, c, open)} here={book.bought.some((x) => x.b === r.b)} onGone={() => setGone((g) => [...g, r.b])} />)}</ul>
            {not.length > 0 && (
              <div className="mt-2 text-sm" data-still-left>
                {not.length > SHOWN ? <details><summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">Still looking for: {not.length}</summary>{list}</details> : list}
              </div>
            )}
          </section>
        );
      })}
      {left.some((w) => w.is === "none") && <p className="mt-3 text-sm text-muted">“Not listed here” is about what the tables list. One can lie there all the same.</p>}
      <div className="mt-3 border-t border-line pt-3">
        <Button variant="secondary" onClick={() => void copy()}>Copy the list</Button>
        <p className="mt-1 text-sm text-muted" role="status">{copied === "yes" ? "Copied. Paste it into a spreadsheet or a message." : copied === "no" ? "This phone would not copy it. Hold the text below, and copy it yourself." : "For a spreadsheet: card, condition, seller, booth, paid, customer, sold for."}</p>
        {copied === "no" && <Textarea aria-label="The list" readOnly rows={6} value={text()} onCopy={keep} onFocus={(e) => e.target.select()} className="mt-2" />}
      </div>
    </section>
  );
}

/** What one table took in one go on the round, for one amount. */
function Together({ stack: s, onGot }: { stack: Stack; onGot: (cents: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="wrap-anywhere" data-stack>
      <p>{s.n > 1 ? "Sold together" : "Sold"}: <b>{stackName(s, 6)}</b>{s.cents > 0 && <>, got <b translate="no">{saidWords({ said: "number", cents: s.cents })}</b></>}</p>
      {open ? <Amount label={s.n > 1 ? `What you got for all ${s.n}` : "What you got"} cents={s.cents} onSave={(c) => { onGot(c); setOpen(false); }} />
        : <button type="button" onClick={() => setOpen(true)} className={SMALL_LINK}>{s.cents ? "Change what you got" : "Write down what you got"}<span className="sr-only"> for {stackName(s)}</span></button>}
    </li>
  );
}
function Bought({ row: r, who, slug, known, here, onPaid, onGot, onGone }: { row: Row; known?: number | null; who: number; slug: string; onPaid: (cents: number) => void; onGot: (at: number, cents: number) => void; /** This phone has it, and so what was paid. */ here: boolean; onGone: () => void }) {
  const [open, setOpen] = useState(false), [sale, setSale] = useState(0), got = gotFor(r);
  return (
    <li className="py-2" data-bought-row={r.id}>
      <p className="flex flex-wrap items-baseline gap-x-3"><b className="min-w-0 flex-1 basis-40 wrap-anywhere">{r.n && `${r.n} `}{r.name}</b><span translate="no" className="type-number text-lg">{got > 0 ? [r.cents && `Paid ${saidWords({ said: "number", cents: r.cents })}`, `Got ${saidWords({ said: "number", cents: got })}`].filter(Boolean).join(" · ") : r.cents ? saidWords({ said: "number", cents: r.cents }) : ""}</span></p>
      <p className="text-sm text-muted wrap-anywhere">{[r.line, r.label].filter(Boolean).join(" · ")}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm"><BoothTag booth={r.booth} /><span className="min-w-0 wrap-anywhere">{r.vendor}</span></p>
      {!here && <p className="text-sm">What you paid is not on this phone.</p>}
      {open && <Amount label="What you paid" cents={r.cents} onSave={(c) => { onPaid(c); setOpen(false); }} />}
      {r.sold?.map((s) => sale === s.at && <Amount key={s.at} label={s.n > 1 ? `What you got for ${s.n}` : "What you got"} cents={s.cents} onSave={(c) => { onGot(s.at, c); setSale(0); }} />)}
      <p className="flex flex-wrap gap-x-5 text-sm">
        <AddBought who={who} slug={slug} it={r} known={known} />
        {!open && <button type="button" onClick={() => setOpen(true)} className={SMALL_LINK}>{r.cents ? r.sold ? "Change what you paid" : "Change the amount" : "Write down what you paid"}<span className="sr-only"> for {r.name}</span></button>}
        {r.sold?.map((s) => sale !== s.at && <button key={s.at} type="button" onClick={() => setSale(s.at)} className={SMALL_LINK}>{s.cents ? "Change what you got" : "Write down what you got"}<span className="sr-only"> for {r.name}</span></button>)}
        <button type="button" onClick={() => { onGone(); takeBack(who, slug, r); }} className={SMALL_LINK}>I did not buy it<span className="sr-only">: {r.name}</span></button>
      </p>
    </li>
  );
}

function Amount({ label, optional, cents, onSave }: { label: string; optional?: boolean; cents: number; onSave: (cents: number) => void }) {
  const [typed, setTyped] = useState(cents ? shown(typedFrom(cents)) : ""), value = parseMoney(typed);
  const wrong = typed.trim() !== "" && value === null, same = (value ?? 0) === cents;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!wrong) onSave(value ?? 0); }} className="mt-2 flex flex-wrap items-end gap-2">
      <Input label={label} optional={optional} value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="decimal" autoComplete="off" spellCheck={false} placeholder="1,500" error={wrong && "A number, like 1,500"} className="min-w-32 flex-1" />
      {!same && <Button type="submit" variant="secondary" disabled={wrong}>Save</Button>}
    </form>
  );
}
