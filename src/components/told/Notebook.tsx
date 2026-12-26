"use client";
// "My money and prices": every number of a show that is on this phone, and the one thing to do next. What became of the copies comes from the
// copy of the show that the phone has anyway (src/components/pocket), so this page asks the server nothing and works without signal.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BoothTag } from "@/components/BoothTag";
import { plural } from "@/components/format";
import { onSaved, readMine, readShow, type Copy as Saved } from "@/components/pocket/store";
import { Button, EmptyState } from "@/components/ui";
import { labels, wayBack } from "@/lib/best/round";
import { spanText } from "@/lib/hours";
import type { FloorMap } from "@/lib/floormap";
import type { PocketMine } from "@/lib/pocket/format";
import type { MarketValueData } from "@/components/MarketValue";
import { soldOnEbay } from "@/lib/pricing/types";
import { NO_SHAPE, copyOf } from "@/lib/told/from";
import { cardsOf, forCard, heard, nextStep, notAsked, pick, rowsOf, saidWords, setDone, type Asked, type Book, type Buy, type Copy, type Note, type Step, type Wanted } from "@/lib/told/told";
import { forgetSales } from "@/components/sell/useSell";
import { changeTold, forgetShow, useNow, useTold } from "./kept";
import { SMALL_LINK, ToldRow } from "@/components/told/ToldRow";
import { BoughtList } from "./BoughtList";
import { MarketLine } from "./MarketLine";
import { useAsk, type Ask, type PadPart, type Whose } from "./useAsk";

export interface NotebookProps extends Whose {
  phase: "upcoming" | "live" | "past";
  /** When the doors close today, in ms. */
  closes: number | null;
  /** Tables that are their own, or where they help. */
  not: readonly number[];
  /** What is left on their want list, and what the account knows they bought: on another phone too, without an amount. Null: `left` counts every purchase already. */
  left: readonly Wanted[];
  heard: readonly Omit<Buy, "key">[] | null;
  pad?: PadPart;
}
const HERE_MS = 45 * 60_000;
/** A PSA 9 and a raw copy are two things, and have a heading each. */
const titleOf = (n: Note) => `${n.name}${n.key.endsWith("#slab") ? ", in a slab" : ""}`;

/** The copies of the cards in the book, out of the saved copy of the show. */
function useCopies(slug: string, book: Book, live: boolean) {
  const [saved, setSaved] = useState<Saved | null>(null), [mine, setMine] = useState<PocketMine | null>(null);
  useEffect(() => {
    if (!live) return;
    let gone = false;
    const load = () => void Promise.all([readShow(slug), readMine(slug)]).then(([s, m]) => { if (!gone) { setSaved(s); setMine(m); } });
    load();
    const stop = onSaved(load);
    return () => { gone = true; stop(); };
  }, [slug, live]);
  const names = [...new Set(book.notes.map((n) => n.name.toLowerCase()[0] ?? ""))].sort().join("");
  const copies = useMemo(() => {
    if (!saved) return null;
    const held = new Set(mine?.holds.filter((h) => h.confirmed).map((h) => h.show_card_id));
    // Reading what is printed on every card takes a moment: the same first letter first.
    return saved.show.cards.filter((c) => names.includes(c.name.toLowerCase()[0] ?? " ")).map((c) => ({ ...copyOf(c, held.has(c.show_card_id)), value: c.value }));
  }, [saved, mine, names]);
  return { copies, map: saved?.show.map ?? null, start: mine?.start?.kind === "booth" ? mine.start.label : null, savedAt: saved?.savedAt ?? 0 };
}

