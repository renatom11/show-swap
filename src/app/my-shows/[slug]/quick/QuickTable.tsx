"use client";

import { SameDay } from "@/components/SameDay";
import { together } from "@/lib/same-day";
import Link from "@/components/Link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import { ScanIcon } from "@/components/icons";
import { useQuickBox, type Known } from "@/components/quick/box";
import { isSent, type KeptLine } from "@/components/quick/kept";
import { SlabScan } from "@/components/quick/SlabScan";
import { Button, Input } from "@/components/ui";
import { useTyped } from "@/components/typed";
import { NoNumber } from "../../_components/NoNumber";
import { NO_PRICE, SAY_WHAT, SORTS, readSays, saveWithout, saysPrice, sortWords, withoutPrice, type DigSort } from "@/lib/dig/boxes";
import { normalizeText } from "@/lib/db/text";
import { normCert } from "@/lib/scan/cert";
import { cardsShown, lookedForLine } from "@/lib/tables/hall";
import { LINE_GRADERS, LINE_GRADES, LINE_MAX, conditionsFor, isBought, isGradedLine, lineAbout, lineHasPrice, readCard, readLine, withName } from "@/lib/tables/line";

const GOAL = 10, FIRST_WISHES = 5;
/** From here on the page says how many more it takes. */
const NEARLY = 5;
const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const CHIP = "min-h-11 min-w-11 shrink-0 rounded-full border-2 border-line-strong bg-surface px-3 text-sm font-bold hover:border-ink";

