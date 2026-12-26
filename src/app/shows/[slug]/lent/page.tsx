import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { one } from "@/app/_lib/form";
import type { SearchParams } from "@/app/cards/_lib/options";
import { TradeCardRow } from "@/app/trades/_components/TradeSide";
import { BinderWatch } from "@/components/binders/BinderWatch";
import { BoothTag } from "@/components/BoothTag";
import { plural } from "@/components/format";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { HallForm } from "@/components/shopping/HallForm";
import { QrCode } from "@/components/signs/QrCode";
import { Button, EmptyState, Input, Notice, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { MAX_LENT, getShowBySlug, lentNews, lentOptions, lentPage, type LentCard, type LentOffer } from "@/lib/data";
import { lentStory, ownerWords, vendorWords, type LentLine, waitWords } from "@/lib/lent/words";
import { siteOrigin } from "@/lib/origin";
import type { Show } from "@/lib/types";
import { OfferPicker } from "../loops/cards/OfferPicker";
import { addLentCardAction, lentAction, type LentStep } from "./actions";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  // The address may have a code in it: nobody lists it, and no other site is told.
  return { title: show ? `Give my cards to a vendor for the day, ${show.name}` : "Show not found", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const LIST = "divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface";
const AGREE = "Before you hand them over, agree in person on what you want for them and what the vendor gets. Write it down together, on paper or in a message. ShowSwap does not ask, takes no payment, and is no contract.";

/** One page for both sides: my cards in somebody's case, and at my table the cards that are not mine. */
async function LentPageView({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser(), sp = await searchParams, base = `/shows/${show.slug}`, here = `${base}/lent`, code = one(sp.code).slice(0, 40);
  const frame = (title: string, body: ReactNode, back = { href: base, label: show.name }) => (
    <div className="page-narrow">
      <p className="mb-1"><Link href={back.href} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{back.label}</Link></p>
      <h1 className="type-display text-heading wrap-anywhere md:text-4xl">{title}</h1>
      {body}
    </div>
  );
  if (!user) {
    const next = `?next=${encodeURIComponent(code ? `${here}?code=${encodeURIComponent(code)}` : here)}`;
    return frame("Give my cards to a vendor for the day", (
      <>
        <p className="mt-3 text-lg">No table of your own? A vendor you know can show your cards in their case for the day. Both of you say yes, and both have the same list.</p>
        <Button href={`${ROUTES.signIn}${next}`} size="lg" block className="mt-5">Sign in</Button>
        <Button href={`${ROUTES.signUp}${next}`} size="lg" variant="secondary" block className="mt-3">Create an account</Button>
      </>
    ));
  }
  const page = lentPage(user.id, show.id), { offer, desk, mine } = page;
  if (one(sp.pick) && page.open && !offer?.table) return pick(show, user.id, frame, here);
  const watch = <BinderWatch href={`${base}/live?of=lent`} version={lentNews(user.id, show.id)} />, act = (step: LentStep, ref = 0, v = 0) => lentAction.bind(null, step, show.id, ref, v);

  // ---- One thing at a time while two people stand at a table
  if (offer) {
    const { table } = offer, got = offer.cards.filter((c) => c.got), left = offer.cards.filter((c) => !c.got), many = got.length > 1;
    const stop = <HallForm action={act("drop", offer.id)} className="mt-2"><SubmitButton variant="ghost" block pendingLabel="One moment…">{offer.ticked ? "No, keep them with me" : "Not after all"}</SubmitButton></HallForm>;
    if (!table) {
      const origin = siteOrigin(await headers()) ?? "";
      return frame("Let the vendor scan this", (
        <>
          {watch}
          <QrCode value={`${origin}${here}?code=${offer.code}`} label="Code for the vendor who takes your cards" className="mt-4 w-56 max-w-full" />
          <p className="mt-3">Or they type <b className="type-number text-2xl tracking-widest">{offer.code}</b> on their page “Cards of others in my case”. It works once, for {plural(offer.minutes, "minute")}.</p>
          <p className="mt-3">{AGREE}</p>
          <Cards cards={offer.cards} />
          {stop}
        </>
      ));
    }
    return frame(offer.ticked ? "Is this right?" : "They are looking at your cards", (
      <>
        {watch}
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg"><BoothTag booth={table.booth} /><b className="wrap-anywhere">{table.vendor}</b></p>
        {offer.ticked ? (
          <>
            <p className="mt-3 text-lg">They say they have {many ? "these" : "this one"} in their hand. If that is so, say yes, and {many ? "they are" : "it is"} in their case.</p>
            <Cards cards={got} />
            {left.length > 0 && <p className="mt-3">Not ticked, so {left.length === 1 ? "it stays" : "they stay"} with you: <b className="wrap-anywhere">{left.map((c) => c.name).join(", ")}</b>.</p>}
            <HallForm action={act("yes", offer.id, offer.v)} className="mt-5"><SubmitButton size="lg" block pendingLabel="One moment…">{`Yes, ${many ? `these ${got.length}` : "this card"}`}</SubmitButton></HallForm>
            <p className="mt-3 text-muted">{table.vendor} then sees your name. Nobody else does: visitors read “Shown for a collector”.</p>
          </>
        ) : <><p className="mt-3 text-lg">They tick the cards they have in their hand. Then it is your turn to say yes.</p><Cards cards={offer.cards} /></>}
        {stop}
      </>
    ));
  }
  const [at] = desk?.offers ?? [];
  if (at) {
    return frame(at.ticked ? "Now they say yes on their phone" : "Which of these do you have in your hand?", <>{watch}<Take key={at.v} offer={at} act={act} /></>, { href: here, label: "Cards of others in my case" });
  }

  const back = { href: `/my-shows/${show.slug}`, label: "My case" }, start = page.open && <Button href={`${here}?pick=1`} size={mine.length || desk ? "md" : "lg"} variant={mine.length || desk ? "secondary" : "primary"} block={!mine.length && !desk} className="mt-5">{mine.length ? "Put more in a case" : "Pick the cards"}</Button>;
  const own = mine.length > 0 && <Lines lines={mine} owner act={act} />;
  if (!desk) {
    return frame("Give my cards to a vendor for the day", (
      <>
        {code && <Notice className="mt-4">This code is for a vendor with a table at {show.name}. You have none here.</Notice>}
        {mine.length > 0 && watch}
        {own || (page.open
          ? <p className="mt-3 text-lg">No table of your own? A vendor you know can show your cards in their case for the day. You pick the cards, they scan your code, and both of you say yes with the cards in hand.</p>
          : <EmptyState className="mt-5" title="Not today">On the days of the show, and on the day before, a vendor you know can show your cards in their case.</EmptyState>)}
        {!mine.length && page.open && <p className="mt-3">{AGREE}</p>}
        {start}
      </>
    ));
  }
  return frame("Cards of others in my case", (
    <>
      {watch}
      {page.open && (code || !desk.lines.length ? (
        <>
          <p className="mt-3 text-lg">Somebody without a table asks if you put their cards in your case? They show you a code on their phone.</p>
          <Code code={code} act={act} />
        </>
      ) : null)}
      {desk.lines.length > 0 ? <Lines lines={desk.lines} act={act} slug={show.slug} /> : !page.open && <p className="mt-3 text-lg">There are no cards of others in your case.</p>}
      {page.open && desk.lines.length > 0 && !code && <details className="mt-5"><summary className={`${LINK} cursor-pointer`}>Take in more cards</summary><Code code="" act={act} /></details>}
      {(own || page.open) && (
        <section aria-labelledby="mine" className="mt-8">
          <h2 id="mine" className="type-title text-xl">{mine.length ? "Yours, at other tables" : "Yours in somebody else’s case?"}</h2>
          {own}{start}
        </section>
      )}
    </>
  ), back);
}

type Act = (step: LentStep, ref?: number, v?: number) => Parameters<typeof HallForm>[0]["action"];

/** Not while the code is on: picking again takes that one back. */
function pick(show: Show, userId: number, frame: (title: string, body: ReactNode, back: { href: string; label: string }) => ReactNode, here: string) {
  const options = lentOptions(userId, show.id);
  return frame("Which cards?", (
    <>
      <p className="mt-2">{AGREE}</p>
      <OfferPicker add={addLentCardAction.bind(null, show.id)} options={options.map((o) => ({ ...o, gets: null, wanted: 0, marked: false, note: o.cert && `Cert ends ${o.cert}` }))} max={MAX_LENT} action={lentAction.bind(null, "offer", show.id, 0, 0)} words={{ none: "Tick a card first", some: ["Show the code for this card", "Show the code for these #"] }} />
    </>
  ), { href: here, label: "Give my cards to a vendor for the day" });
}

const details = (c: LentCard) => (c.cert ? `Cert ends ${c.cert}` : "");
function Cards({ cards }: { cards: LentCard[] }) {
  return (
    <ul className={`${LIST} mt-4`}>
      {cards.map((c) => <li key={c.id} className="px-4 py-3"><TradeCardRow card={c} value={c.value}>{details(c) && <span className="block text-sm">{details(c)}</span>}</TradeCardRow></li>)}
    </ul>
  );
}

/** The vendor, with the cards on the table. Nothing is ticked before they have looked. */
function Take({ offer, act }: { offer: LentOffer; act: Act }) {
  return (
    <>
      <p className="mt-3 text-lg">{offer.ticked ? "They see your table and the cards you ticked. When they say yes, the cards are in your case." : "Look at each one, and tick it when you hold it. They are in your case when both of you have said yes."}</p>
      <HallForm action={act("got", offer.id)} className="mt-4">
        <ul className={LIST}>
          {offer.cards.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-sunken has-checked:bg-sunken has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus">
                <input type="checkbox" name="card" value={c.id} defaultChecked={c.got} className="size-6 shrink-0 accent-primary outline-none" />
                <span className="min-w-0 flex-1"><TradeCardRow card={c} value={c.value}>{details(c) && <span className="block text-sm font-semibold">{details(c)}</span>}</TradeCardRow></span>
              </label>
            </li>
          ))}
        </ul>
        <SubmitButton size="lg" block className="mt-4" variant={offer.ticked ? "secondary" : "primary"} pendingLabel="One moment…">{offer.ticked ? "Change what I have" : "I have the ticked ones"}</SubmitButton>
      </HallForm>
      <HallForm action={act("drop", offer.id)} className="mt-2"><SubmitButton variant="ghost" block pendingLabel="One moment…">No, I don’t take them</SubmitButton></HallForm>
      <p className="mt-3 text-muted">Agree in person first on what they want for them and what you get. Write it down together, on paper or in a message. ShowSwap does not ask, takes no payment, and is no contract.</p>
    </>
  );
}
function Code({ code, act }: { code: string; act: Act }) {
  return (
    <HallForm action={act("open")} className="mt-4 space-y-3">
      {code ? <input type="hidden" name="code" value={code} /> : <Input label="The code on their phone" name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} hint="Or scan it with your phone’s camera." />}
      <SubmitButton size="lg" block pendingLabel="One moment…">See the cards</SubmitButton>
    </HallForm>
  );
}

