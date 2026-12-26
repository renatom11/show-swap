"use client";
// The page of somebody who helps at a table: who waits, one search field, and what was done. Every tap counts at once on this screen and is
// sent when there is signal (./taps). The cards of the case are on the phone, so finding one needs no signal.
import { senderTag } from "@/components/sender";
import { NotWho } from "@/components/NotWho";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CardFace } from "@/components/CardFace";
import Link from "@/components/Link";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { Instead, KindUnsaid } from "@/components/search/Instead";
import { useLook } from "@/components/search/useLook";
import { useInLine } from "@/components/line/TableLine";
import { AsideFields } from "@/components/AsideFields";
import { HowMany } from "@/components/HowMany";
import { Button } from "@/components/ui/Button";
import type { TableLine } from "@/lib/line/words";
import { isNotToday } from "@/lib/away";
import type { HelpAsked, HelpCard, HelpDesk } from "@/lib/data";
import { asideLine, asideName } from "@/lib/aside-words";
import { cardSearchText } from "@/lib/db/text";
import { ASKS, didWords, low, replyWords, type HelpAct, type HelpAsk } from "@/lib/helping/words";
import { unpackRows, type PackedRows } from "@/lib/rows";
import { lookIn } from "@/lib/search/look";
import { skuFirst } from "@/lib/search/sku";
import { askedFor } from "@/lib/search/spoken";
import { OfferHere, useOfferSoon } from "@/components/offered/OfferHere";
import { forget, helpTap, onSent, tapKey, useHelpTaps } from "./taps";

const PLAIN = "min-h-11 font-bold underline decoration-2 underline-offset-4";
const FOLD = "flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4";
const LIST = "divide-y divide-line rounded-xl border border-line bg-surface";
const TITLE = "type-title mb-2 text-xl";
const LATER = "No signal. This goes by itself as soon as there is some.";
const MAX_FOUND = 12, MAX_QUESTIONS = 4;
const NOBODY: readonly number[] = [];
const questions = Object.keys(ASKS) as HelpAsk[];

/** What tells one copy from the next: how it is, and the vendor's own number for it. */
const factsOf = (c: HelpCard) => [cardSetLine(c), cardGradeLine(c), c.quantity > 1 && `${c.quantity} copies`, c.sku].filter(Boolean).join(" · ");
/** "6 held 4": how many went with that tap. */
const tookIn = (say: string) => Number(say.split(" ")[2]) || 1;
const liesOf = (c: HelpCard) => [c.table && `Table ${c.table}`, c.place, c.behind ? "Behind the case" : "", c.where].filter(Boolean).join(" · ") || (c.only ? "" : "On the floor");

