"use client";
// The round past the tables that may want what somebody has to sell. The live page and the copy of the show on the phone both draw this;
// what needs signal gets no `acts`.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { FormState } from "@/app/cards/_lib/options";
import { WalkMap } from "@/app/shows/[slug]/walk/WalkMap";
import { aloud } from "@/components/aloud";
import { AwayTag } from "@/components/away/AwayTag";
import { BoothTag } from "@/components/BoothTag";
import { cardGradeLine, cardSetName, plural } from "@/components/format";
import { Button, Notice, Select, SubmitButton } from "@/components/ui";
import { MAX_AHEAD, ON_TOP, askedFor, pilesOf, wantedFirst, stopSays, wantedAt, type SellCard, type SellPlan, type SellTable } from "@/lib/sell/plan";
import { More } from "@/components/More";
import { GotRound, noteRound, undoRound } from "@/components/told/Got";
import { ShowCards } from "./ShowCards";
import { useSell } from "./useSell";

type Act = (prev: FormState, form: FormData) => Promise<FormState>;
export interface SellActs { ask: (showVendorId: number, keys: string[], prev: FormState, form: FormData) => Promise<FormState>; takeBack: (showVendorId: number, prev: FormState, form: FormData) => Promise<FormState>; say: Act }
export interface SellRoundProps {
  who: number;
  slug: string;
  /** Null without signal: then the last one on this phone. */
  plan: SellPlan | null;
  acts: SellActs | null;
  /** What a vendor can say they buy, to choose from when a card does not say what it is. */
  kinds?: readonly (readonly [key: string, label: string])[];
  /** The map in the saved copy of the show. */
  map?: SellPlan["map"];
  /** Under the round: what else there is to do with the list. */
  children?: ReactNode;
}
const LINK = "font-bold underline decoration-2 underline-offset-4";
const short = (c: SellCard) => [c.name, c.face && cardGradeLine(c.face)].filter(Boolean).join(" ");
function onHash(f: () => void) {
  for (const e of ["hashchange", "popstate", "sell:hash"]) window.addEventListener(e, f);
  return () => { for (const e of ["hashchange", "popstate", "sell:hash"]) window.removeEventListener(e, f); };
}

const soldId = (at: number) => `sold-${at}`;
const goTo = (id: string) => { location.hash = id; };