function Lines({ lines, owner = false, act, slug }: { lines: LentLine[]; owner?: boolean; act: Act; slug?: string }) {
  const now = lines.filter((l) => l.state === "in"), over = lines.filter((l) => l.state !== "in" && l.state !== "back"), back = lines.filter((l) => l.state === "back"), show = [...now, ...over];
  const list = (all: LentLine[]) => <ul className={LIST}>{all.map((l) => <Line key={l.id} l={l} owner={owner} act={act} slug={slug} />)}</ul>;
  return (
    <div className="mt-4 space-y-4">
      {show.length > 0 && list(show)}
      {back.length > 0 && <details open={!show.length}><summary className={`${LINK} cursor-pointer`}>{owner ? "Back with you" : "Given back"}: {back.length}</summary>{list(back)}</details>}
    </div>
  );
}
/** One card, as both have it. The strongest button is what the other one waits for. */
function Line({ l, owner, act, slug }: { l: LentLine; owner: boolean; act: Act; slug?: string }) {
  const mine = owner ? l.owner : l.vendor, theirs = owner ? l.vendor : l.owner, open = l.state === "in", write = l.reach && l.state !== "back" && !(open && !l.href);
  const tap = (step: LentStep, label: string, variant: "primary" | "secondary" | "ghost" = "secondary") => (
    <HallForm action={act(step, l.id)}><SubmitButton size="sm" variant={variant} className="min-h-11!" pendingLabel="One moment…" aria-label={`${label}: ${l.title}`}>{label}</SubmitButton></HallForm>
  );
  return (
    <li id={`lent-${l.id}`} className="scroll-mt-20 px-4 py-3">
      <p className="text-lg leading-snug font-bold">{owner ? ownerWords(l) : vendorWords(l)}</p>
      <p className="leading-snug wrap-anywhere">{l.href ? <Link href={l.href} className="underline decoration-line-strong decoration-2 underline-offset-4">{l.title}</Link> : l.title}</p>
      <p className="text-sm wrap-anywhere">{owner ? (l.other ? `With ${l.other}${l.booth ? `, booth ${l.booth}` : ""}` : "That account is gone") : l.other ? `It is ${l.other}’s${l.cert ? `, cert ${l.cert}` : ""}` : "Whoever gave it to you has deleted their account. It is still theirs"}</p>
      <details open={open && Boolean(mine || theirs)}>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm underline underline-offset-4">What both of you said, and when</summary>
        <ul className="pb-2 text-sm">{lentStory(l, owner).map((s) => <li key={s}>{s}</li>)}</ul>
      </details>
      {owner && waitWords(l) && <p className="mb-2 wrap-anywhere" data-wait>{waitWords(l)}</p>}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {open && owner && !mine && !theirs && l.status !== "reserved" && (
          <details className="w-full">
            <summary className={`${LINK} w-fit cursor-pointer`} aria-label={`I have it back: ${l.title}`}>I have it back</summary>
            <p className="mb-2">Do you have it in your hand? It goes out of the case at once{l.other && `, and ${l.other} hears it`}.</p>
            {tap("back", "Yes, I have it", "primary")}
          </details>
        )}
        {open && !mine && !(owner && !theirs && l.status !== "reserved") && tap("back", owner ? (theirs ? "Yes, I have it" : "I have it back") : theirs ? "Yes, they have it" : "I gave it back", theirs || l.asked ? "primary" : "secondary")}
        {open && !mine && theirs && !l.no && tap("no", owner ? "No, I don’t" : "No, it is still here")}
        {open && mine && tap("not", owner ? "No, I don’t have it" : "No, it is still here", "ghost")}
        {open && owner && !l.asked && !mine && !theirs && l.other && l.href && tap("ask", "Ask for it back", "ghost")}
        {!owner && !open && l.state !== "back" && !l.given && l.href && <Button size="sm" variant="secondary" className="min-h-11!" prefetch={false} href={`/my-shows/${slug}/handover/${l.href.split("/").pop()}`} aria-label={`Hand it over: ${l.title}`}>Hand it over</Button>}
        {write && tap("write", `Message ${l.other}`, "ghost")}
      </div>
    </li>
  );
}

export default withWord(LentPageView);
