"use client";
// "Want to buy it?": somebody holds a card out. Below the search field of My case (src/app/my-shows/[slug]/CaseManager.tsx) and of somebody who
// helps at the table. One answer in one glance, "I bought it" or "Next card", and the stack so far. What is typed here is never counted as
// something a visitor asked for, and nobody is asked who offers it.
//
// "I bought it" is a line of the quick table (src/components/quick/box.ts): it is on this phone at once, goes to the server right away, and
// without signal as soon as there is some.
import { useEffect, useRef, useState } from "react";
import { missingByCodeAction, whoseSlabAction, type Elsewhere } from "@/app/my-shows/[slug]/scan/actions";
import { cx } from "@/components/cx";
import { ScanIcon } from "@/components/icons";
import { MarketQuotes } from "@/components/MarketQuotes";
import { MissingNote } from "@/components/missing/MissingNote";
import { onSaved, readShow, type Copy } from "@/components/pocket/store";
import { boughtAt, useQuickBox } from "@/components/quick/box";
import { isSent, type KeptLine } from "@/components/quick/kept";
import { SlabScan } from "@/components/quick/SlabScan";
import { Button } from "@/components/ui";
import { askQuery, type Asked } from "@/lib/offered/ask";
import { offerFromCopy } from "@/lib/offered/copy";
import { FEWEST } from "@/lib/offered/few";
import { NONE, isSaid, offerKey, readOffer, shapeWord, type OfferAnswer, type Shape } from "@/lib/offered/match";
import { FEW_EARLY, FEW_NOTE, likeWords, nextWords, ownWords, sumUp } from "@/lib/offered/words";
import { agoText } from "@/lib/pocket/find";
import { isEnough } from "@/lib/search/meaning";
import { properLabel } from "@/lib/search/label";
import type { MissingNotice } from "@/lib/scan/missing";
import { askedFor } from "@/lib/search/spoken";
import { conditionsFor, LINE_GRADERS, LINE_GRADES, LINE_MAX, isBought, lineHasPrice } from "@/lib/tables/line";

const DEBOUNCE_MS = 200, PATIENCE_MS = 1200;
/** Opened again after this long, the stack is another person's. */
const STACK_MS = 30 * 60_000;
const LINK = "inline-flex min-h-11 items-center text-left font-bold underline decoration-2 underline-offset-4";
const CHIP = "min-h-11 min-w-11 shrink-0 rounded-full border-2 border-line-strong bg-surface px-3 text-sm font-bold hover:border-ink";

export interface OfferProps {
  slug: string; who: number;
  /** The table, for the answer from the copy on this phone. */
  table: number;
  /** Tables of people the vendor has blocked, for the same. */
  skip: readonly number[];
  query: string; setQuery: (q: string) => void;
  /** The search field above. */
  field: string;
  onBought?: () => void;
  /** Where in the vendor's boxes an entry of the case lies. */
  box?: (showCardId: number) => string;
  /** The vendor's name, when somebody else stands at the table: they look, and do not buy. */
  helperOf?: string;
}
type Heard = { key: string; words: string; answer: OfferAnswer; /** When it came, for "checked 2 hours ago". */ now: string; /** From the copy on this phone: how old that is. */ saved: string };
/** What a card of the stack would be as a line. */
type Payload = { text: string; of?: number; grader?: string; grade?: string; condition?: string; cert?: string };
interface Seen { id: string; name: string; what: string; line: Payload; /** Of the line it became. */ key: string }