export function SellRound({ who, slug, plan: server, acts, map, kinds = [], children }: SellRoundProps) {
  const { plan, undoing, tap, calm, waiting, offline, trouble, unsafe } = useSell(who, slug, server);
  // The screen for the vendor is an address, so that the phone's own back button closes it.
  const hash = useSyncExternalStore(onHash, () => location.hash, () => "");
  const [ours, setOurs] = useState(false);
  // Which cards a table may see: what they asked for, until somebody ticks otherwise. The question sent ahead and the screen for them go by the same ticks.
  const [ticks, setTicks] = useState<Readonly<Record<number, readonly string[]>>>({});
  // What was sold a moment ago, with "What did you get?", is what they see once the screen for the vendor is gone: the table they were at may be, too.
  const [just, setJust] = useState<{ at: number; names: string } | null>(null), shut = !hash.startsWith("#show-"), told = useRef(0);
  useEffect(() => {
    // Once: closing the next table's screen without a sale leads nowhere.
    if (!just || !shut || told.current === just.at) return;
    told.current = just.at;
    aloud(`Sold: ${just.names}. Out of My cards.`, soldId(just.at));
  }, [just, shut]);
  if (!plan) return null;
  const live = plan.phase === "live", hall = plan.map ?? map ?? null;
  const n = Object.values(plan.cards).reduce((sum, c) => sum + (c.face ? c.count : 0), 0), lines = Object.values(plan.cards).filter((c) => !c.face).length;
  const table = plan.tables.find((t) => hash === `#show-${t.id}`);
  const open = (t: SellTable) => { setOurs(true); goTo(`show-${t.id}`); };
  const close = () => {
    if (ours) { setOurs(false); history.back(); return; }
    history.replaceState(history.state, "", location.pathname + location.search);
    window.dispatchEvent(new Event("sell:hash"));
  };
  const tickedAt = (t: SellTable) => { const on = ticks[t.id] ?? askedFor(t); return wantedFirst(t).filter((k) => on.includes(k)); };
  const cardsOf = (t: SellTable) => wantedFirst(t).flatMap((k) => plan.cards[k] ?? []);
  const finish = (t: SellTable, things: { key: string; n: number }[]) => {
    if (things.length) {
      const at = Date.now();
      tap?.({ op: "sold", at, things });
      setJust({ at, names: things.flatMap(({ key }) => plan.cards[key]?.name ?? []).join(", ") });
      // On this phone alone, and only where one of them is noted there as bought: a place for what they got.
      noteRound(who, slug, plan.showName, at, things.map(({ key, n }) => ({ card: plan.cards[key]?.face ? Number(key.slice(1)) : null, n, name: plan.cards[key] ? short(plan.cards[key]) : "" })));
    }
    tap?.({ op: "been", table: t.id, keys: Object.keys(plan.cards) });
    close();
  };
  const been = plan.done.every((d) => d.how === "been");
  const all = n + lines, asks = plan.asks ?? [], others = plan.others ?? [];
  const sure = plan.tables.filter((t) => wantedAt(t) !== "none");
  const stops = plan.tables.flatMap((t, i) => (t.onMap ? [{ number: i + 1, booth: t.booth, path: t.path }] : []));
  return (
    <div className="space-y-6" data-sell>
      {all > 0 && (
        <p className="text-lg leading-snug font-bold" aria-live="polite">
          {plan.tables.length === 0 ? (asks.length ? "One question first, then your tables." : plan.done.length ? been ? "You have been to every table that might want these." : "You have crossed off every table that might want these." : "No table here stands out for these.")
            : `${plural(plan.tables.length, "table")} to go to${plan.done.length ? " still" : ""} with ${[n ? plural(n, "card") : "", lines ? `${plural(lines, "line")} you wrote` : ""].filter(Boolean).join(" and ")}.`}
        </p>
      )}
      {sure.length > 0 && sure.length < plan.tables.length && wantedAt(plan.tables[0]) === "none" && (
        <p className="-mt-4 leading-snug wrap-anywhere" data-sure>{sure.map((t) => `${t.vendor} (stop ${plan.tables.indexOf(t) + 1})`).join(" and ")} said they want {sure.every((t) => wantedAt(t) === "all") ? "yours" : "some of yours"}. The stops are in walking order.</p>
      )}
      {asks.length > 0 && <What asks={asks} cards={plan.cards} kinds={kinds} say={acts?.say} />}
      {trouble && <Notice tone="error" className="flex flex-wrap items-center justify-between gap-x-4"><span className="min-w-0 wrap-anywhere">{trouble}</span><button type="button" className="min-h-11 underline underline-offset-4" onClick={calm}>Got it</button></Notice>}
      {waiting > 0 && offline && <Notice>No signal. What you tapped is on this phone and is sent when there is some.</Notice>}
      {unsafe && <Notice tone="error">This phone does not let ShowSwap keep anything, so the round is gone when you leave this page without signal.</Notice>}
      {plan.sold.filter((s) => !undoing.has(s.at)).slice(0, 3).map((s) => (
        <div key={s.at} id={soldId(s.at)} className="flex scroll-mt-20 flex-wrap items-center justify-between gap-x-4 rounded-lg bg-sale-bg px-4 py-1 text-sale-fg">
          <p className="min-w-0 flex-1 basis-40 py-2 leading-snug wrap-anywhere"><b>Sold:</b> {s.names.slice(0, 3).join(", ")}{s.names.length > 3 && ` and ${s.names.length - 3} more`}. Out of My cards.</p>
          <button type="button" className={`min-h-11 shrink-0 ${LINK}`} onClick={() => { tap?.({ op: "undo", at: s.at }); undoRound(who, slug, s.at); }}>Undo<span className="sr-only"> the sale of {s.names[0]}</span></button>
          <span className="basis-full empty:hidden"><GotRound who={who} slug={slug} at={s.at} /></span>
        </div>
      ))}
      {undoing.size > 0 && offline && <p className="text-muted">Undone. The cards are back here when there is signal.</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-5 empty:hidden">
        {plan.tables.length > 0 && <ol className="space-y-5">
          {plan.tables.map((t, i) => (
            <li key={t.id}><Table t={t} number={i + 1} first={i === 0} live={live} plan={plan} acts={acts} ticked={tickedAt(t)} onTick={(keys) => setTicks({ ...ticks, [t.id]: keys })} onShow={() => open(t)} onBeen={() => tap?.({ op: "been", table: t.id, keys: Object.keys(plan.cards), skip: true })} /></li>
          ))}
        </ol>}
        {others.length > 0 && (
          <More label={others.length === 1 ? "Show the one other table that might want these" : `Show the other ${others.length} tables that might want these`}>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface" aria-label="Other tables that might want these">
              {others.map((o) => (
                <li key={o.id} className="px-4 py-2.5 leading-snug"><BoothTag booth={o.booth} /> <a href={`/shows/${plan.slug}/vendors/${o.id}`} className={`inline-flex min-h-11 items-center wrap-anywhere ${LINK}`}>{o.vendor}</a><p className="wrap-anywhere">{o.want}</p></li>
              ))}
            </ul>
          </More>
        )}
        </div>
        {hall && stops.length > 0 && <div className="min-w-0 lg:sticky lg:top-20"><WalkMap showId={plan.showId} map={hall} live={false} done={plan.done.map((d) => d.booth)} start={plan.start} crowd={plan.crowd.length ? plan.crowd : undefined} stops={stops} /></div>}
      </div>

      {plan.loose.length > 0 && (
        <section aria-labelledby="sell-loose">
          <h2 id="sell-loose" className="type-title text-xl">Not worth a trip, but if you pass</h2>
          <p className="mt-1 text-muted">One table might look at these, and it is out of your way.</p>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
            {grouped(plan.loose, (x) => `${x.booth}|${x.vendor}`).map(([, g]) => (
              <li key={g[0].booth + g[0].vendor} className="px-4 py-2.5 leading-snug"><BoothTag booth={g[0].booth} /> <b className="wrap-anywhere">{g[0].vendor}</b>: <span className="wrap-anywhere">{some(g.map((x) => plan.cards[x.key]))}</span></li>
            ))}
          </ul>
        </section>
      )}
      {plan.bag.length > 0 && (
        <section aria-labelledby="sell-bag">
          <h2 id="sell-bag" className="type-title text-xl">These can stay in the bag</h2>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
            {grouped(plan.bag, (x) => x.why).map(([why, g]) => <li key={why} className="px-4 py-2.5 leading-snug"><b>{why}.</b> <span className="wrap-anywhere">{some(g.map((x) => plan.cards[x.key]))}</span></li>)}
          </ul>
        </section>
      )}
      {plan.done.length > 0 && (
        <section aria-labelledby="sell-done">
          <h2 id="sell-done" className="type-title text-xl">{been ? "You have been to" : "Been to or skipped"}</h2>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
            {plan.done.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 px-4 py-1"><BoothTag booth={d.booth} /><span className="min-w-0 flex-1 wrap-anywhere"><b>{d.vendor}</b>{d.how === "skip" && <span className="text-muted">, skipped</span>}</span><button type="button" className={`min-h-11 ${LINK}`} onClick={() => tap?.({ op: "back", table: d.id })}>Put back<span className="sr-only"> {d.vendor}</span></button></li>
            ))}
          </ul>
        </section>
      )}
      {children}
      {table && <ShowCards key={table.id} vendor={table.vendor} cards={cardsOf(table)} first={tickedAt(table)} onClose={close} onNothing={() => finish(table, [])} onSold={(things) => finish(table, things)} />}
    </div>
  );
}
const ASK_AT_ONCE = 5;
/** Cards that say too little to know who wants them. A few at a time, and never "leave it in the bag". */
/** What an old card can be, when only its sport is missing. */
const SPORTS = ["football", "basketball", "baseball", "hockey", "soccer", "racing", "wrestling", "non sport"];
function What({ asks, cards, kinds, say }: { kinds: NonNullable<SellRoundProps["kinds"]>; asks: NonNullable<SellPlan["asks"]>; cards: SellPlan["cards"]; say?: Act }) {
  const all = kinds.map(([value, label]) => ({ value, label })), years = all.filter((o) => o.value.startsWith("pokemon")), sports = all.filter((o) => SPORTS.includes(o.value));
  const now = [...asks].sort((a, b) => Number(a.years) - Number(b.years)).slice(0, ASK_AT_ONCE), more = asks.length - now.length;
  return (
    <section aria-labelledby="sell-what" className="max-w-2xl rounded-xl border border-line bg-surface p-4" data-sell-what>
      <h2 id="sell-what" className="type-title text-xl">{asks.length === 1 ? "What is this one?" : "What are these?"}</h2>
      <p className="mt-1 leading-snug">{asks.length === 1 ? "The name alone does not say who would want it." : "The names alone do not say who would want them."}</p>
      {say ? (
        <ActionForm key={now.map((a) => a.key).join()} action={say} className="mt-3 space-y-3">
          {now.map((a) => <Select key={a.key} label={<span className="wrap-anywhere">{cards[a.key]?.name}</span>} name={`kind-${a.key}`} defaultValue="" options={[{ value: "", label: a.years ? "From which years?" : a.sport ? "Sport?" : "Choose what it is" }, ...(a.years ? years : a.sport ? sports : all)]} />)}
          <SubmitButton block pendingLabel="Finding tables…">Find the tables</SubmitButton>
          {more > 0 && <p className="text-sm text-muted">Then {more} more.</p>}
        </ActionForm>
      ) : <p className="mt-2 wrap-anywhere">{now.map((a) => cards[a.key]?.name).join(", ")}. You can say it when there is signal.</p>}
    </section>
  );
}
function grouped<T>(list: readonly T[], key: (x: T) => string): [string, T[]][] {
  const by = new Map<string, T[]>();
  for (const x of list) by.set(key(x), [...(by.get(key(x)) ?? []), x]);
  return [...by];
}
const SOME = 6;
const some = (cards: (SellCard | undefined)[]) => { const c = cards.filter((x) => x !== undefined); return `${c.slice(0, SOME).map(short).join(", ")}${c.length > SOME ? ` and ${c.length - SOME} more` : ""}`; };

