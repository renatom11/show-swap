import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { toId, toIds, type SearchParams } from "@/app/cards/_lib/options";
import { CopyList } from "@/app/sets/_components/CopyList";
import { AwayTag } from "@/components/away/AwayTag";
import { BoothTag } from "@/components/BoothTag";
import { CardRow } from "@/components/CardTile";
import { FindBooth } from "@/components/floormap/FindBooth";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState, Notice, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import {
  MAX_TICKED, countMyCards, getCard, getShowBySlug, getShowMap, getTradeUp, listMyCards, ownValues, tradeUpDream, tradeUpDreams, unavailableCollectionCards,
  type TradeUpStep, type TradeUpView,
} from "@/lib/data";
import { showPhase } from "@/lib/format";
import { YOU_COULD_SAY } from "@/lib/say/common";
import { GET_IT_BY_TRADES, and, ladderLine, sayThis } from "@/lib/trade-up/words";
import type { Card, Show } from "@/lib/types";
import { one } from "../../../_lib/form";
import { refreshPricesLater } from "../../../_lib/prices";
import { keepAction, refusedAction, startAction, stopAction, tradedAction } from "./actions";
import { SearchMine } from "./SearchMine";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Trade up at ${show.name}` : "Show not found", robots: { index: false, follow: false } };
}
const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
/** Cards of theirs on one page of the list. */
const LISTED = 40;
const BOX = "divide-y divide-line rounded-xl border border-line bg-surface";

async function TradeUpPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser(), sp = await searchParams;
  const base = `/shows/${show.slug}`, here = `${base}/trade-up`, card = toId(one(sp.card)), again = one(sp.new) !== "";
  let body: ReactNode, back = { href: base, label: show.name };
  if (showPhase(show) === "past") {
    body = <EmptyState className="mt-6" title="This show is over" action={<Button href={ROUTES.shows}>Find the next one</Button>}>A plan is for one show, and ends with it.</EmptyState>;
  } else if (!user) {
    body = (
      <>
        <Intro />
        <div className="mt-6 flex flex-wrap gap-3">
          <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(card ? `${here}?card=${card}` : here)}`} size="lg">Sign in to start</Button>
          <Button href={`${ROUTES.signUp}?next=${encodeURIComponent(card ? `${here}?card=${card}` : here)}`} variant="secondary" size="lg">Create an account</Button>
        </div>
      </>
    );
  } else {
    const view = getTradeUp(user.id, show.id);
    if (view && (card || again)) back = { href: here, label: "Your plan" };
    if (card) body = <Tick show={show} userId={user.id} card={card} view={view} here={here} q={one(sp.q).trim().slice(0, 100)} have={toIds([sp.have ?? []].flat(), MAX_TICKED * 4)} />;
    else if (view && !again) body = <Plan show={show} view={view} here={here} />;
    else body = <Dreams show={show} userId={user.id} here={here} base={base} />;
  }
  return (
    <div className="page max-w-3xl!">
      <p className="mb-1"><Link href={back.href} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{back.label}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Trade up</h1>
      {body}
    </div>
  );
}

function Intro() {
  return <p className="mt-3 text-lg leading-snug">Pick the card you dream of here and tick what you would part with. ShowSwap looks for one to three trades that lead there. Each is with a table that looks for what you bring, and each is worth making even if you stop after it.</p>;
}

/** Nothing picked yet: cards here from their want list. */
function Dreams({ show, userId, here, base }: { show: Show; userId: number; here: string; base: string }) {
  const dreams = tradeUpDreams(userId, show.id);
  return (
    <>
      <Intro />
      <h2 className="type-title mt-6 text-xl">{dreams.length ? "On your want list, and open to a trade here" : "Which card do you dream of?"}</h2>
      {dreams.length > 0 && (
        <ul className={`mt-3 ${BOX}`}>
          {dreams.map(({ entry, value }) => <li key={entry.show_card_id}><CardRow card={entry} value={value} booth={entry.booth} vendor_name={entry.vendor_name} href={`${here}?card=${entry.show_card_id}`} /></li>)}
        </ul>
      )}
      <p className="mt-4">{dreams.length ? "Another one? " : "Nothing on your want list is open to a trade here right now. "}Open any card that is marked for trade and tap “{GET_IT_BY_TRADES}”.</p>
      <p className="mt-3"><Button href={base} variant="secondary">Search the cards here</Button></p>
    </>
  );
}

