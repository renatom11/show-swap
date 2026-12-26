import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { one } from "@/app/_lib/form";
import type { SearchParams } from "@/app/cards/_lib/options";
import { TradeCardRow } from "@/app/trades/_components/TradeSide";
import { BinderWatch } from "@/components/binders/BinderWatch";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { HallForm } from "@/components/shopping/HallForm";
import { MissingNote } from "@/components/missing/MissingNote";
import { PutOut } from "@/components/passport/PutOut";
import { QrCode } from "@/components/signs/QrCode";
import { Button, EmptyState, Input, Notice, Panel, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { balanceWords } from "@/lib/binders/suggest";
import { isAsked, isOwn } from "@/lib/pricing/types";
import { CODE_MINUTES, MAX_SHOWN, binderNews, getBinders, getShowBySlug, noticesForCards, putOutPlaces, sawMissing, type BinderCard, type BinderView } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { answerAction, closeAction, hideSaleAction, joinAction, openAction, pickAction, showSaleAction, swappedAction } from "./actions";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  // The address may have a code in it: nobody lists it, and no other site is told.
  return { title: show ? `Two binders at ${show.name}` : "Show not found", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
type Action = Parameters<typeof HallForm>[0]["action"];
function Move({ action, children, ...rest }: { action: Action; children: string } & Omit<Parameters<typeof SubmitButton>[0], "children">) {
  return <HallForm action={action}><SubmitButton pendingLabel="One moment…" {...rest}>{children}</SubmitButton></HallForm>;
}

async function BindersPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser();
  const base = `/shows/${show.slug}`, here = `${base}/binders`, phase = showPhase(show);
  const code = (one((await searchParams).code) ?? "").replace(/[^0-9a-z]/gi, "").slice(0, 12);
  const view: BinderView = user ? getBinders(user.id, show.id) : { state: "none", closed: false };
  let body: ReactNode;
  if (phase !== "live") {
    body = <EmptyState className="mt-5" title={phase === "past" ? "This show is over" : "This opens on the first day of the show"} action={<Button href={base}>Back to the show</Button>}>It is for two people who sit at the same table.</EmptyState>;
  } else if (!user) {
    body = (
      <>
        <p className="mt-3 text-lg">{code ? "The person next to you wants to compare binders." : "Sitting down with another collector?"} Your phones look through both collections at once and show only the cards that matter to you two.</p>
        <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(code ? `${here}?code=${code}` : here)}`} size="lg" block className="mt-5">Sign in to start</Button>
        <p className="mt-3 text-muted">No account yet? <Link href={`${ROUTES.signUp}?next=${encodeURIComponent(code ? `${here}?code=${code}` : here)}`} className={LINK}>Create one</Link></p>
      </>
    );
  } else if (code) body = <Scanned showId={show.id} code={code} here={here} />;
  else if (view.state === "code") body = <Showing view={view} showId={show.id} link={`${siteOrigin(await headers()) ?? ""}${here}?code=${view.code}`} />;
  else if (view.state === "asked") body = <Asked view={view} showId={show.id} />;
  else if (view.state === "open") body = <Swap view={view} showId={show.id} userId={user.id} />;
  else if (view.state === "done") body = <Done view={view} showId={show.id} userId={user.id} />;
  else body = <Start showId={show.id} closed={view.closed} />;
  return (
    <div className="page-narrow">
      <p className="mb-1"><Link href={base} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Two binders</h1>
      {user && !code && (view.state === "code" || view.state === "asked" || view.state === "open") && <BinderWatch href={`${base}/live`} version={binderNews(user.id)} />}
      {body}
    </div>
  );
}

function WhatTheySee() {
  return (
    <details className="mt-2">
      <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">What the other person sees of you</summary>
      <div className="space-y-2 pb-2">
        <p>Your name, and at most {MAX_SHOWN} cards. Each is one you marked for trade, and is on their want list or missing from a set of theirs.</p>
        <p>They never see your personal collection, your notes, what you paid, the rest of your want list, or how many other cards you have. When they look for a card that you marked for sale only, just you are told, and you decide. Nothing is shown before both of you have said yes, each on your own phone.</p>
      </div>
    </details>
  );
}

function Begin({ showId }: { showId: number }) {
  return (
    <Panel className="mt-4">
      <Move action={openAction.bind(null, showId)} size="lg" block>Show my code</Move>
      <HallForm action={joinAction.bind(null, showId, "")} className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4">
        <Input name="code" label="Or type the code on their phone" required maxLength={12} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="min-w-0 flex-1 basis-40" />
        <SubmitButton variant="secondary" pendingLabel="One moment…">Compare binders</SubmitButton>
      </HallForm>
      <WhatTheySee />
    </Panel>
  );
}

function Start({ showId, closed }: { showId: number; closed: boolean }) {
  return (
    <>
      {closed && <Notice className="mt-4">The two binders were closed. Nothing was swapped.</Notice>}
      <p className="mt-3 text-lg">Sitting down with another collector? Your phones look through both collections at once, show only the cards that matter to you two, and suggest a fair swap.</p>
      <Begin showId={showId} />
    </>
  );
}

function Scanned({ showId, code, here }: { showId: number; code: string; here: string }) {
  return (
    <>
      <p className="mt-3 text-lg">The person next to you wants to compare binders. You both see only the cards that matter to you two.</p>
      <Panel className="mt-5">
        <Move action={joinAction.bind(null, showId, code)} size="lg" block>Yes, compare binders</Move>
        <WhatTheySee />
      </Panel>
      <p className="mt-3"><Link href={here} className={LINK}>Not now</Link></p>
    </>
  );
}

function Showing({ view, showId, link }: { view: Extract<BinderView, { state: "code" }>; showId: number; link: string }) {
  return (
    <>
      <section className="mt-5 rounded-2xl border border-line bg-surface p-5 text-center">
        <p className="text-lg">The other person scans this with their camera:</p>
        <QrCode value={link} label="Code to compare binders" className="mx-auto mt-3 w-full max-w-60" />
        <p className="mt-3">or opens Two binders at this show and types</p>
        <p className="type-number text-[min(2.5rem,11vw)] leading-tight tracking-widest">{view.code}</p>
        <p className="mt-2 text-sm text-muted">It works once, for {CODE_MINUTES} minutes. You are asked before anything is shown.</p>
      </section>
      <div className="mt-3"><Move action={closeAction.bind(null, showId, view.id)} variant="ghost">Cancel</Move></div>
    </>
  );
}

function Asked({ view, showId }: { view: Extract<BinderView, { state: "asked" }>; showId: number }) {
  const no = closeAction.bind(null, showId, view.id);
  return (
    <section aria-live="polite" className="felt mt-5 rounded-2xl p-5 md:p-6">
      {view.guest !== null ? (
        <>
          <p className="text-xl leading-snug font-bold wrap-anywhere">{view.guest} wants to compare binders with you.</p>
          <p className="mt-3 text-lg">Does their phone show this number?</p>
          <p className="type-display text-6xl leading-tight">{view.pin}</p>
          <div className="mt-3 flex flex-wrap items-start gap-3">
            <Move action={answerAction.bind(null, showId, view.id)} size="lg">Yes, compare</Move>
            <Move action={no} size="lg" variant="secondary">No</Move>
          </div>
        </>
      ) : (
        <>
          <p className="text-xl leading-snug font-bold">Show them this number:</p>
          <p className="type-display text-6xl leading-tight">{view.pin}</p>
          <p className="mt-2 text-lg">They check it on their phone and say yes. Then you both see the cards.</p>
          <div className="mt-4"><Move action={no} variant="secondary">Cancel</Move></div>
        </>
      )}
    </section>
  );
}

const weigh = (cards: readonly BinderCard[]) => cards.map((c) => ({ id: c.card.id, cents: c.value?.cents ?? null, own: isOwn(c.value), asked: isAsked(c.value) }));

function Swap({ view, showId, userId }: { view: Extract<BinderView, { state: "open" }>; showId: number; userId: number }) {
  const { mine, theirs, other } = view;
  const close = <div className="mt-6"><Move action={closeAction.bind(null, showId, view.id)} variant="ghost">{mine.length + theirs.length ? "Close, swap nothing" : "Close"}</Move></div>;
  const sale = <SaleOnly view={view} showId={showId} />;
  if (!mine.length && !theirs.length) {
    return (
      <>
        {sale}
        <EmptyState className="mt-5" title="No match among the cards for trade" action={<><Button href={ROUTES.wants} variant="secondary">My want list</Button><Button href={ROUTES.myCards} variant="secondary">My cards</Button></>}>
          {NONE_OF_THEIRS} {!view.offer.length && <>{noneOfYours(other)} </>}This page follows when one of you changes a card or a want list. There may be more in the binders themselves.
        </EmptyState>
        {close}
      </>
    );
  }
  const ins = [mine, theirs].map((l) => l.filter((c) => c.in)), picked = ins[0].length + ins[1].length;
  // As in a trade: whoever would get the slab reads it before they say yes.
  const notices = [...noticesForCards(userId, theirs.map((c) => c.card.id)).values()];
  sawMissing(userId, notices.map((n) => n.id));
  const { line, note } = balanceWords(weigh(ins[0]), weigh(ins[1]), other);
  return (
    <>
      <p className="mt-3 text-lg leading-snug wrap-anywhere">
        {mine.length ? <>{other} is looking for <b>{plural(mine.length, "card")}</b> that you show for trade.</> : !view.offer.length && noneOfYours(other)}{" "}
        {theirs.length ? <>You are looking for <b>{plural(theirs.length, "card")}</b> that {other} shows for trade.</> : NONE_OF_THEIRS}
      </p>
      {sale}
      <section aria-live="polite" className="felt mt-4 rounded-2xl p-5 md:p-6">
        <p className="text-xl leading-snug font-bold wrap-anywhere">{line}</p>
        {note && <p className="mt-1">{note}</p>}
        <p className="mt-1 text-on-felt-muted">{view.rev === 1 && picked > 0 ? "A swap to start from. " : ""}Tap cards in or out, and both phones follow. The values are a reference, you decide.</p>
      </section>
      <Side title="Yours" cards={mine} showId={showId} id={view.id} />
      <Side title={`${other}’s`} cards={theirs} showId={showId} id={view.id} />
      {notices.map((n) => <MissingNote key={n.id} notice={n} named className="mt-2" />)}
      <section aria-live="polite" className="mt-6 border-t border-line pt-5">
        {view.they && <p className="mb-3 text-lg font-bold wrap-anywhere">{other} says you swapped. Is that right?</p>}
        {view.me ? (
          <>
            <p className="text-lg font-bold wrap-anywhere">You said yes. Now {other} taps “We swapped” too.</p>
            <div className="mt-2"><Move action={swappedAction.bind(null, showId, view.id, view.rev, false)} variant="secondary">Wait, not yet</Move></div>
          </>
        ) : picked > 0 ? (
          <>
            <Move action={swappedAction.bind(null, showId, view.id, view.rev, true)} size="lg" block>We swapped</Move>
            <p className="mt-2 text-muted">When both of you have tapped it, {plural(picked, "card")} {picked === 1 ? "moves" : "move"} to {picked === 1 ? "its" : "their"} new collection. Until then nothing has changed.</p>
          </>
        ) : <p className="text-lg">Tap the cards you want to swap.</p>}
      </section>
      {close}
    </>
  );
}

/** The same words whether there are others or not: that is for their owner to say. */
const NONE_OF_THEIRS = "None of the cards they show for trade is one you look for.";
const noneOfYours = (other: string) => `None of the cards you show for trade is one ${other} looks for.`;

/** For the owner alone: a pasted list is marked for sale, and the other one looks for something on it. */
function SaleOnly({ view: { id, other, offer, marked }, showId }: { view: Extract<BinderView, { state: "open" }>; showId: number }) {
  const names = (l: { name: string }[]) => l.map((c) => c.name).join(", ");
  return (
    <div aria-live="polite">
      {marked.length > 0 && (
        <Notice className="mt-4">
          <p className="wrap-anywhere"><b>{names(marked)}</b>: now marked “Sale or trade”, and {other} can see {marked.length === 1 ? "it" : "them"}.</p>
          <div className="mt-2"><Move action={hideSaleAction.bind(null, showId, id)} variant="secondary">Undo</Move></div>
        </Notice>
      )}
      {offer.length > 0 && (
        <Panel className="mt-4">
          <p className="text-lg leading-snug font-bold wrap-anywhere">{plural(offer.length, "card")} that {other} looks for {offer.length === 1 ? "is" : "are"} marked for sale only. Show {offer.length === 1 ? "it" : "them"} too?</p>
          <p className="mt-1 wrap-anywhere">{names(offer)}</p>
          <div className="mt-3"><Move action={showSaleAction.bind(null, showId, id, offer.map((c) => c.id))}>{offer.length === 1 ? "Show it too" : "Show them too"}</Move></div>
          <p className="mt-2 text-sm text-muted">This marks {offer.length === 1 ? "it" : "them"} “Sale or trade”. Only you read this so far.</p>
        </Panel>
      )}
    </div>
  );
}

function Side({ title, cards, showId, id }: { title: string; cards: BinderCard[]; showId: number; id: number }) {
  if (!cards.length) return null;
  return (
    <section>
      <h2 className="type-title mt-6 mb-2 text-xl wrap-anywhere">{title}</h2>
      <ul className="space-y-2">
        {cards.map(({ card, why, wish, value, in: on }) => (
          <li key={card.id}>
            <HallForm action={pickAction.bind(null, showId, id, card.id, !on)}>
              <button type="submit" aria-pressed={on} className={cx("w-full cursor-pointer rounded-xl border-2 bg-surface p-3 text-left", on ? "border-primary" : "border-line hover:border-ink")}>
                <TradeCardRow card={card} value={value} faded={!on}>
                  <span className="mt-0.5 block text-sm wrap-anywhere">
                    {wish === null ? (why === "want" ? "On their want list" : "Missing from a set of theirs") : why === "want" ? `You want “${wish}”` : `Missing from your ${wish}`}
                  </span>
                  <span className={cx("mt-0.5 block text-sm font-bold", !on && "text-muted")}>{on ? "✓ In the swap" : "Not in the swap"}</span>
                </TradeCardRow>
              </button>
            </HallForm>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Done({ view: { got, gave, other }, showId, userId }: { view: Extract<BinderView, { state: "done" }>; showId: number; userId: number }) {
  const places = putOutPlaces(userId, got.flatMap((g) => g.card_id ?? [])).cards;
  return (
    <>
      <section className="felt mt-5 rounded-2xl p-5 md:p-6">
        <p className="type-display text-[min(1.875rem,10vw)] leading-tight">Swapped</p>
        <p className="mt-1 text-lg wrap-anywhere">With {other}. Both collections are up to date.</p>
      </section>
      {got.length > 0 && (
        <>
          <h2 className="type-title mt-6 mb-1 text-xl">New in your cards</h2>
          <ul className="space-y-3">
            {got.map((g, i) => {
              const place = g.card_id ? places.get(g.card_id) : undefined;
              return (
                <li key={i}>
                  {g.card_id ? <Link href={`/cards/${g.card_id}`} className={cx(LINK, "wrap-anywhere")}>{g.title}</Link> : g.title}
                  {place && <PutOut place={place} of={g.card_id!} name={g.title} lead="Put it out on your table" className="mt-1" />}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {gave.length > 0 && (
        <>
          <h2 className="type-title mt-5 mb-1 text-xl wrap-anywhere">Now {other}’s</h2>
          <ul className="space-y-1">{gave.map((t, i) => <li key={i} className="wrap-anywhere">{t}</li>)}</ul>
        </>
      )}
      <p className="mt-4 text-muted">A mistake? Open the card you got and give it back.</p>
      <h2 className="type-title mt-7 text-xl">Compare with somebody else</h2>
      <Begin showId={showId} />
    </>
  );
}

export default withWord(BindersPage);