export interface QuickTableProps { showId: number;
  who: number; slug: string; booth: string; vendorId: number;
  /** They came by the organizer's invitation just now. */
  invited?: boolean;
  /** That number is not on the map of the show. Nobody is stopped by it. */
  offMap?: boolean;
  /** The case says that there is more at the table. */
  partial: boolean;
  known: Known;
  /** They have said what they buy before. */
  buying: boolean;
  /** Or what is in a box nobody lists. */
  boxes: boolean;
  /** What at least three people here looked for and no table has. */
  wishes: { label: string; people: number }[];
  /** "Write down a spare key", from their first card on. */
  spare?: ReactNode;
}
export function QuickTable({ who, showId, slug, booth, invited, offMap, vendorId, partial, known, buying, boxes, wishes, spare }: QuickTableProps) {
  const { state, add, change, back } = useQuickBox(who, slug, known);
  const [text, setText] = useTyped(`${who}:${slug}:card`), [cert, setCert] = useState<{ cert: string; grader: string } | null>(null), [scanning, setScanning] = useState(false);
  const [error, setError] = useState(""), [out, setOut] = useState<KeptLine | null>(null), [more, setMore] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const typed = useMemo(() => state.lines.filter((l) => !l.gone && !isBought(l)).reverse(), [state.lines]);
  // What the server did not take is no card, and never stands among them.
  const asked = typed.filter((l) => l.asks && l.out), refused = typed.filter((l) => l.error && l.out && !l.asks), lines = typed.filter((l) => !(l.error && l.out));
  const good = lines.filter((l) => !l.error).length, waiting = state.lines.filter((l) => !isSent(l)).length;
  // As it will be once everything has arrived. Cards that were in the case before are in `shown` too.
  const total = state.shown + state.lines.filter((l) => !l.sent && !l.gone && !l.error).length - state.lines.filter((l) => l.sent && l.gone).length;
  // Only what the last answer did not count.
  const room = Math.max(0, state.room - typed.filter((l) => !l.sent).length), full = room === 0;
  const [, setLong] = useTyped(`${who}:${slug}:list`), router = useRouter();
  /** Whatever this page did not take goes along, so that nobody types a card twice. */
  const goOn = () => {
    const more = [...refused.map((l) => [l.text, l.grade ? `${l.grader} ${l.grade}`.trim() : l.condition].filter(Boolean).join(" ")).reverse(), text.trim()].filter(Boolean);
    if (more.length) setLong((was) => [was.trim(), ...more].filter(Boolean).join("\n"));
    for (const l of refused) change?.(l.key, { gone: true });
    setText("");
    router.push(`/cards/import?show=${slug}&list=1`);
  };
  const have = new Set(lines.map((l) => normalizeText(l.text)));
  const left = wishes.filter((w) => !have.has(normalizeText(w.label)));

  const put = (e: SyntheticEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return box.current?.focus();
    if (full) return setError("It was not added: there is no room for it here.");
    if (lineHasPrice(t)) return setError("Leave out the price. You agree on it at the table.");
    // The label said which company it is, so "charizard base 6" is enough.
    const short = cert?.grader && !readLine(t).grade ? /^(.*\S)\s+(10|[1-9](?:\.5)?)$/.exec(t) : null, name = short?.[1] ?? t;
    if (!readLine(name).name) return setError("Say which card it is too, for example: Charizard Base PSA 6");
    add?.({ text: name, ...(cert && { cert: cert.cert, ...(short ? { grader: cert.grader, grade: short[2] } : readLine(t).grade ? {} : { grader: cert.grader }) }) });
    setText(""); setCert(null); setError(""); setOut(null);
    box.current?.focus();
  };
  const scanned = (c: string, grader: string) => {
    if (lines.some((l) => l.cert && normCert(l.cert) === normCert(c))) return setError("That slab is on your list already.");
    setCert({ cert: c, grader }); setScanning(false); setError("");
    // Once the camera is gone.
    setTimeout(() => box.current?.focus(), 50);
  };
  const [one] = refused, notAdded = !one ? "" : refused.length === 1 ? `Not added: ${one.text}. ${one.error}` : `${refused.length} cards were not added. ${refused.every((l) => l.error === one.error) ? one.error : "Each says why below."}`;
  const status = state.trouble || (state.offline ? "No signal. Your cards are safe on this phone and go in by themselves." : refused.length ? notAdded : waiting ? "Saving…" : good ? "Saved. Visitors can find them." : "");

  return (
    <div className="page-narrow">
      <header className="mb-4 flex flex-wrap items-start gap-4">
        <BoothTag booth={booth} size="lg" />
        <div className="min-w-[9rem] flex-1">
          <h1 className="type-display text-2xl md:text-4xl">Your table</h1>
          {invited && <p className="mt-1 text-lg font-bold wrap-anywhere" data-yours>{booth ? `Booth ${booth} is yours` : <>You are in. <NoNumber show={showId} /></>}</p>}
          <p className="mt-1 font-bold" data-count>{total ? cardsShown(total, partial) : "Add ten cards that people should know about."}</p>
          <p className={cx("min-h-6 text-sm", state.trouble || (one && !state.offline) ? "font-bold text-danger-text" : "text-muted", "wrap-anywhere")} role="status" data-status>{status}</p>
        </div>
      </header>
      {offMap && (
        <p className="mb-4 rounded-lg bg-reserved-bg px-3 py-2 leading-snug font-semibold text-reserved-fg wrap-anywhere" data-off-map>
          Booth “{booth}” is not on the map of this show. Check the number with the organizer. You can add your cards meanwhile. <Link href={`/my-shows/${slug}#booth`} className="underline underline-offset-4">Change the number</Link>
        </p>
      )}

      {(!full || text.trim() !== "") && <form onSubmit={put} className="mb-3">
        {cert && <p className="mb-2 rounded-lg bg-sale-bg px-3 py-2 font-bold text-sale-fg wrap-anywhere" data-cert>{cert.grader || "Slab"} {cert.cert}. Which card is it?</p>}
        <div className="flex items-end gap-2">
          <Input ref={box} label={good ? "Next card" : "First card"} value={text} onChange={(e) => { setText(e.target.value); setError(""); }} maxLength={LINE_MAX} placeholder={cert ? "charizard base 6" : "charizard base psa 6"} autoComplete="off" autoCapitalize="none" autoCorrect="off" enterKeyHint="send" className="min-w-0 flex-1" aria-describedby="how" />
          <Button type="submit" className="shrink-0">Add</Button>
        </div>
        {error ? <p role="alert" className="mt-1 text-sm font-semibold text-danger-text">{error}</p> : <p id="how" className="mt-1 text-sm text-muted">{text.trim() && <b className="text-ink">Not saved yet: tap Add. </b>}Type it, or tap the microphone on your keyboard and say it.</p>}
      </form>}
      {room <= NEARLY && (
        <div className="mb-4 rounded-lg bg-reserved-bg px-3 py-2 leading-snug text-reserved-fg" data-room={room}>
          <p className="font-bold">{full ? "This page is full." : `Room for ${room} more on this page.`}</p>
          <p>{full ? "You can type as many as you like in the long list. You need no file." : "After that you go on typing in the long list. You need no file."}{full && " Cards you sell make room here."}</p>
          <Button variant={full ? "primary" : "secondary"} className="mt-2" onClick={goOn}>{full ? "Go on in the long list" : "Go to the long list now"}</Button>
        </div>
      )}
      {asked.length > 0 && <SameDay ask={together(asked.map((l) => l.asks!))!} onAnswer={(where) => { for (const l of asked) change?.(l.key, where.do === "there" ? { gone: true } : { where }); }} className="mb-4" />}
      {refused.length > 0 && (
        <section aria-labelledby="refused" className="mb-4 rounded-xl border-2 border-danger bg-surface px-4 py-2" data-refused>
          <h2 id="refused" className="type-title text-lg">Not added</h2>
          <ul className="divide-y divide-line">
            {refused.map((l) => (
              <li key={l.key} className="flex flex-wrap items-center justify-end gap-x-3 py-1.5">
                <span className="min-w-[7.5rem] flex-1 leading-snug font-bold wrap-anywhere">{l.text}<span className="block text-sm font-normal">{l.error}</span></span>
                {!text.trim() && !full && <button type="button" className={LINK} onClick={() => { setText(l.text); setCert(l.cert ? { cert: l.cert, grader: l.grader ?? "" } : null); change?.(l.key, { gone: true }); box.current?.focus(); }}>Write it again<span className="sr-only">: {l.text}</span></button>}
                <button type="button" className={LINK} onClick={() => change?.(l.key, { gone: true })}>Forget it<span className="sr-only">: {l.text}</span></button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {full ? null : scanning ? (
        <div className="mb-4">
          <SlabScan onSlab={scanned} />
          <Button variant="ghost" onClick={() => setScanning(false)}>Close the camera</Button>
        </div>
      ) : <Button variant="secondary" block className="mb-4" onClick={() => setScanning(true)}><ScanIcon className="size-5" />Scan a slab</Button>}
      {!full && <p className="mb-4 flex flex-wrap items-center gap-x-2">
        <Link href={`/cards/import?show=${slug}&list=1`} className={LINK}>Paste a list from your notes</Link>
        {total === 0 && <span>Your cards are in an app or a spreadsheet? <Link href={`/cards/import?show=${slug}`} className={LINK}>Bring the file in</Link></span>}
      </p>}

      {out && !lines.some((l) => l.key === out.key) && (
        <div className="mb-3 leading-snug" role="status" data-out>
          <p className="wrap-anywhere"><b>{out.read?.name ?? out.text}</b> is out of this case. It stays in My cards and in your cases at other shows.</p>
          <p className="flex flex-wrap items-center gap-x-5">
            <button type="button" className={LINK} onClick={() => { back?.(out); setOut(null); }}>Put it back</button>
            {state.out?.key === out.key && <Link href={`/cards/${state.out.card}#delete`} className={LINK}>Typed by mistake? Delete it</Link>}
          </p>
        </div>
      )}
      {lines.length > 0 && (
        <section aria-label="Your cards" className="mb-6">
          {state.looked > 0 && <p className="mb-2 rounded-lg bg-sale-bg px-3 py-2 font-bold text-sale-fg" data-looked>{lookedForLine(state.looked, good)}</p>}
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {lines.map((l, i) => <Line key={l.key} line={l} last={i === 0} change={(patch) => change?.(l.key, patch)} takeOut={() => { change?.(l.key, { gone: true }); setOut(l); }} />)}
          </ul>
          {good < GOAL && <p className="mt-2 text-sm text-muted">{GOAL - good} more {GOAL - good === 1 ? "makes" : "make"} ten. Or leave it at this.</p>}
        </section>
      )}

      {good > 0 && spare}
      {left.length > 0 && !full && (
        <section aria-labelledby="wishes" className="mb-6">
          <h2 id="wishes" className="type-title text-xl">Do you have any of these?</h2>
          <p className="mb-2 text-sm text-muted">Looked for here, and on no table on ShowSwap.</p>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {left.slice(0, more ? undefined : FIRST_WISHES).map((w) => (
              <li key={w.label} className="flex items-center gap-3 py-1.5 pr-2 pl-4">
                <span className="min-w-0 flex-1 leading-snug font-bold wrap-anywhere">{w.label}<span className="block text-sm font-normal text-muted">{w.people} people</span></span>
                <button type="button" className={CHIP} onClick={() => { add?.({ text: w.label }); setOut(null); }}>Yes<span className="sr-only">, I have {w.label}</span></button>
              </li>
            ))}
          </ul>
          {!more && left.length > FIRST_WISHES && <Button variant="ghost" size="sm" onClick={() => setMore(true)}>{left.length - FIRST_WISHES} more</Button>}
        </section>
      )}

      {good > 0 && !buying && <Buying slug={slug} who={who} />}
      {!boxes && <Boxes slug={slug} who={who} />}
      {total > 0 && (
        <p className="flex flex-wrap items-center gap-3">
          <Button href={`/shows/${slug}/vendors/${vendorId}`} size="lg">See what visitors see</Button>
          <Link href={`/my-shows/${slug}`} className={LINK}>My case</Link>
        </p>
      )}
    </div>
  );
}

/** One card: what it is, what shape it is in, and the way out again. Only the last one asks by itself; the others wait for a tap. */
function Line({ line, last, change, takeOut }: { line: KeptLine; last: boolean; change: (patch: Partial<KeptLine>) => void; takeOut: () => void }) {
  const read = readCard(line.text), said = isGradedLine(read), tapped = Boolean(line.grade || line.condition);
  const [open, setOpen] = useState(false), [by, setBy] = useState("");
  const grader = by || (tapped || said ? "" : line.grader ?? "");
  const shape = tapped ? (line.grade ? `${line.grader} ${line.grade}`.trim() : line.condition) : said ? (read.grade ? `${read.grader} ${read.grade}` : read.condition) : "";
  const pick = (patch: Partial<KeptLine>) => { change(patch); setOpen(false); setBy(""); };
  const asking = open || (last && !shape), { name, about } = line.read ?? { name: read.name, about: lineAbout(read) };
  // No slab says this one: it is what people write of a raw card that is close to mint.
  const nearly = !tapped && !read.grade && read.condition === "NM" && !line.error ? /\bnm[-/ ]?(?:mt|mint)\b/i.exec(line.text)?.[0].toUpperCase() : undefined;
  return (
    <li className="px-4 py-2" data-line>
      <div className="flex flex-wrap items-center justify-end gap-x-2">
        <span className="min-w-[7.5rem] flex-1 leading-snug font-bold wrap-anywhere">{name}{about && <span className="block text-sm font-normal text-muted">{about}</span>}</span>
        {(shape || !last) && !line.error && <button type="button" className={CHIP} aria-expanded={open} onClick={() => { setOpen(!open); setBy(""); }}>{shape || "Condition?"}{shape && <span className="sr-only">, change it</span>}</button>}
        <button type="button" className="min-h-11 shrink-0 px-2 text-sm font-bold underline underline-offset-4" onClick={takeOut}>Take out<span className="sr-only">: {name}</span></button>
      </div>
      {nearly && !open && <p className="text-sm" data-nearly>{nearly} is saved as NM. <button type="button" className={LINK} onClick={() => setOpen(true)}>Change it<span className="sr-only">: {name}</span></button></p>}
      {line.error && <p className="text-sm font-semibold text-danger-text">{line.error}</p>}
      {!line.error && (line.who?.length ?? 0) > 0 && (
        <div role="group" aria-label="Who is it?" className="flex flex-wrap items-center gap-1.5 pt-1 pb-1.5" data-who>
          {line.who!.length > 1 && <span className="basis-full text-sm">Which one? People search by the whole name.</span>}
          {line.who!.map((w) => <button key={w} type="button" className={CHIP} onClick={() => change({ text: withName(line.text, w) })}>{w}?</button>)}
          <button type="button" className={LINK} onClick={() => change({ who: [] })}>Leave it<span className="sr-only">: {name}</span></button>
        </div>
      )}
      {!line.error && !line.who?.length && (line.kinds?.length ?? 0) > 0 && (
        <div role="group" aria-label="What kind?" className="flex flex-wrap items-center gap-1.5 pt-1 pb-1.5" data-kind>
          <span className="basis-full text-sm">What kind?</span>
          {line.kinds!.map((k) => <button key={k} type="button" className={CHIP} onClick={() => change({ kind: k, kinds: [] })}>{k}</button>)}
          <button type="button" className={LINK} onClick={() => change({ kinds: [] })}>Leave it<span className="sr-only">: {read.name}</span></button>
        </div>
      )}
      {asking && !line.error && (
        <div role="group" aria-label={grader ? `${grader} grade` : "Condition or grading company"} className="flex flex-wrap gap-1.5 pt-1 pb-1.5">
          {grader
            ? <>{LINE_GRADES.map((g) => <button key={g} type="button" className={CHIP} onClick={() => pick({ grader, grade: g, condition: "" })}><span className="sr-only">{grader} </span>{g}</button>)}<button type="button" className={LINK} onClick={() => { setBy(""); if (line.grader) change({ grader: "" }); }}>Not {grader}</button></>
            : <>{conditionsFor(line.text).map((c) => <button key={c} type="button" className={CHIP} onClick={() => pick({ condition: c, grade: "", grader: "" })}>{c}</button>)}{LINE_GRADERS.map((g) => <button key={g} type="button" className={CHIP} onClick={() => setBy(g)}>{g}</button>)}</>}
        </div>
      )}
    </li>
  );
}

type Extra = { buying: string } | { dig: string; sort: DigSort };
interface Read { /** What people are sent for, and what they are not. */ buy: string; not: string }
/** Sends one line that is not a card. "": it is saved; otherwise why not. */
async function sendLine(slug: string, who: number, line: Extra, heard?: (read: Read) => void): Promise<string> {
  const lost = "No signal. Try again in a moment.";
  try {
    const res = await fetch(`/my-shows/${slug}/quick/cards`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who, ...line }), signal: AbortSignal.timeout(12_000) });
    const { error, read } = (await res.json()) as { error?: string; read?: Read };
    if (read) heard?.(read);
    return error ?? (res.ok ? "" : lost);
  } catch { return lost; }
}

/** For the table whose cards nobody lists one by one: what is on the dividers, and the order if they like. What is typed stays until it is saved. */
function Boxes({ slug, who }: { slug: string; who: number }) {
  const [text, setText] = useTyped(`${who}:${slug}:box`), [sort, setSort] = useTyped(`${who}:${slug}:sort`);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState<{ text: string; sort: DigSort } | null>(null), [open, setOpen] = useState(false);
  const typed = text.trim(), price = readSays(text).some(saysPrice), rest = price && error ? withoutPrice(text) : "";
  const save = async (dig: string) => {
    if (busy) return;
    if (!dig.trim()) return setError("Write what stands on the dividers, for example: Evolving Skies, 90s basketball");
    if (readSays(dig).some(saysPrice)) return setError(`${NO_PRICE}${withoutPrice(dig) ? "" : SAY_WHAT}`);
    setBusy(true);
    const why = await sendLine(slug, who, { dig, sort: sort as DigSort });
    setBusy(false); setError(why);
    if (!why) { setSaved({ text: dig.trim(), sort: sort as DigSort }); setText(""); setSort(""); }
  };
  if (saved) return <p className="mb-6 font-bold wrap-anywhere" role="status">Your box is on your page now: {saved.text}{saved.sort && `, ${sortWords(saved)}`}. <Link href={`/my-shows/${slug}/boxes#nobody-lists`} className={LINK}>Change it or add another</Link></p>;
  return (
    <details className="mb-6" open={open || typed !== ""} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-2 underline-offset-4">Boxes nobody lists?</summary>
      <form onSubmit={(e) => { e.preventDefault(); void save(text); }}>
        <Input label="What is on the dividers?" value={text} onChange={(e) => { setText(e.target.value); setError(""); }} maxLength={400} placeholder="Evolving Skies, 90s basketball" autoComplete="off" enterKeyHint="send" className="mt-1" error={(!price && error) || undefined} hint="People missing cards from those sets come and dig. No prices." />
        {price && error && <p role="alert" className="mt-2 leading-snug font-semibold" data-no-price>{error}</p>}
        {rest && (
          <div className="mt-2" data-without>
            <Button type="button" variant="secondary" className="h-auto! py-2 whitespace-normal!" disabled={busy} onClick={() => void save(rest)}>{saveWithout(text)}</Button>
            <p className="mt-1 text-sm wrap-anywhere">Then it says: {rest}</p>
          </div>
        )}
        <fieldset className="mt-3">
          <legend className="mb-1 font-bold">How is it sorted? <span className="font-normal text-muted">(optional)</span></legend>
          <div className="flex flex-wrap gap-2">{SORTS.map(([v, label]) => <button key={v} type="button" aria-pressed={sort === v} className={cx(CHIP, sort === v && "border-ink! bg-ink! text-bg")} onClick={() => setSort(sort === v ? "" : v)}>{label}</button>)}</div>
        </fieldset>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save"}</Button>
          <span role="status" className="font-bold" data-not-saved>{typed && !busy ? "Not saved yet." : ""}</span>
        </div>
      </form>
    </details>
  );
}

/** One line, once. Finer choices are on "What to buy" under My case. */
function Buying({ slug, who }: { slug: string; who: number }) {
  const [text, setText] = useTyped(`${who}:${slug}:buying`), [said, setSaid] = useState(""), [state, setState] = useState<"" | "busy" | "saved">(""), [read, setRead] = useState<Read | null>(null), [error, setError] = useState("");
  const save = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!text.trim() || state === "busy") return;
    setState("busy"); setError("");
    const why = await sendLine(slug, who, { buying: text }, setRead);
    setState(why ? "" : "saved"); setError(why);
    if (!why) { setSaid(text.trim()); setText(""); }
  };
  if (state === "saved") return (
    <div className="mb-6" role="status" data-understood>
      <p className="font-bold wrap-anywhere">What you buy is on your page now: “{said}”.</p>
      {read && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
          <span className="min-w-0 wrap-anywhere">{read.buy ? `Understood: ${read.buy}.` : ""}{read.not && ` Not: ${read.not}.`}</span>
          <Link href={`/my-shows/${slug}/buy#buying`} className={LINK}>Change<span className="sr-only"> what you buy</span></Link>
        </p>
      )}
    </div>
  );
  return (
    <form onSubmit={save} className="mb-6">
      <div className="flex items-end gap-2">
        <Input label="What I buy" optional value={text} onChange={(e) => setText(e.target.value)} maxLength={140} placeholder="vintage Pokemon, Jordan" autoComplete="off" enterKeyHint="send" className="min-w-0 flex-1" />
        <Button type="submit" variant="secondary" className="shrink-0" disabled={state === "busy"}>Save</Button>
      </div>
      {error ? <p role="alert" className="mt-1 text-sm font-semibold text-danger-text">{error}</p> : <p className="mt-1 text-sm text-muted">{text.trim() && state !== "busy" && <b className="text-ink">Not saved yet. </b>}People with those cards to sell are sent to you. No prices.</p>}
    </form>
  );
}