/** Cards for one table, best first. */
function Pile({ title, cards }: { title: string; cards: readonly SellCard[] }) {
  const top = cards.slice(0, ON_TOP), rest = cards.slice(ON_TOP);
  if (!top.length) return null;
  return (
    <>
      <h3 className="mt-3 font-bold">{title}</h3>
      <ul className="mt-1 leading-snug">{top.map((c) => <li key={c.key} className="py-0.5 wrap-anywhere">{c.count > 1 && `${c.count} × `}<b>{short(c)}</b>{c.face && cardSetName(c.face) && <span className="text-muted"> {cardSetName(c.face)}</span>}</li>)}</ul>
      {rest.length > 0 && <details><summary className={`flex min-h-11 w-fit items-center ${LINK}`}>And {rest.length} more</summary><ul className="leading-snug">{rest.map((c) => <li key={c.key} className="py-0.5 wrap-anywhere">{c.count > 1 && `${c.count} × `}{short(c)}{c.face && <span className="text-muted"> {cardSetName(c.face)}</span>}</li>)}</ul></details>}
    </>
  );
}
function Table({ t, number, first, live, plan, acts, ticked, onTick, onShow, onBeen }: { ticked: string[]; onTick: (keys: string[]) => void; t: SellTable; number: number; first: boolean; live: boolean; plan: SellPlan; acts: SellActs | null; onShow: () => void; onBeen: () => void }) {
  const of = (keys: readonly string[]) => keys.flatMap((k) => plan.cards[k] ?? []), cards = of(t.cards), also = of(t.also);
  const says = stopSays(t, !first), piles = pilesOf(t);
  const wanted = of(piles?.wanted ?? []), look = of(piles?.look ?? []), wantedToo = of(piles?.wantedToo ?? []), rest = piles ? of(piles.rest) : also;
  return (
    <section aria-label={`${number}: ${t.vendor}`} className={first ? "rounded-xl border-2 border-line-strong bg-surface shadow-case" : "rounded-xl border border-line bg-surface"} data-sell-table={t.id}>
      <div className="p-4 md:p-5">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <span className="type-number grid size-9 shrink-0 place-items-center rounded-full bg-[#171500] text-lg text-[#ffe23d] ring-1 ring-line-strong">{number}</span>
          <div className="min-w-0 flex-1 basis-40">
            <h2 className="type-title text-xl wrap-anywhere"><a href={`/shows/${plan.slug}/vendors/${t.id}`} className="underline-offset-4 hover:underline">{t.vendor}</a></h2>
            <p className="mt-1 flex flex-wrap items-center gap-2"><BoothTag booth={t.booth} /><AwayTag away={t.away} /></p>
          </div>
        </div>
        <p className="mt-3 leading-snug wrap-anywhere" data-stop-says><b>{says.want}</b>{says.trade && ` ${says.trade}`}{says.back && ` ${says.back}`}</p>
        {t.again && <p className="mt-1.5 leading-snug" data-again>You were done with this table. {t.cards.length + t.also.length === 1 ? "This card was" : "These cards were"} not on your list then.</p>}
        {t.quote && <p className="mt-3 text-lg leading-snug wrap-anywhere">“{t.quote}”</p>}
        {t.reason && <p className={t.quote ? "mt-1 text-sm text-muted wrap-anywhere" : "mt-3 leading-snug wrap-anywhere"}>{t.reason}.</p>}
        {t.timing && <p className="mt-1.5 font-bold">{t.timing}</p>}
        {live && t.steps.length > 0 && (first
          ? <ol className="mt-3 space-y-1 rounded-lg bg-sunken px-3 py-2.5 font-semibold">{t.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          : <details className="mt-1"><summary className={`flex min-h-11 w-fit items-center ${LINK}`}>How to get there</summary><ol className="space-y-1">{t.steps.map((s, i) => <li key={i}>{s}</li>)}</ol></details>)}

        {!piles ? <Pile title={cards.length === 0 ? "A second opinion on what is left:" : cards.length === 1 ? "Have this one on top:" : `Have these ${Math.min(cards.length, ON_TOP)} on top:`} cards={cards.length ? cards : also} />
          : (
            <>
              <Pile title={wanted.length === 1 ? "They asked for this one. Have it on top:" : `They asked for these ${wanted.length}. Have them on top:`} cards={wanted} />
              <Pile title={`${cards.length ? "They will only have a look at" : "For a second opinion, they will only have a look at"} ${look.length === 1 ? "this one" : `these ${look.length}`}:`} cards={look} />
            </>
          )}
        {cards.length > 0 && wantedToo.length > 0 && <p className="mt-2 leading-snug wrap-anywhere">They asked for <b>{some(wantedToo)}</b> too. Show {wantedToo.length === 1 ? "it" : "them"} here if another table did not take {wantedToo.length === 1 ? "it" : "them"}.</p>}
        {cards.length > 0 && rest.length > 0 && <p className="mt-2 text-sm text-muted wrap-anywhere">{piles ? `They will only have a look at ${rest.length === 1 ? short(rest[0]) : `${rest.length} more`}, if another table did not take ${rest.length === 1 ? "it" : "them"}.` : `If another table did not take ${rest.length === 1 ? "it" : "them"}, show ${rest.length === 1 ? short(rest[0]) : `${rest.length} more`} here too.`}</p>}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={onShow} variant={first ? "primary" : "secondary"} className="min-w-0 flex-1 basis-52" aria-label={`Show the cards to ${t.vendor}`}>Show them the cards</Button>
          {live && <Button variant="ghost" className="px-3!" onClick={onBeen}>Skip<span className="sr-only"> {t.vendor}</span></Button>}
        </div>
        {(acts || t.ask) && <Ask t={t} cards={of(wantedFirst(t)).slice(0, MAX_AHEAD)} ticked={ticked} onTick={onTick} acts={acts} />}
      </div>
    </section>
  );
}
function Ask({ t, cards, ticked, onTick, acts }: { t: SellTable; cards: SellCard[]; ticked: string[]; onTick: (keys: string[]) => void; acts: SellActs | null }) {
  const back = acts && <ActionForm action={acts.takeBack.bind(null, t.id) as Act}><SubmitButton variant="ghost" size="sm" className="-ml-3 min-h-11!">Take it back</SubmitButton></ActionForm>;
  if (t.ask === "yes") return <div className="mt-3 rounded-lg bg-sale-bg px-4 py-2.5 text-sale-fg"><p className="font-bold">They say: bring it over.</p>{back}</div>;
  if (t.ask === "no") return <p className="mt-3 rounded-lg bg-sunken px-4 py-2.5 font-bold">They say: not today.</p>;
  if (t.ask === "asked") return <div className="mt-3 rounded-lg bg-sunken px-4 py-2.5"><p>You asked. No answer yet, and you can walk over anyway.</p>{back}</div>;
  const on = cards.filter((c) => ticked.includes(c.key)), keys = on.map((c) => c.key);
  return (
    <details className="mt-1" data-ask-ahead>
      <summary className={`flex min-h-11 w-fit items-center ${LINK}`}>Ask them first</summary>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {cards.map((c) => (
          <li key={c.key}>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
              <input type="checkbox" className="size-6 shrink-0 accent-primary" checked={keys.includes(c.key)} onChange={() => onTick(keys.includes(c.key) ? ticked.filter((k) => k !== c.key) : [...ticked, c.key])} />
              <span className="min-w-0 leading-snug wrap-anywhere"><b>{short(c)}</b>{c.face && cardSetName(c.face) && <span className="text-muted"> {cardSetName(c.face)}</span>}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-2 leading-snug wrap-anywhere" aria-live="polite">{on.length ? <>{t.vendor} then sees your name and: <b>{on.map(short).join(", ")}</b>.</> : `Tick what ${t.vendor} may see. They then see that and your name.`}</p>
      <p className="mt-1 leading-snug">Nobody else does, and you can take it back. If you don’t ask, they know nothing until you stand there.</p>
      {!on.length ? <Button variant="secondary" size="sm" className="mt-2 min-h-11!" disabled>Tick a card to ask about it</Button>
        : <ActionForm action={acts!.ask.bind(null, t.id, keys) as Act} className="mt-2"><SubmitButton variant="secondary" size="sm" className="min-h-11!" pendingLabel="Asking…">Ask if I should bring {on.length > 1 ? "them" : "it"} over</SubmitButton></ActionForm>}
    </details>
  );
}
