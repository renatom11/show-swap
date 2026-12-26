import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { one } from "@/app/_lib/form";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { toId, type SearchParams } from "@/app/cards/_lib/options";
import { HandoverDesk } from "@/app/my-shows/[slug]/handover/[showCardId]/HandoverDesk";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import Link from "@/components/Link";
import { TableLine } from "@/components/line/TableLine";
import { HelpTableHere } from "@/components/help/HelpTableHere";
import { ROUTES } from "@/components/routes";
import { QrCode } from "@/components/signs/QrCode";
import { TableWatch } from "@/components/table/TableWatch";
import { Button, EmptyState, Notice, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { HELP_CODE_OFF, NotAllowedError, NotFoundError, getRegistration, getShowBySlug, helpDesk, helpNews, helpingNow, isOwnHelpCode, myHelp, peekHelp, sentToMe, soldToday, tableNews, tablesAt, type HelpQuestion, type MyHelp } from "@/lib/data";
import { cardTitle, showPhase } from "@/lib/format";
import { ASKS, COMING, didWords, low, replyWords } from "@/lib/helping/words";
import { SoldToday } from "@/app/my-shows/_components/SoldList";
import { siteOrigin } from "@/lib/origin";
import { packRows } from "@/lib/rows";
import type { Show } from "@/lib/types";
import { helpAction } from "./actions";
import { Problem } from "./Problem";
import { giveScreen } from "./give";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  // The address may have a code in it: nobody lists it, and no other site is told.
  return { title: show ? `${atTable(await searchParams) ? "Helping at a table" : "Lost something, or a problem"}, ${show.name}` : "Show not found", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** Whoever helps at a table, and whose table it is, come with one of these in the address. Everybody else reads where to go with a problem. */
const atTable = (sp: Awaited<SearchParams>) => ["table", "mine", "code", "give"].some((k) => one(sp[k]) !== "");
const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const FOLD = "flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4";
const CAN = "They can find a card in your case, put one aside, answer holds, call the next number, mark a card sold, see how many people look for a card somebody wants to sell, and ask you a question.";
const NEVER = "They never see what you paid, your messages, your want list or the rest of your collection.";

/** Two pages at one address: ./Problem, and with something after the "?" the help at a table. That is one page for both sides: the helper's, and with ?mine=1 the vendor's. A vendor may help at somebody else's table. */
async function HelpPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser(), sp = await searchParams, live = showPhase(show) === "live";
  const base = `/shows/${show.slug}`, here = `${base}/help?table=1`, code = one(sp.code).slice(0, 40);
  if (!atTable(sp)) return <Problem show={show} user={user} />;
  const frame = (title: string, body: ReactNode, back = { href: base, label: show.name }) => (
    <div className="page-narrow">
      <p className="mb-1"><Link href={back.href} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{back.label}</Link></p>
      <h1 className="type-display text-heading wrap-anywhere md:text-4xl">{title}</h1>
      {body}
    </div>
  );
  if (!user) {
    const next = `?next=${encodeURIComponent(code ? `${base}/help?code=${encodeURIComponent(code)}` : here)}`;
    return frame("Help at a table", (
      <>
        <p className="mt-3 text-lg">{code ? `Somebody with a table at ${show.name} asks you to help for the day. It works with your own account, so nobody has to share a password.` : "Somebody with a table can let your phone help for the day."}</p>
        <Button href={`${ROUTES.signIn}${next}`} size="lg" block className="mt-5">Sign in</Button>
        <Button href={`${ROUTES.signUp}${next}`} size="lg" variant="secondary" block className="mt-3">Create an account</Button>
      </>
    ));
  }
  const reg = getRegistration(user.id, show.id), mine = one(sp.mine) !== "" || (code !== "" && isOwnHelpCode(user.id, code));
  const desk = mine ? null : helpDesk(user.id, show.id);

  // ---- The code of a card that was sold, held up to the buyer's phone
  const give = desk && toId(one(sp.give)), card = give && desk.cards.find((c) => c.id === give);
  if (card) {
    let first;
    try {
      first = giveScreen(user.id, show.id, card.id, siteOrigin(await headers()));
    } catch (e) {
      if (e instanceof NotAllowedError || e instanceof NotFoundError) redirect(here);
      throw e;
    }
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-white text-[#12211b] [color-scheme:light]">
        <div className="mx-auto flex min-h-full max-w-lg flex-col px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-3">
            <h1 className="type-title min-w-0 pt-2 text-xl leading-tight wrap-anywhere">{cardTitle(card)}</h1>
            <Link href={here} className="-mr-2 flex min-h-12 shrink-0 items-center px-2 font-bold underline decoration-2 underline-offset-4">Close</Link>
          </div>
          <div className="flex flex-1 items-center py-2"><HandoverDesk first={first} showCardId={card.id} codeHref={`${base}/live?of=help&give=${card.id}`} card={card.name} back={here} helping={desk.vendor} /></div>
        </div>
      </div>
    );
  }

  const offer = code && !mine ? peekHelp(user.id, show.id, code) : null;
  if (offer && !desk) {
    return frame(`Help at ${offer.vendor}?`, (
      <>
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg"><BoothTag booth={offer.booth} />{show.name}</p>
        <ActionForm action={helpAction.bind(null, "join", show.id, code)} className="mt-5"><SubmitButton size="lg" block pendingLabel="One moment…">Yes, I’ll help</SubmitButton></ActionForm>
        <p className="mt-4">Until the show ends, your phone can find a card in this case, answer people who want one held, and mark a card sold. Is a question too hard? Ask {offer.vendor} with one tap.</p>
        <p className="mt-2 text-muted">{offer.vendor} sees your name and what you tap at this table, nothing else of yours. You can stop at any time.</p>
      </>
    ));
  }
  if (desk) {
    const { cards, ...rest } = desk, now = helpingNow(user.id, show.id);
    return (
      <div className="page-narrow">
        <div className="mb-4 flex flex-wrap items-start gap-3">
          <BoothTag booth={desk.booth} size="lg" />
          <div className="min-w-0 flex-1 basis-48">
            <h1 className="type-display text-2xl wrap-anywhere md:text-4xl">Helping {desk.vendor}</h1>
            <p className="text-sm text-muted"><Link href={base} className="underline underline-offset-4">{show.name}</Link></p>
          </div>
        </div>
        {offer && offer.vendor !== desk.vendor && <Notice className="mb-4">You are helping at this table. To help {offer.vendor}, stop here first.</Notice>}
        <TableLine who={user.id} base={base} help={desk.id} first={now.line} />
        <HelpTableHere who={user.id} base={base} desk={rest} cards={packRows(cards)} line={now.line} />
        <TableWatch href={`${base}/live?of=help`} version={now.v} everyMs={desk.asked.some((a) => !a.reply) ? 4_000 : 10_000} />
        <details className="mt-2">
          <summary className={FOLD}>Stop helping</summary>
          <p className="mb-2">It ends by itself when the show is over. What you marked stays marked.</p>
          <ActionForm action={helpAction.bind(null, "stop", show.id, desk.id)}><SubmitButton variant="secondary" pendingLabel="One moment…">Stop helping {desk.vendor}</SubmitButton></ActionForm>
        </details>
      </div>
    );
  }
  if (code && !mine) return frame("Help at a table", <Notice className="mt-4">{HELP_CODE_OFF}.</Notice>);
  if (!reg || reg.removed_at) {
    return frame("Help at a table", <EmptyState className="mt-5" title="You are not helping at a table here">Whoever has the table shows you a code from My case. Scan it with your phone’s camera.</EmptyState>);
  }

  // ---- The vendor
  const help = myHelp(user.id, show.id), sold = soldToday(user.id, show), origin = siteOrigin(await headers()) ?? "";
  return frame("Help at your table", (
    <>
      {live && help && <TableWatch href={`${base}/live?of=table`} version={tableNews(tablesAt(user.id, show.id), sentToMe(user.id, show)) + helpNews(user.id, show.id)} />}
      {help?.asked.map((q) => <Question key={q.id} q={q} showId={show.id} />)}
      {help && help.helpers.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-xl border border-line bg-surface">
          {help.helpers.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2">
              <span className="min-w-0 wrap-anywhere"><b>{h.name}</b> has been helping since {h.time}</span>
              <ActionForm action={helpAction.bind(null, "stop", show.id, h.id)}><SubmitButton variant="ghost" className="-mx-5" pendingLabel="Stopping…" aria-label={`Stop ${h.name}`}>Stop</SubmitButton></ActionForm>
            </li>
          ))}
        </ul>
      )}
      {sold && <p className="mt-4"><SoldToday slug={show.slug} n={sold} /></p>}
      {help && help.done.length > 0 && <Done help={help} showId={show.id} />}
      {live ? <Code help={help} show={show} origin={origin} /> : !help?.done.length && <p className="mt-3 text-lg">On the days of the show, somebody you trust can help with their own phone. You show them a code here.</p>}
    </>
  ), { href: `/my-shows/${show.slug}`, label: "My case" });
}