export function Notebook({ phase, closes, not, left: wants, heard: known, pad, ...whose }: NotebookProps) {
  const { who, slug } = whose, book = useTold(who, slug), now = useNow(), ask = useAsk({ added: Object.fromEntries((known ?? []).map((k) => [k.b, k.card ?? null])), ...whose }, pad), live = phase === "live";
  const { copies, map, start, savedAt } = useCopies(slug, book, live);
  const base = `/shows/${slug}`;
  const of = (key: string) => copies && copies.filter((c) => c.key === key);
  const last = book.notes[0];
  // Where they were last told something, when that was not long ago.
  const from = (last && map && now - last.at < HERE_MS && labels(map, last.booth)[0]) || start;
  const left = closes !== null && now ? Math.max(0, Math.round((closes - now) / 60_000)) : null;
  const next = live && now > 0 ? nextStep(book, of, { now, left, not }) : null;
  const change = (f: (b: Book) => Book) => changeTold(who, slug, f);
  const bought = <BoughtList who={who} slug={slug} show={whose.show} book={book} wants={wants} heard={known} phase={phase} />;
  const none = !book.notes.length && !book.bought.length && !book.stacks.length && !known?.length, stay = <Stay whose={whose} buys={Boolean(known?.length || (who && book.bought.length))} />;
  if (!book.notes.length && !none) return <div className="space-y-6" data-told-book>{bought}{stay}</div>;
  if (none) {
    return (
      <div className="space-y-6">
        {bought}
        <EmptyState title="Nothing written down" action={live && <Button href={`${base}/walk`}>My walk</Button>}>
          Vendors never set a price on ShowSwap: you go to the table and ask. {phase === "past" ? "What you write down at a show is kept here." : "When they have told you, tap “They told me a price, or I bought it” on the card’s page or on your walk, and it is here when you decide."}
        </EmptyState>
        {ask.ui}
        {(book.brought > 0 || book.into.length > 0) && stay}
      </div>
    );
  }
  return (
    <div className="space-y-6" data-told-book>
      {bought}
      {next && <NextStep key={next.key} at={next} book={book} map={map} from={from} left={left} now={now} base={base} ask={ask} />}
      {ask.ui}
      {cardsOf(book).map(({ key, notes }) => {
        const done = book.done.includes(key), first = notes[0], mine = of(key), there = live ? notAsked(notes, mine, key, not) : [], values = valuesOf(mine);
        return (
          <section key={key} aria-label={titleOf(first)} className="rounded-xl border border-line bg-surface px-4 pt-3 pb-1" data-told-group>
            <h2 className="type-title text-xl wrap-anywhere">{titleOf(first)}</h2>
            <p className="text-sm text-muted wrap-anywhere">{first.line}</p>
            <ul className="divide-y divide-line">
              {rowsOf(notes, live ? mine : null).map((r) => (
                <ToldRow key={r.note.n} row={r} now={now} tz={book.tz}>
                  {live && !done && (r.now === "there" || r.now === "held" || r.now === "yours" || r.now === "") && notes.length > 1 && (
                    <button type="button" aria-pressed={book.picks[key] === r.note.n} onClick={() => change((b) => pick(b, key, b.picks[key] === r.note.n ? null : r.note.n))} className={SMALL_LINK}>
                      {book.picks[key] === r.note.n ? "✓ You want to go back here" : <>Go back here<span className="sr-only">: {r.note.vendor}, {saidWords(r.note)}</span></>}
                    </button>
                  )}
                  {r.now !== "left" && <a href={`${base}/cards/${r.note.id}`} className={SMALL_LINK}>See the card</a>}
                  <button type="button" onClick={() => ask.open([r.note], r.note)} className={SMALL_LINK}>Change<span className="sr-only"> what {r.note.vendor} said</span></button>
                </ToldRow>
              ))}
            </ul>
            {values.map((v) => <MarketLine key={v.label} what={v.label === NO_SHAPE ? "" : ` for ${v.label}`} value={v.value} sales={soldOnEbay(`${first.name} ${first.line} ${v.label === NO_SHAPE ? "" : v.label}`.replace(/[·,#]/g, " ").replace(/\s+/g, " ").trim())} className="border-t border-line py-2 text-sm" />)}
            {there.length > 0 && !done && <p className="border-t border-line py-2 leading-snug wrap-anywhere">Not asked yet: {there.map((c) => `${c.booth || c.vendor} (${c.label})`).join(", ")}</p>}
            {live && <p className="border-t border-line"><button type="button" onClick={() => change((b) => setDone(b, key, !done))} className={SMALL_LINK}>{done ? "Look for it again" : "Done with this card"}</button></p>}
          </section>
        );
      })}
      {live && copies && now > 0 && <p className="text-sm text-muted">What is still in the case was checked {heard(Math.min(savedAt, now), now, book.tz)}.</p>}
      {stay}
    </div>
  );
}

/** What the market says of the copies here: one line for each grade or condition, since a PSA 9 is not a raw one. */
export function valuesOf(copies: readonly (Copy & { value: MarketValueData | null })[] | null) {
  const by = new Map<string, { label: string; value: MarketValueData }>();
  // A figure that somebody independent gave comes before one out of a vendor's file, and one with another number beside it before one without.
  const good = (v: MarketValueData) => (v.source === "import" ? 0 : v.apart ? 2 : 1);
  for (const { label, value } of copies ?? []) if (value && (!by.has(label) || good(value) > good(by.get(label)!.value))) by.set(label, { label, value });
  return [...by.values()].slice(0, 4);
}

function NextStep({ at, book, map, from, left, now, base, ask }: { at: { key: string; step: Step }; book: Book; map: FloorMap | null; from: string | null; left: number | null; now: number; base: string; ask: Ask }) {
  const { step, key } = at, { same } = forCard(book, key), card = same[0];
  const way = useMemo(() => {
    const to = (booth: string) => wayBack(map, from, booth), far = (w: ReturnType<typeof to>) => (w === "here" ? 0 : w?.paces ?? 1e6);
    if (step.kind === "back") return { way: to(step.row.booth), copy: null };
    if (step.kind !== "ask") return null;
    // The nearest of the tables they have not asked.
    const [first] = step.copies.map((copy) => ({ copy, way: to(copy.booth) })).sort((a, b) => far(a.way) - far(b.way));
    return first;
  }, [step, map, from]);
  const asked = (c: Pick<Copy, "id" | "label" | "v" | "vendor" | "booth">): Asked => ({ id: c.id, key, name: card.name, line: card.line, label: c.label, v: c.v, vendor: c.vendor, booth: c.booth });
  const lost = step.kind === "lost" ? step.row : step.kind === "ask" ? step.lost : null;
  const place = step.kind === "back" ? { booth: step.row.booth, vendor: step.row.note.vendor } : way?.copy ?? null;
  const spot = place && map && way?.way !== "here" ? labels(map, place.booth)[0] : undefined;
  const said = (n: Note) => `${saidWords(n)}, ${heard(n.at, now, book.tz)}`;
  const text: ReactNode = step.kind === "back" ? (
    <>
      <p>They told you {said(step.row.note)}.{step.again && " That is a while ago: ask again before you count on it."}{step.only && " No other table lists this card right now."}</p>
      {step.row.now === "held" && <p>It is on hold for somebody right now. Ask whether it comes free.</p>}
    </>
  ) : step.kind === "ask" ? <p>They have one too, {way!.copy!.label}, and you have not asked there.{step.copies.length > 1 && ` ${plural(step.copies.length - 1, "more table")} after that.`}</p>
    : step.kind === "choose" ? <p>{step.closing ? "There is little time for another table." : "You have asked every table that lists it."} Tap “Go back here” at the one you want.</p>
    : <p>No other table lists this card right now.</p>;
  const write = place && <Button variant={spot ? "secondary" : "primary"} size="lg" className="flex-1 basis-40 px-3! text-base!" onClick={() => ask.open([asked(step.kind === "back" ? { ...step.row.note, booth: place.booth } : way!.copy!)])}>They told me a price, or I bought it</Button>;
  return (
    <section aria-labelledby="told-next" className="rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case" data-told-next={step.kind}>
      <h2 id="told-next" className="text-sm font-bold text-muted">Before you decide</h2>
      <p className="font-bold wrap-anywhere">{titleOf(card)}</p>
      {place && <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1"><BoothTag booth={place.booth} size="lg" /><b className="min-w-0 flex-1 basis-32 text-lg leading-tight wrap-anywhere">{step.kind === "back" ? "Go back to " : "Go to "}{place.vendor}</b></p>}
      <div className="mt-2 space-y-1 leading-snug wrap-anywhere">
        {lost && <p className="font-bold">The one you wanted, at {lost.booth}, is {LOST[lost.now] ?? "gone"}.</p>}
        {text}
        {way?.way && (way.way === "here" ? <p>That is the table you were at last.</p> : <p>{way.way.paces !== null && <b>About {way.way.paces} steps from {from ? `booth ${from}` : "the entrance"}. </b>}{way.way.say}</p>)}
        {left !== null && left <= 60 && <p className="font-bold">{left > 0 ? `The doors close in ${spanText(left)}.` : "The doors are closed for today."}</p>}
      </div>
      {place && (
        <div className="mt-3 flex flex-wrap gap-2">
          {spot && <Button href={`${base}/map?booth=${encodeURIComponent(spot)}`} size="lg" className="flex-1 basis-40 px-3!">Show me the way</Button>}
          {write}
        </div>
      )}
    </section>
  );
}
const LOST: Partial<Record<string, string>> = { sold: "sold", traded: "traded", home: "not at the show now", left: "no longer in the case" };

/** Where it lives and for how long, and the way to be rid of it. */
function Stay({ whose, buys }: { whose: Whose; buys: boolean }) {
  const [sure, setSure] = useState(false);
  return (
    <section aria-label="Where this is kept" className="border-t border-line pt-4 text-sm leading-snug">
      <p>Only on this phone. No vendor ever sees it.{buys && " Copy the list tonight."}</p>
      <details>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">How long does it stay?</summary>
        <p className="pb-1 text-muted">It stays after the show, and after you sign out: then nobody sees it until you sign in here again. It goes when you clear it, or somebody else signs in here. Clearing your browser’s data loses it for good, and an iPhone may do that by itself when you haven’t opened ShowSwap for a week.</p>
        <p className="pb-1 text-muted">ShowSwap doesn’t have the amounts either.{buys && " That you bought a card is kept with your account, and no vendor sees that."}</p>
      </details>
      {sure ? (
        <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Clear everything?">
          <Button variant="danger" onClick={() => { forgetShow(whose.who, whose.slug); forgetSales(whose.who, whose.slug); }}>Clear them for good</Button>
          <Button variant="secondary" onClick={() => setSure(false)}>Keep them</Button>
        </div>
      ) : <button type="button" onClick={() => setSure(true)} className={SMALL_LINK}>Clear what I wrote down at this show</button>}
    </section>
  );
}