export function Offer({ slug, who, table, skip, query, setQuery, field, onBought, box = () => "", helperOf }: OfferProps) {
  const { state, buy: put, change } = useQuickBox(who, slug);
  const buy = (l: Payload) => { onBought?.(); return put?.(l) ?? ""; };
  const [picked, setPicked] = useState<{ words: string; of: number } | null>(null), [tapped, setTapped] = useState<Shape | null>(null);
  const [slab, setSlab] = useState<{ cert: string; grader: string } | null>(null), [scanning, setScanning] = useState(false);
  const [notices, setNotices] = useState<MissingNotice[]>([]), [listed, setListed] = useState<Elsewhere | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null), [lost, setLost] = useState("");
  const [seen, setSeen] = useState<Seen[]>([]), [since, setSince] = useState(() => Date.now() - STACK_MS);
  const copy = useRef<Copy | null>(null);
  useEffect(() => {
    const load = () => void readShow(slug).then((c) => { copy.current = c; });
    load();
    return onSaved(load);
  }, [slug]);

  // With the slab's number read, "charizard base 6" is a grade.
  const typed = askedFor(query).slice(0, LINE_MAX), short = slab && !readOffer(typed).shape.grade ? /^(.*\S)\s+(10|[1-9](?:\.5)?)$/.exec(typed) : null, text = short?.[1] ?? typed;
  const { words, shape: said } = readOffer(text), priced = lineHasPrice(typed);
  // The next card starts afresh, also when somebody only empties the field.
  if (!query.trim() && (tapped || picked)) { setTapped(null); setPicked(null); }
  const read = slab && !said.grade ? { grader: slab.grader, grade: short?.[2] ?? "", condition: slab.grader ? "" : said.condition } : said, shape = tapped ?? read;
  const of = picked && picked.words === words ? picked.of : 0, asking = isEnough(words) && !priced;
  const key = offerKey(words, of, shape), known = isSaid(shape);
  const { grader, grade, condition } = shape;

  const skipKey = skip.join(",");
  useEffect(() => {
    if (!asking) return;
    const stop = new AbortController(), ask: Asked = { text, of, shape: known ? { grader, grade, condition } : null };
    const tell = (answer: OfferAnswer, saved = "") => { if (!stop.signal.aborted) setHeard({ key, words, answer, now: new Date().toISOString(), saved }); };
    const fromCopy = () => {
      const have = copy.current;
      if (stop.signal.aborted) return;
      if (have && !helperOf) tell(offerFromCopy(have.show, table, ask, skipKey.split(",").map(Number)), agoText(Date.now() - have.savedAt));
      else setLost(key);
    };
    const patience = setTimeout(fromCopy, DEBOUNCE_MS + PATIENCE_MS);
    const start = setTimeout(async () => {
      try {
        const res = await fetch(`${helperOf ? `/shows/${slug}/live?of=help&` : `/my-shows/${slug}/who?`}${askQuery(ask)}`, { cache: "no-store", signal: stop.signal });
        const told = (await res.json()) as OfferAnswer;
        if (!res.ok || !("tables" in told)) throw new Error(String(res.status));
        tell(told); setLost("");
      } catch { fromCopy(); }
      clearTimeout(patience);
    }, DEBOUNCE_MS);
    return () => { stop.abort(); clearTimeout(patience); clearTimeout(start); };
  }, [asking, key, words, text, of, known, grader, grade, condition, slug, table, skipKey, helperOf]);

  const now = asking && heard && (heard.key === key || heard.words === words) ? heard : null, settled = now?.key === key;
  const a = now?.answer, card = a?.card ?? null;

  // The second half of a double tap lands on whatever has moved up to there.
  const last = useRef(0), calm = () => Date.now() - last.current > 600;
  const next = () => {
    last.current = Date.now();
    setQuery(""); setTapped(null); setPicked(null); setSlab(null); setNotices([]); setListed(null); setLost("");
    // In the tap itself, or a phone puts its keyboard away.
    document.getElementById(field)?.focus({ preventScroll: true });
  };
  const line = (): Payload => ({
    ...(card?.of ? { text: [card.name, card.line.replaceAll(" · ", " ")].filter(Boolean).join(" ").slice(0, LINE_MAX), of: card.of } : { text }),
    ...((known || slab) && shape), ...(slab && { cert: slab.cert }),
  });
  const keep = (bought: boolean) => {
    if (!card) return;
    const l = line(), one: Seen = { id: `${Date.now()}`, name: card.of ? card.name : properLabel(card.name), what: [card.line, shapeWord(shape)].filter(Boolean).join(" · "), line: l, key: bought ? buy(l) : "" };
    setSeen((all) => [...all, one]);
    next();
  };
  const scanned = (cert: string, by: string) => {
    setSlab({ cert, grader: by }); setScanning(false); setNotices([]); setListed(null);
    void missingByCodeAction(cert, by).then(setNotices, () => {});
    // Another table lists this very slab: then it is known which card it is.
    void whoseSlabAction(slug, cert).then(([t]) => { if (t) { setListed(t); setQuery(t.name); } }, () => {});
    setTimeout(() => document.getElementById(field)?.focus(), 50);
  };

  // What was bought is on the phone, so it is still here after the page was opened again.
  const lines = new Map(state.lines.filter((l) => isBought(l) && !l.gone).map((l) => [l.key, l])), mine = new Set(seen.map((s) => s.key));
  const stack: Seen[] = [...[...lines.values()].filter((l) => !mine.has(l.key) && boughtAt(l.key) > since).map((l): Seen => ({ id: l.key, name: l.of ? l.text : properLabel(readOffer(l.text).words), what: shapeWord({ grader: "", grade: "", condition: "", ...l }), line: l, key: l.key })), ...seen].reverse();
  const bought = stack.filter((s) => lines.has(s.key)).length;

  return (
    <div data-offer>
      {!query.trim() && !scanning && !slab && (
        <div className="mt-3">
          <p className="mb-3">{stack.length ? "And the next one?" : "Type the card they hold out: “charizard base psa 6” is enough."}</p>
          {!helperOf && <Button variant="secondary" onClick={() => { if (calm()) setScanning(true); }}><ScanIcon className="size-5" />Scan a slab</Button>}
        </div>
      )}
      {scanning && <div className="mt-3"><SlabScan onSlab={scanned} /><Button variant="ghost" onClick={() => setScanning(false)}>Close the camera</Button></div>}
      {slab && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 rounded-lg bg-sunken px-3 py-1 font-bold wrap-anywhere" data-cert>
          <span className="min-w-0 flex-1 basis-40">{slab.grader || "Slab"} {slab.cert}{!words && ". Which card is it?"}{listed && <span className="block font-normal">{listed.vendor}{listed.booth && `, booth ${listed.booth},`} lists a slab with this number.</span>}</span>
          <button type="button" className={LINK} onClick={() => { setSlab(null); setNotices([]); setListed(null); }}>Not this slab</button>
        </p>
      )}
      {notices.map((n) => <MissingNote key={n.id} notice={n} forCase={slug} checkLabel={!slab?.grader} className="mt-3" />)}
      {priced && <p role="alert" className="mt-3 font-bold">Leave out the price. You agree on it with them.</p>}

      <div aria-live="polite" className={cx(now && !settled && "opacity-60")}>
        {asking && !a && (lost === key
          ? <p className="mt-3">{helperOf ? "This needs signal. Try again in a moment." : "No signal, and this show is not saved on this phone. You can still buy it: it goes into your case later."}</p>
          : <p className="mt-3 min-h-11 text-muted">Looking through the cases…</p>)}
        {asking && !a && lost === key && !helperOf && !notices.length && <Button className="mt-3" onClick={() => { const l: Payload = { text, ...((known || slab) && shape), ...(slab && { cert: slab.cert }) }, one: Seen = { id: `${Date.now()}`, name: properLabel(words), what: shapeWord(shape), line: l, key: buy(l) }; setSeen((all) => [...all, one]); next(); }}>I bought it</Button>}
        {a && a.meant !== "" && <p className="mt-3 leading-snug">Nobody has “{words}”. This is for <b>{properLabel(a.meant)}</b>.</p>}
        {a && a.picks.length > 0 && (
          <section aria-label="Which one is it?" className="mt-3">
            <h3 className="type-title mb-2 text-lg">Which one is it?</h3>
            <ul className="divide-y divide-line rounded-xl border-2 border-line-strong bg-surface">
              {a.picks.map((p) => (
                <li key={p.of}><button type="button" onClick={() => setPicked({ words, of: p.of })} className="block min-h-12 w-full px-3 py-2 text-left leading-snug wrap-anywhere hover:bg-sunken"><b>{p.name}</b>{p.line && <span className="block text-sm text-muted">{p.line}</span>}</button></li>
              ))}
              <li><button type="button" onClick={() => setPicked({ words, of: NONE })} className="block min-h-12 w-full px-3 py-2 text-left font-bold underline underline-offset-4 hover:bg-sunken">None of these</button></li>
            </ul>
            {a.more && <p className="mt-2 text-muted">There are more. Type a set or a number too.</p>}
          </section>
        )}
        {a && card && (
          <section aria-label="The card they offer" className="mt-3 rounded-xl border-2 border-line-strong bg-surface px-3 py-3 md:px-4" data-answer>
            <div className="flex flex-wrap items-start justify-between gap-x-4">
              <p className="min-w-0 flex-1 basis-48 leading-snug wrap-anywhere"><b>{card.of ? card.name : properLabel(card.name)}</b>{card.line && <span className="block text-sm text-muted">{card.line}</span>}</p>
              {card.of > 0 ? <button type="button" className={cx(LINK, "text-sm")} onClick={() => setPicked({ words, of: NONE })}>Not this one</button>
                : of === NONE && <button type="button" className={cx(LINK, "text-sm")} onClick={() => setPicked(null)}>Back to the list</button>}
            </div>
            <p className="type-title mt-1.5 text-xl leading-snug" data-sum>{sumUp(a)}</p>
            <div className="mt-1 space-y-1 leading-snug" data-lines>
              {a.people === null ? <p>How many people look for it needs signal.</p> : a.people < FEWEST ? <p className="text-sm text-muted">{a.early ? FEW_EARLY : FEW_NOTE}</p> : a.like && <p>{likeWords(a, shape)}</p>}
              {nextWords(a.next) && <p>{nextWords(a.next)}</p>}
              {a.tables.list.length > 0 && <p className="wrap-anywhere">Other tables: {a.tables.list.map((t) => `${t.booth || t.vendor}${t.shape || t.held || t.see ? ` (${[t.shape, t.see ? "not for sale" : t.held && "on hold"].filter(Boolean).join(", ")})` : ""}`).join(", ")}{a.tables.n + (a.tables.see ?? 0) > a.tables.list.length && ` and ${a.tables.n + (a.tables.see ?? 0) - a.tables.list.length} more`}.</p>}
              {a.own.length > 0 && <p className="font-bold wrap-anywhere">{helperOf ? ownWords(a.own, box).replace(/^You have/, `${helperOf} has`).replace("your case", "the case") : ownWords(a.own, box)}</p>}
              {now!.saved && <p className="text-sm text-muted">From the copy on this phone, saved {now!.saved}. Cards may have sold since.</p>}
            </div>
            <ShapePick key={shapeWord(shape)} shape={shape} text={text} pick={setTapped} />
            {!helperOf && (a.market || a.links.length > 0) && <MarketQuotes key={key} fold audience="buying" about={a.market?.for || undefined} quotes={a.market?.quotes ?? []} links={a.links} now={now!.now} headingId="offer-market" className="mt-3" />}
            {helperOf ? <p className="mt-3">Only {helperOf} buys for this table. Call them, or ask the person to come back.</p> : (
              <div className="mt-3 flex flex-wrap gap-2">
                {notices.length === 0 && <Button size="lg" className="flex-1 basis-36" disabled={!settled} onClick={() => keep(true)}>I bought it</Button>}
                <Button size="lg" variant="secondary" className="flex-1 basis-32" disabled={!settled} onClick={() => keep(false)}>Next card</Button>
                {notices.length > 0 && <p className="basis-full text-sm">Read the notice first. If you buy the slab after that, add it in My cards.</p>}
              </div>
            )}
            {helperOf && <Button variant="secondary" className="mt-3" onClick={next}>Next card</Button>}
          </section>
        )}
      </div>

      {state.trouble && bought > 0 && <p role="alert" className="mt-3 rounded-lg bg-sold-bg px-3 py-2 font-bold text-sold-fg">{state.trouble}</p>}
      {stack.length > 0 && !helperOf && (
        <section aria-labelledby="stack" className="mt-5" data-stack>
          <div className="flex flex-wrap items-center justify-between gap-x-4 border-b-2 border-ink">
            <h3 id="stack" className="type-title text-lg">This stack: {bought ? `${bought} bought` : "none bought"}{stack.length > bought && `, ${stack.length - bought} not`}</h3>
            <button type="button" className={LINK} onClick={() => { if (!calm()) return; setSeen([]); setSince(Date.now()); next(); }}>Start a new one</button>
          </div>
          <ul className="divide-y divide-line">
            {stack.map((s, i) => (
              <Row key={s.id} seen={s} first={i === 0} line={lines.get(s.key)} offline={state.offline}
                buyIt={() => { if (!calm()) return; const k = buy(s.line); setSeen((all) => all.map((x) => (x.id === s.id ? { ...x, key: k } : x))); }}
                undo={() => { if (!calm()) return; change?.(s.key, { gone: true }); setSeen((all) => (all.some((x) => x.id === s.id) ? all : [...all, { ...s, line: payload(s.line) }])); }}
                one={() => { if (calm()) change?.(s.key, { one: true }); }}
                move={(behind) => { if (calm()) change?.(s.key, { behind }); }} />
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">Cards you did not buy are only on this screen, and gone when you leave it.</p>
        </section>
      )}
    </div>
  );
}
const payload = ({ text, of, grader, grade, condition, cert }: Payload): Payload => ({ text, of, grader, grade, condition, cert });

function Row({ seen, first, line, offline, buyIt, undo, one, move }: { seen: Seen; first: boolean; line: KeptLine | undefined; offline: boolean; buyIt: () => void; undo: () => void; /** It is one more of the copies in the case. */ one: () => void; move: (behind: boolean) => void }) {
  const sent = line && isSent(line), had = line?.copies ?? 0, joined = Boolean(line?.one && sent && !line.error), place = line?.behind ? "behind the case" : "on the floor";
  return (
    <li className="py-2 leading-snug" data-row={line ? "bought" : "seen"}>
      <p className="wrap-anywhere"><b>{seen.name}</b>{seen.what && <span className="text-muted"> {seen.what}</span>}</p>
      {line && <p role="status" className={cx("text-sm font-bold", line.error ? "text-danger-text" : "text-sale-fg")}>{line.error ?? (joined ? `One of your ${had} now.` : sent ? `In your case, ${place}.${first ? " People can find it now." : ""}` : offline ? "Bought. It is on this phone and goes into your case with the next bit of signal." : "Bought. Going into your case…")}</p>}
      {line && sent && had > 0 && !line.one && !line.error && <p className="flex flex-wrap items-center gap-x-3" data-one><span>You have {had === 1 ? "one" : had} of these in your case already.</span><button type="button" className={LINK} onClick={one}>It is one more: make it {had + 1}<span className="sr-only">: {seen.name}</span></button></p>}
      <div className="flex flex-wrap gap-x-5">
        {line ? (
          <>
            {!(line.error && !line.sent) && !line.one && <button type="button" className={LINK} onClick={() => move(!line.behind)}>{line.behind ? "Put it on the floor" : "It goes behind the case"}<span className="sr-only">: {seen.name}</span></button>}
            <button type="button" className={LINK} onClick={undo}>Undo<span className="sr-only">: {seen.name}</span></button>
          </>
        ) : <button type="button" className={LINK} onClick={buyIt}>I bought it<span className="sr-only">: {seen.name}</span></button>}
      </div>
    </li>
  );
}

/** What shape it is in: read from the words, or one or two taps. Nobody has to say. */
function ShapePick({ shape, text, pick }: { shape: Shape; /** The card, as typed: an old one has other words for its shape. */ text: string; pick: (s: Shape) => void }) {
  const said = isSaid(shape), [open, setOpen] = useState(!said), [by, setBy] = useState(shape.grade ? "" : shape.grader);
  if (!open) return <button type="button" className={cx(CHIP, "mt-1")} onClick={() => { setOpen(true); setBy(""); }}>{shapeWord(shape)}<span className="sr-only">, change it</span></button>;
  return (
    <div role="group" aria-label={by ? `${by} grade` : "Condition, or who graded it"} className="flex flex-wrap gap-1.5 pt-1.5 pb-1">
      {by
        ? <>{LINE_GRADES.map((g) => <button key={g} type="button" className={CHIP} onClick={() => pick({ grader: by, grade: g, condition: "" })}><span className="sr-only">{by} </span>{g}</button>)}<button type="button" className={LINK} onClick={() => setBy("")}>Not {by}</button></>
        : <>{conditionsFor(text).map((c) => <button key={c} type="button" className={CHIP} onClick={() => pick({ grader: "", grade: "", condition: c })}>{c}</button>)}{LINE_GRADERS.map((g) => <button key={g} type="button" className={CHIP} onClick={() => setBy(g)}>{g}</button>)}</>}
    </div>
  );
}