function Question({ q, showId }: { q: HelpQuestion; showId: number }) {
  const say = ASKS[q.ask];
  return (
    <section id={`q${q.id}`} aria-label={`${q.who} asks about ${q.title}`} className="mt-5 scroll-mt-20 rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case md:p-5">
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <div className="w-16 shrink-0"><CardFace card={q.card} compact /></div>
        <div className="min-w-0 flex-1 basis-40">
          <p className="wrap-anywhere">{q.who} asks, {q.time}</p>
          <h2 className="type-title text-2xl wrap-anywhere">{say.ask}</h2>
          <p className="wrap-anywhere">{cardTitle(q.card)}</p>
        </div>
      </div>
      <ActionForm action={helpAction.bind(null, "answer", showId, q.id)} className="mt-4 grid gap-2 sm:grid-cols-3">
        {([["yes", say.yes], ["no", say.no], ["coming", COMING]] as const).map(([value, label]) => <SubmitButton key={value} name="reply" value={value} variant={value === "yes" ? "primary" : "secondary"} size="lg" className="px-2!" pendingLabel="Telling them…">{label}</SubmitButton>)}
      </ActionForm>
    </section>
  );
}
const FEW = 6;
function Done({ help, showId }: { help: MyHelp; showId: number }) {
  const line = (d: MyHelp["done"][number]) => (
    <li key={d.id} className="px-4 py-2.5 leading-snug wrap-anywhere">
      <b>{d.who}</b> {didWords(d.did, d.about ? `${d.title} (${d.about})` : d.title)}, {d.time}
      {d.ask && d.reply && <span className="block">“{ASKS[d.ask].ask}” You said: {low(replyWords(d.ask, d.reply))}.</span>}
      {d.change && <ActionForm action={helpAction.bind(null, "answer", showId, d.id)}><button type="submit" name="reply" value="" className="min-h-11 underline decoration-2 underline-offset-4">Change</button></ActionForm>}
    </li>
  );
  const list = "divide-y divide-line rounded-xl border border-line bg-surface";
  return (
    <section aria-labelledby="done" className="mt-6">
      <h2 id="done" className="type-title mb-2 text-xl">Done today</h2>
      <ul className={list}>{help.done.slice(0, FEW).map(line)}</ul>
      {help.done.length > FEW && <details><summary className={FOLD}>{help.done.length - FEW} more</summary><ul className={list}>{help.done.slice(FEW).map(line)}</ul></details>}
      <p className="mt-2 text-sm text-muted">Something wrong? Put it right in My case, as always.</p>
    </section>
  );
}
function Code({ help, show, origin }: { help: MyHelp | null; show: Show; origin: string }) {
  const url = help?.code && `${origin}/shows/${show.slug}/help?code=${help.code.code}`, first = !help?.helpers.length;
  if (help && !help.room) return <p className="mt-5 text-muted">Two people can help at one table. {NEVER}</p>;
  return (
    <section className="mt-6">
      {url ? (
        <>
          <h2 className="type-title text-xl">Let them scan this with their own phone</h2>
          <QrCode value={url} label="Code for whoever helps you" className="my-3 w-56 max-w-full" />
          <p>It works once, until {help.code!.until}.</p>
        </>
      ) : (
        <>
          {first && <p className="mb-4 text-lg">Somebody you trust can help with their own phone until the show ends, or until you stop it.</p>}
          <ActionForm action={helpAction.bind(null, "code", show.id, 0)}><SubmitButton size={first ? "lg" : "md"} block={first} variant={first ? "primary" : "secondary"} pendingLabel="One moment…">{first ? "Show my code" : "Show a code for a second helper"}</SubmitButton></ActionForm>
        </>
      )}
      <p className="mt-4 text-muted">{CAN} {NEVER}</p>
    </section>
  );
}

export default withWord(HelpPage);