const rank = (c: Card) => (c.intent === "for_trade" || c.intent === "sale_or_trade" ? 0 : c.intent === "for_sale" ? 1 : 2);
/** The dream is picked: what would they part with? */
function Tick({ show, userId, card, view, here, q, have }: { show: Show; userId: number; card: number; view: TradeUpView | null; here: string; q: string; have: number[] }) {
  const dream = tradeUpDream(userId, show.id, card);
  if (!dream || dream.shut) {
    return <EmptyState className="mt-6" title={dream ? `${dream.entry.name} ${dream.shut}` : "That card is not at this show any more"} action={<Button href={`${here}?new=1`}>Pick another card</Button>}>It has to be open to a trade, and at the show.</EmptyState>;
  }
  const total = countMyCards(userId), ticked = new Set(have.length || q ? have : view?.have.filter((h) => !h.gone).map((h) => h.card.id));
  const mine = total ? listMyCards(userId, { limit: 2000, q }).filter((c) => c.quantity > 0 && !ticked.has(c.id)).sort((a, b) => rank(a) - rank(b)) : [];
  const first = ticked.size ? view?.have.map((h) => h.card).filter((c) => ticked.has(c.id)) ?? [] : [], rest = [...ticked].filter((id) => !first.some((c) => c.id === id));
  const others = rest.map((id) => getCard(id)).filter((c) => c !== null && c.owner_id === userId) as Card[];
  const listed = mine.slice(0, LISTED), busy = unavailableCollectionCards(listed.map((c) => c.id)), shown = [...first, ...others, ...listed.filter((c) => !busy.has(c.id))], values = ownValues(shown.map((c) => c.id), userId);
  refreshPricesLater([dream.entry.id, ...shown.map((c) => c.id)]);
  return (
    <>
      <h2 className="mt-4 text-sm font-bold">You dream of</h2>
      <div className={`mt-1 ${BOX}`}><CardRow card={dream.entry} value={dream.value} booth={dream.entry.booth} vendor_name={dream.entry.vendor_name} /></div>
      <h2 className="type-title mt-6 text-xl">What would you part with?</h2>
      {total === 0 ? (
        <p className="mt-2">You have no cards on ShowSwap yet. <Link href="/cards/import" className="font-bold underline underline-offset-4">Import your collection</Link> or <Link href="/cards/new" className="font-bold underline underline-offset-4">add a card</Link>, then come back.</p>
      ) : (
        <>
          <p className="mt-1 mb-3 text-muted">Tick up to {MAX_TICKED}. Nobody else sees this.</p>
          <SearchMine here={here} card={card} q={q} />
          <ActionForm action={startAction.bind(null, show.id, card)} className="mt-3">
            <ul className={BOX}>
              {shown.map((c) => (
                <li key={c.id}>
                  <CardRow card={c} value={values[c.id]} leading={<label className="-m-2 flex size-11 cursor-pointer items-center justify-center"><input type="checkbox" name="have" value={c.id} defaultChecked={ticked.has(c.id)} className="size-6 accent-primary" aria-label={`Part with ${c.name}`} /></label>} />
                </li>
              ))}
            </ul>
            {!shown.length && <p className="mt-3">{q ? `No card of yours matches “${q}”.` : "None of your cards can be given away right now."}</p>}
            {mine.length > LISTED && <p className="mt-2 text-sm text-muted">The first {LISTED} of {q ? "the matches" : `your ${total.toLocaleString("en-US")}`}. Search for the others: what you ticked stays ticked.</p>}
            {shown.length > 0 && <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 mt-3 border-t border-line bg-bg py-3 md:bottom-0"><SubmitButton block size="lg" pendingLabel="Looking for a way…">Find a way</SubmitButton></div>}
          </ActionForm>
        </>
      )}
    </>
  );
}

function Plan({ show, view, here }: { show: Show; view: TradeUpView; here: string }) {
  const { dream, rungs, steps, open } = view, cardId = dream.entry?.show_card_id, edit = cardId && `${here}?card=${cardId}`;
  refreshPricesLater([...(dream.entry ? [dream.entry.id] : []), ...steps.map((s) => s.get.id), ...view.have.map((h) => h.card.id)]);
  if (view.done) return <Done show={show} view={view} here={here} />;
  return (
    <>
      <p className="mt-2 text-lg leading-snug wrap-anywhere">Your dream: <b>{dream.name}</b>{dream.entry && <> at {dream.entry.vendor_name}</>}.</p>
      {rungs.length > 0 && <p className="mt-1 leading-snug wrap-anywhere" data-ladder>So far: {rungs.map((r) => `${and(r.gave)} for ${and(r.got)}`).join(", then ")}.</p>}
      {view.changed && (
        <Notice className="mt-4">
          <p className="wrap-anywhere">{view.changed}. {steps.length > 0 ? "So here is another way." : ""}</p>
          <ActionForm action={keepAction.bind(null, show.id)} className="mt-2"><SubmitButton variant="secondary" size="sm" className="min-h-11!">Got it</SubmitButton></ActionForm>
        </Notice>
      )}
      {view.claim.length > 0 ? (
        <section className="mt-5 rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case md:p-5">
          <h2 className="type-title text-xl wrap-anywhere">You traded for {and(view.claim.map((c) => c.name))}</h2>
          <p className="mt-1">The table says you swapped the cards. If that is right, put {view.claim.length === 1 ? "it" : "them"} in My cards, and ShowSwap works out what comes next.</p>
          <ActionForm action={tradedAction.bind(null, show.id, 0)} className="mt-4"><SubmitButton block size="lg">Yes, add to My cards</SubmitButton></ActionForm>
        </section>
      ) : view.none ? (
        <section className="mt-5 rounded-xl border border-line bg-surface p-4 md:p-5" data-none>
          <h2 className="type-title text-xl wrap-anywhere">{view.none.why}</h2>
          <p className="mt-2 leading-snug wrap-anywhere">{view.none.tip}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {edit && <Button href={edit}>Tick other cards</Button>}
            <Button href={`${here}?new=1`} variant={edit ? "secondary" : "primary"}>Pick another card</Button>
          </div>
        </section>
      ) : steps[0] && <Now show={show} step={steps[0]} number={rungs.length + 1} of={rungs.length + steps.length} open={open} />}
      {steps.length > 1 && (
        <details className="mt-4 rounded-xl border border-line bg-surface px-4" data-later>
          <summary className="flex min-h-12 cursor-pointer items-center py-2 font-bold">Then {steps.length === 2 ? "one more trade" : `${steps.length - 1} more trades`} to {dream.name}</summary>
          <ol className="space-y-4 pb-4">
            {steps.slice(1).map((s) => (
              <li key={s.get.show_card_id} className="leading-snug wrap-anywhere">
                <p><b>{and(s.give.map((g) => g.card.name))}</b> to {s.vendor} <BoothTag booth={s.booth} /> for <b>{s.get.name}</b>{s.value && `, ${s.compare[0].toLowerCase()}${s.compare.slice(1)}`}.{s.value && s.own && ` ${s.own}.`}</p>
                <p className="text-sm text-muted">{reasons(s)}.</p>
              </li>
            ))}
          </ol>
          <p className="border-t border-line py-3 text-sm text-muted">Worked out again after every trade, from the cards you hold then.</p>
        </details>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 border-t border-line pt-3">
        {edit && !view.none && <Link href={edit} className={LINK}>Change what I would part with</Link>}
        {!view.none && <Link href={`${here}?new=1`} className={LINK}>Pick another card</Link>}
        <ActionForm action={stopAction.bind(null, show.id)}><SubmitButton variant="ghost" size="sm" className="-ml-3 min-h-11!">Forget this plan</SubmitButton></ActionForm>
      </div>
      <p className="mt-2 text-sm text-muted">Only you see this plan. A table gets an ordinary trade offer when you tap “We traded”, and nothing about where it leads. The plan is deleted after the show.</p>
    </>
  );
}

/** "Umbreon: on their want list. Gengar: they say they buy Pokémon, 1999 to 2003" */
function reasons(s: TradeUpStep): string {
  const by = new Map<string, string[]>();
  for (const g of s.give) by.set(g.why, [...(by.get(g.why) ?? []), g.card.name]);
  return [...by].map(([why, names]) => `${and(names)}: ${why}`).join(". ");
}

function Now({ show, step, number, of, open }: { show: Show; step: TradeUpStep; number: number; of: number; open: TradeUpView["open"] }) {
  const get = step.get, base = `/shows/${show.slug}`, traded = tradedAction.bind(null, show.id, get.show_card_id), out = open && open.status !== "declined";
  return (
    <section aria-labelledby="now" className="mt-5 rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case md:p-5" data-now>
      <p className="text-sm font-bold text-muted">{of === 1 ? "One trade" : `Trade ${number} of ${of}`}</p>
      <h2 id="now" className="type-title text-2xl wrap-anywhere">Go to <Link href={`${base}/vendors/${step.show_vendor_id}`} className="underline decoration-2 underline-offset-4">{step.vendor}</Link></h2>
      <p className="mt-2 flex flex-wrap items-center gap-2"><BoothTag card booth={step.booth} /><AwayTag away={step.away ?? undefined} />{step.when && <span className="font-bold">{step.when}.</span>}</p>

      <h3 className="mt-4 font-bold">Bring</h3>
      <ul className="-mx-3 divide-y divide-line md:-mx-4">
        {step.give.map((g) => (
          <li key={g.card.id} className="pb-2">{/* Whatever My cards says it is for: here it is offered. */}<CardRow card={{ ...g.card, intent: "for_trade" }} value={g.value} className="pb-1!" /><p className="px-3 text-sm font-bold md:px-4" data-why>{g.why[0].toUpperCase() + g.why.slice(1)}</p></li>
        ))}
      </ul>
      <h3 className="mt-3 font-bold">For their</h3>
      <div className="-mx-3 md:-mx-4"><CardRow card={get} value={step.value} location={get.location} href={`${base}/cards/${get.show_card_id}`} /></div>
      <p className="mt-2 font-bold" data-compare>{step.compare}.</p>
      {step.own && <p className="text-sm" data-own>{step.own}.</p>}
      <p className="mt-3 rounded-lg bg-sunken px-4 py-3 leading-snug wrap-anywhere"><span className="block text-sm font-bold text-muted">{YOU_COULD_SAY}</span>“{sayThis(step.give.map((g) => g.card.name), get.name)}”</p>

      <Notice className="mt-4">Make this trade only if you would be happy to stop here.</Notice>
      {open && (
        <p className="mt-4 leading-snug" data-open>
          {open.status === "accepted" ? `${step.vendor} said yes. When you have swapped the cards they tap “Trade done”, and the next step opens here.`
            : open.status === "declined" ? `${step.vendor} said no to this on their phone.`
            : open.byMe ? `${step.vendor} has the trade on their phone. Ask them to accept it, and to tap “Trade done” when you have swapped the cards.` : `${step.vendor} sent back different cards. Look at those first.`}{" "}
          <Link href={`/inbox/${open.thread_id}`} prefetch={false} className="font-bold underline decoration-2 underline-offset-4">Open the trade</Link>
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-start gap-2">
        <ActionForm action={traded} className="min-w-0 flex-1 basis-52"><SubmitButton block size="lg" pendingLabel="One moment…">{out ? "They did, go on" : "We traded"}</SubmitButton></ActionForm>
        {open?.status !== "accepted" && <ActionForm action={refusedAction.bind(null, show.id, get.show_card_id)}><SubmitButton variant="secondary" size="lg" pendingLabel="Looking for a way…">They said no</SubmitButton></ActionForm>}
      </div>
      {!out && <p className="mt-2 text-sm text-muted">“We traded” sends {step.vendor} the trade to confirm on their phone. Then both collections are right.</p>}
      <FindBooth map={getShowMap(show.id)} booth={step.booth} slug={show.slug} className="mt-5" />
    </section>
  );
}

function Done({ show, view, here }: { show: Show; view: TradeUpView; here: string }) {
  const { rungs, dream } = view, line = rungs.length ? ladderLine(rungs[0].gave, dream.name, rungs.length) : "";
  return (
    <section className="mt-5 rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case md:p-5" data-done>
      <h2 className="type-title text-2xl wrap-anywhere">You have it: {dream.name}</h2>
      {line && <p className="mt-2 text-lg leading-snug wrap-anywhere">{line}.</p>}
      {rungs.length > 1 && <ol className="mt-2 list-decimal space-y-1 pl-6">{rungs.map((r, i) => <li key={i} className="wrap-anywhere">{and(r.gave)} for {and(r.got)}</li>)}</ol>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {line && <CopyList label="Copy this to share" text={`${line}, at ${show.name}.\n${rungs.map((r) => `${and(r.gave)} for ${and(r.got)}`).join("\n")}`} />}
        <Button href={`${here}?new=1`} variant="secondary">Dream of another card</Button>
      </div>
      {line && <p className="mt-3 text-sm text-muted">What you copy has the names of the cards and of the show, no values and no tables.</p>}
    </section>
  );
}

export default withWord(TradeUpPage);