export function HelpTable({ who, base, desk, cards: packed, line }: { who: number; base: string; desk: Omit<HelpDesk, "cards">; cards: PackedRows<HelpCard>; line: TableLine | null }) {
  const router = useRouter(), { vendor } = desk;
  const { unsent, trouble, lost } = useHelpTaps(who, desk.id);
  const [query, setQuery] = useState(""), [open, setOpen] = useState(0), [selling, setSelling] = useState(false);
  useOfferSoon(true);
  useEffect(() => onSent(() => router.refresh()), [router]);
  const cards = unpackRows(packed), byId = new Map(cards.map((c) => [c.id, c]));
  const asked = askedFor(query), lines = cards.filter((c) => !c.copy), look = useLook(lines, (c) => cardSearchText({ cert_number: "", ...c }), asked);
  // The vendor's own number, read off the back of the card.
  const { hits, found } = skuFirst(lines, query, look.found, (these, words) => lookIn(these, (c) => cardSearchText({ cert_number: "", ...c }), words, false).found), only = look.only, meant = hits ? "" : look.meant;
  const looking = asked.length > 1 && !selling;

  /** Copies sold since this page was read. One that has been sent counts until it is read again. */
  const [sales, setSales] = useState<{ on: unknown; ref: number; key: string; n: number }[]>([]);
  const tap = (act: HelpAct, ref = 0, say = "", sure = false) => {
    const t = { help: desk.id, act, ref, say, sure };
    if (say && (act === "sold" || act === "traded")) setSales([...sales.filter((s) => s.on === packed), { on: packed, ref, key: tapKey(t), n: tookIn(say) }]);
    helpTap(who, base, t);
  };
  const waits = (act: HelpAct, ref = 0, say = "") => unsent.find((k) => tapKey(k) === tapKey({ help: desk.id, act, ref, say }));
  const going = <span className="font-bold">{lost ? LATER : "One moment…"}</span>;
  const wrong = Object.entries(trouble).filter(([key]) => key.startsWith(`${desk.id}:`));
  const nameOf = (key: string) => { const [, about, ref] = key.split(":"), id = Number(ref); return (about === "hold" ? desk.holds.find((h) => h.id === id)?.title : byId.get(id)?.name) ?? ""; };

  const empty = waits("away"), there = useInLine({ who, base, help: desk.id, first: line });
  return (
    <>
      {wrong.map(([key, text]) => (
        <div key={key} role="alert" className="mb-4 rounded-lg bg-sold-bg px-4 py-3 font-bold text-sold-fg wrap-anywhere">
          {nameOf(key) && !text.includes(nameOf(key)) && `${nameOf(key)}: `}{text}{/[.?!]$/.test(text) ? "" : "."} <button type="button" onClick={() => forget(key)} className={PLAIN}>OK</button>
        </div>
      ))}
      {(desk.empty || empty?.act === "away") && empty?.act !== "here" && (
        <div className="mb-4 rounded-xl border-2 border-reserved-fg/40 bg-reserved-bg px-4 py-3 text-reserved-fg">
          <p className="font-bold">{desk.empty ? `Visitors read: ${isNotToday({ about: desk.empty }) ? desk.empty : `away, back about ${desk.empty}`}.` : going}</p>
          <Button className="mt-2" onClick={() => tap("here")}>Somebody is here again</Button>
        </div>
      )}

      {(desk.holds.length > 0 || desk.others > 0) && (
        <section aria-labelledby="holds" className="mb-5">
          <h2 id="holds" className={TITLE}>Asking for a hold</h2>
          {desk.holds.length > 0 && (
            <ul className={LIST}>
              {desk.holds.map((h) => {
                const sent = waits("hold", h.id), c = byId.get(h.card);
                return (
                  <li key={h.id} className="px-4 py-3">
                    <p className="text-lg leading-snug wrap-anywhere"><b>{h.name}</b> ({senderTag(h.booth)}) wants <b>{h.many ? `${h.many.asks} ${h.title}` : h.title}</b> held</p>
                    {h.many && <p className="font-bold">The list says {h.many.list}{h.many.free < h.many.list ? `, ${h.many.list - h.many.free} on hold` : ""}.</p>}
                    {h.not && <NotWho text={h.not} />}
                    {c && <p className="wrap-anywhere">{factsOf(c)} <b className="block">{liesOf(c)}</b></p>}
                    {(h.eta || h.note) && <p className="text-muted wrap-anywhere">{[h.eta && `Coming: ${h.eta}`, h.note && `“${h.note}”`].filter(Boolean).join(" · ")}</p>}
                    {sent ? <p role="status" className="mt-2">{going}</p> : h.many ? <Many key={h.id} many={h.many} say={(say) => tap("hold", h.id, say)} /> : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button onClick={() => tap("hold", h.id, "yes")}>Yes, hold it</Button>
                        <Button variant="secondary" onClick={() => tap("hold", h.id, "no")}>No</Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {desk.others > 0 && <p className="mt-2 text-muted">{desk.holds.length ? `${desk.others} more that only ${vendor} can answer.` : `${plural(desk.others, "request")} that only ${vendor} can answer.`}</p>}
        </section>
      )}

      {desk.questions.length > 0 && (
        <section aria-label="Questions from customers" className="mb-5" aria-live="polite">
          <ul className={LIST}>
            {desk.questions.slice(0, MAX_QUESTIONS).map((id) => { const c = byId.get(id); return c && (
              <li key={id} className="px-4 py-3 wrap-anywhere" data-question>
                <p className="leading-snug">A customer has a question about <b>{c.name}{c.table ? ` (${c.table})` : ""}</b>. Tell {vendor}.</p>
                <p className="text-sm text-muted">{factsOf(c)}</p>
              </li>
            ); })}
          </ul>
          {desk.questions.length > MAX_QUESTIONS && <p className="mt-2">And about {plural(desk.questions.length - MAX_QUESTIONS, "more card")}.</p>}
        </section>
      )}

      {desk.asked.length > 0 && (
        <section aria-label={`Your questions to ${vendor}`} className="mb-5" aria-live="polite">
          <ul className={LIST}>{desk.asked.map((a) => <Asked key={a.id} a={a} vendor={vendor} drop={() => tap("ask", a.id, "off")} />)}</ul>
        </section>
      )}

      <label htmlFor="find" className="type-title mb-2 block text-xl">{selling ? "Which card do they want to sell?" : "Find a card"}</label>
      <input
        id="find" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setOpen(0); }} placeholder="Name, set or number" autoComplete="off" enterKeyHint="search"
        className="h-14 w-full scroll-mt-[calc(var(--header-h)+0.75rem)] rounded-lg border-2 border-line-strong bg-surface px-3 text-lg text-ink placeholder:text-muted hover:border-ink"
      />
      <button type="button" className={PLAIN} onClick={() => { setSelling(!selling); setQuery(""); document.getElementById("find")?.focus({ preventScroll: true }); }}>{selling ? "Back to the case" : "Somebody wants to sell a card?"}</button>
      {selling && <OfferHere slug={base.split("/").at(-1)!} who={who} table={0} skip={NOBODY} query={query} setQuery={setQuery} field="find" helperOf={vendor} />}
      <p className="sr-only" aria-live="polite">{looking ? `${plural(found.length, "card")} found` : ""}</p>
      {looking && meant && <Instead q={asked} meant={meant} back={only} where="in this case" className="mt-3" />}
      {looking && <KindUnsaid q={asked} cards={lines} className="mt-3" />}
      {looking && !found.length && <p className="mt-3 text-lg">Not in this case. {vendor} may still have one that is not on the list.</p>}
      {looking && found.length > 0 && (
        <ul className={`${LIST} mt-3`}>
          {found.slice(0, MAX_FOUND).map((c) => {
            const gone = waits("sold", c.id), place = waits("floor", c.id), put = waits("aside", c.id);
            // Of several copies each sale on its way is one fewer. The last one is a single card.
            const sent = unsent.filter((k) => k.ref === c.id && k.say && (k.act === "sold" || k.act === "traded")), left = c.quantity - [...new Map([...sent.map((k): [string, number] => [tapKey(k), tookIn(k.say)]), ...sales.filter((s) => s.on === packed && s.ref === c.id && !trouble[s.key]).map((s): [string, number] => [s.key, s.n])]).values()].reduce((n, x) => n + x, 0);
            const now: HelpCard = {
              ...c, quantity: left, status: c.quantity > 0 && left < 1 ? "sold" : gone?.act === "sold" || gone?.act === "traded" ? gone.act : gone?.act === "back" ? "available" : c.status, behind: place ? place.act === "behind" : c.behind, where: place ? "" : c.where,
            };
            return (
              <Row
                key={c.id} card={now} vendor={vendor} base={base} open={found.length < 3 || open === c.id} toggle={() => setOpen(open === c.id ? 0 : c.id)} tap={tap}
                several={c.quantity > 1} backs={desk.backs} going={gone || place || put || sent.length ? going : null} mine={!gone && desk.sales.includes(c.id)}
                asking={questions.filter((q) => waits("ask", c.id, q))} asked={desk.asked.filter((a) => a.card === c.id)} lost={lost}
              />
            );
          })}
        </ul>
      )}
      {looking && found.length > MAX_FOUND && <p className="mt-2 text-muted">And {found.length - MAX_FOUND} more. Type a set or a number too.</p>}

      {desk.done.length > 0 && (
        <section aria-labelledby="mine" className="mt-6">
          <h2 id="mine" className={TITLE}>What you did</h2>
          <ul className={LIST}>
            {desk.done.map((d) => (
              <li key={d.id} className="px-4 py-2.5 leading-snug wrap-anywhere">
                You {didWords(d.did, d.about ? `${d.title} (${d.about})` : d.title)}, {d.time}{d.given && ". The buyer has it"}
                {d.mine && (waits("back", d.card) ? <span className="block">{going}</span> : <After card={d.card} title={d.title} base={base} undo={() => tap("back", d.card)} />)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!desk.empty && empty?.act !== "away" && desk.minutes.length > 0 && (
        <details className="mt-4">
          <summary className={FOLD}>Nobody at the table for a moment?</summary>
          <p className="mb-2">{there.waiting > 0 && <b>{there.waiting === 1 ? "One person is" : `${there.waiting} people are`} waiting. </b>}Visitors then read when somebody is back.</p>
          {desk.due.soon.length > 0 && <p className="mb-2 font-bold wrap-anywhere" data-due>Due back for a card that is aside: {desk.due.soon.join("; ")}.</p>}
          <div className="flex flex-wrap gap-2">{desk.minutes.map((m) => <Button key={m} variant="secondary" onClick={() => tap("away", 0, String(m))} className="h-auto! max-w-full flex-col whitespace-normal py-1.5">{m} minutes{desk.due.by[m] && <span className="text-sm text-reserved-fg wrap-anywhere">{desk.due.by[m]}</span>}</Button>)}</div>
        </details>
      )}
    </>
  );
}

/** They ask for several: one tap for what the list has, or another number. */
function Many({ many, say }: { many: NonNullable<HelpDesk["holds"][number]["many"]>; say: (say: string) => void }) {
  const less = many.offer < many.asks, [n, setN] = useState(0);
  return (
    <div className="mt-2">
      {n > 0 && <HowMany autoFocus label="How many do you hold?" value={String(n)} onChange={(e) => setN(Number(e.target.value))} className="mb-2 max-w-56" />}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => say(`yes ${n || many.offer}`)}>{n ? `Hold ${n}` : `Yes, hold ${many.offer}`}</Button>
        {n ? <Button variant="secondary" onClick={() => setN(0)}>Go back</Button> : <Button variant="secondary" onClick={() => setN(less ? many.offer : Math.max(1, many.offer - 1))}>{less ? "Another number" : "Fewer"}</Button>}
        {!n && <Button variant="secondary" onClick={() => say("no")}>No</Button>}
      </div>
    </div>
  );
}
function After({ card, title, base, undo }: { card: number; title: string; base: string; undo: () => void }) {
  return (
    <span className="flex flex-wrap gap-x-5">
      <Link href={`${base}/help?give=${card}`} className={`${PLAIN} inline-flex items-center`} aria-label={`Hand ${title} over`}>Hand it over</Link>
      <button type="button" onClick={undo} className={PLAIN} aria-label={`Undo for ${title}`}>Undo</button>
    </span>
  );
}
function Asked({ a, vendor, drop }: { a: HelpAsked; vendor: string; drop: () => void }) {
  return (
    <li className="px-4 py-3 wrap-anywhere">
      <p>{a.title}: {ASKS[a.ask].ask}</p>
      {a.reply ? <p className="text-xl leading-snug font-bold">{vendor}: {low(replyWords(a.ask, a.reply))}</p>
        : <p className="font-bold">{vendor} has been asked, {a.time}. The answer shows up here.</p>}
      {!a.reply && <button type="button" onClick={drop} className={PLAIN}>Never mind</button>}
    </li>
  );
}

interface RowProps {
  card: HelpCard; /** There were several copies when this page was read, and a tap says how many it saw. */ several: boolean; vendor: string; base: string; open: boolean; toggle: () => void; tap: (act: HelpAct, ref?: number, say?: string, sure?: boolean) => void;
  /** Something about it is on its way. */
  /** When somebody can be back for it (backTimes). */
  backs: string[]; going: React.ReactNode; mine: boolean; asking: HelpAsk[]; asked: HelpAsked[]; lost: boolean;
}
function Row({ card: c, several, backs, vendor, base, open, toggle, tap, going, mine, asking, asked, lost }: RowProps) {
  const [step, setStep] = useState<"" | "ask" | "sold" | "traded" | "aside">(""), [many, setMany] = useState(0);
  const gone = c.status === "sold" || c.status === "traded", notes = gone ? [] : c.aside_for ?? [], aside = c.status === "reserved" && !c.held && !notes.length, unsaid = (c.aside ?? 0) - notes.length;
  const state = c.status === "sold" ? "Sold" : c.status === "traded" ? "Traded" : c.held ? (several && c.status !== "reserved" ? `${c.kept ?? c.holds ?? 1} on hold${c.holds ? "" : ` for ${c.held}`}` : `On hold for ${c.holds ? `${c.holds} people` : c.held}`) : c.aside || notes.length ? "" : aside ? `${vendor} has put it aside` : "", put = unsaid > 0 && !gone ? `${vendor} has put ${c.status === "reserved" && !c.held && !notes.length ? "every copy" : unsaid === 1 ? "one" : unsaid} ${notes.length ? "more " : ""}aside` : "";
  const lies = gone ? "" : liesOf(c);
  const mark = (act: "sold" | "traded") => { if (c.held || c.aside || notes.length || (c.asked && !several)) setStep(act); else tap(act, c.id, several ? `${c.quantity}` : ""); };
  const sellOne = (to: "sold" | "traded", held = "") => { tap(to, c.id, `${c.quantity}${held}`); setStep(""); };
  const took = (to: "sold" | "traded", say: string) => { tap(to, c.id, say, true); setStep(""); };
  return (
    <li>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full flex-wrap items-center gap-3 px-3 py-2.5 text-left">
        <span className="w-12 shrink-0"><CardFace card={c} compact /></span>
        <span className="min-w-0 flex-1 basis-40 leading-snug wrap-anywhere">
          <b className="block text-lg leading-tight">{c.name}</b>
          <span className="block text-sm text-muted">{factsOf(c)}</span>
          {lies && <span className="block font-semibold">{lies}</span>}
          {state && <span className="block font-bold">{state}</span>}
          {notes.map((n) => <span key={n.id} className="block font-bold" data-aside>{asideLine(n)}</span>)}
          {put && <span className="block font-bold">{put}</span>}
        </span>
      </button>
      {open && (
        <div className="px-3 pb-3">
          {going && <p role="status" className="mb-2">{going}</p>}
          {c.only && !gone && <p className="mb-2">{c.only}.</p>}
          {(step === "sold" || step === "traded") && several && many > 0 ? (
            <>
              <HowMany autoFocus label="How many did they take?" value={String(many)} onChange={(e) => setMany(Number(e.target.value))} className="mb-2 max-w-56" />
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => { sellOne(step, ` held ${many}`); setMany(0); }}>{many} {step}</Button>
                <Button variant="secondary" onClick={() => setMany(0)}>Go back</Button>
              </div>
              {many < (c.kept ?? 1) && <p className="mt-2">The rest is free again.</p>}
            </>
          ) : (step === "sold" || step === "traded") && several ? (
            <>
              <p className="mb-2 text-lg leading-snug">{c.held || notes.length ? (c.kept ? "Who took them?" : "Who took this one?") : `${put}. Is this another one?`}</p>
              <div className="flex flex-wrap gap-2">
                {c.held && !c.holds && <Button className="wrap-anywhere" onClick={() => (c.kept ? setMany(c.kept) : sellOne(step, " held"))}>{c.held}</Button>}
                {notes.map((n) => <Button key={n.id} className="wrap-anywhere" onClick={() => sellOne(step, ` aside${n.id}`)}>{asideName(n)}</Button>)}
                {c.status !== "reserved" && <Button variant="secondary" onClick={() => sellOne(step, c.held ? " other" : "")}>{!c.held && notes.length ? "Somebody else" : !c.held ? "Yes, another one" : c.holds ? "Nobody with a hold" : "Somebody else"}</Button>}
                <Button variant="secondary" onClick={() => setStep("")}>Go back</Button>
              </div>
              {c.holds && <p className="mt-2">If it was one of the {c.holds} with a hold, ask {vendor} to mark it.</p>}
              {put && <p className="mt-2">If it was one put aside, ask {vendor} to mark it.</p>}
            </>
          ) : step === "sold" || step === "traded" ? (
            <>
              <p className="mb-2 text-lg leading-snug">{c.held ? `It is on hold for ${c.held}. Who took it?` : notes.length ? "Who took it?" : `${c.asked === 1 ? "Somebody has" : `${c.asked} people have`} asked to hold it, and will hear no. Is it gone?`}</p>
              <div className="flex flex-wrap gap-2">
                <Button className="wrap-anywhere" onClick={() => took(step, notes.length ? "aside" : "")}>{c.held || (notes[0] && asideName(notes[0])) || `Yes, mark it ${step}`}</Button>
                {(c.held || notes.length > 0) && <Button variant="secondary" onClick={() => took(step, "other")}>Somebody else</Button>}
                <Button variant="secondary" onClick={() => setStep("")}>{c.held || notes.length ? "Leave it" : "No, go back"}</Button>
              </div>
              {c.held && <p className="mt-2">If it was somebody else, {c.held} hears that it is gone.</p>}
              {!c.held && notes.length > 0 && c.asked > 0 && <p className="mt-2">{c.asked === 1 ? "Somebody has" : `${c.asked} people have`} asked to hold it, and will hear no.</p>}
            </>
          ) : step === "aside" ? (
            <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); tap("aside", c.id, `${f.get("back") ?? ""} ${String(f.get("word") ?? "").trim()}`); setStep(""); }}>
              <AsideFields backs={backs} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="submit">Put it aside</Button>
                <Button variant="secondary" onClick={() => setStep("")}>Go back</Button>
              </div>
            </form>
          ) : step === "ask" ? (
            <>
              <div className="grid gap-2">{questions.map((q) => <Button key={q} variant="secondary" onClick={() => { tap("ask", c.id, q); setStep(""); }}>{ASKS[q].ask}</Button>)}</div>
              <p className="mt-2 text-sm text-muted">Is it about the price? Tap “{ASKS.call.ask}”.</p>
              <button type="button" onClick={() => setStep("")} className={PLAIN}>Go back</button>
            </>
          ) : gone ? mine && <After card={c.id} title={c.name} base={base} undo={() => tap("back", c.id)} /> : (
            <div className="flex flex-wrap gap-2">
              {!c.only && !aside && <><Button onClick={() => mark("sold")}>Sold</Button><Button variant="secondary" onClick={() => mark("traded")}>Traded</Button></>}
              <Button variant="secondary" onClick={() => setStep("ask")}>Ask {vendor}</Button>
              {!c.only && c.status === "available" && <Button variant="secondary" onClick={() => setStep("aside")}>Put it aside</Button>}
              {!c.only && notes.map((n) => <button key={n.id} type="button" onClick={() => tap("free", c.id, String(n.id))} className={`${PLAIN} px-1 wrap-anywhere`}>Let it go{notes.length > 1 && `: ${asideName(n)}`}</button>)}
              {!c.only && <button type="button" onClick={() => tap(c.behind ? "floor" : "behind", c.id)} className={`${PLAIN} px-1`}>{c.behind ? "Put it on the floor" : "Put it behind the case"}</button>}
            </div>
          )}
          {asking.length > 0 && <p role="status" className="mt-2 font-bold">{lost ? `${LATER} In a hurry? Call ${vendor}.` : `Asking ${vendor}…`}</p>}
          {asked.map((a) => <p key={a.id} className="mt-2 rounded-lg bg-sunken px-3 py-2 font-bold wrap-anywhere">{ASKS[a.ask].ask} {a.reply ? `${vendor}: ${low(replyWords(a.ask, a.reply))}` : `${vendor} has been asked.`}</p>)}
        </div>
      )}
    </li>
  );
}
