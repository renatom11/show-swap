import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { one } from "@/app/_lib/form";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { SearchParams } from "@/app/cards/_lib/options";
import { ForAlong } from "@/components/along/ForAlong";
import { SendLink } from "@/components/along/SendLink";
import { BinderWatch } from "@/components/binders/BinderWatch";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, plural } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { PhotoLink } from "@/components/PhotoLink";
import { ROUTES } from "@/components/routes";
import { QrCode } from "@/components/signs/QrCode";
import { Button, EmptyState, Notice, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { ALONG_LINK_OFF, alongNews, getAlong, getShowBySlug, knowsAlong, peekAlong, type AlongEntry, type CarriedList, type SentCard, type SentList } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { namesPrice } from "@/lib/sell/kinds";
import type { Show } from "@/lib/types";
import { alongAction } from "./actions";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  // The address may have a code in it: nobody lists it, and no other site is told.
  return { title: show ? `For a friend at ${show.name}` : "Show not found", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const FOLD = "flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4";
const MONEY = "What it costs and how you settle is between the two of you.";
type Action = Parameters<typeof ActionForm>[0]["action"];
function Move({ action, children, variant = "secondary" }: { action: Action; children: string; variant?: "primary" | "secondary" | "ghost" }) {
  return <ActionForm action={action}><SubmitButton variant={variant} pendingLabel="One moment…">{children}</SubmitButton></ActionForm>;
}
const Entries = ({ children }: { children: ReactNode }) => <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{children}</ul>;
function Entry({ entry, note }: { entry: AlongEntry; note?: string }) {
  return (
    <li className="px-4 py-3">
      <b className="wrap-anywhere">{entry.query}</b>
      {(entry.copy || note) && <span className="block text-sm text-muted">{[entry.copy, note].filter(Boolean).join(" · ")}</span>}
    </li>
  );
}

async function AlongPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser(), phase = showPhase(show);
  const base = `/shows/${show.slug}`, here = `${base}/along`;
  const code = (one((await searchParams).with) ?? "").slice(0, 40);
  let title = "For a friend", body: ReactNode;
  if (!user) {
    body = (
      <>
        <p className="mt-3 text-lg">{code && phase !== "past" ? `A friend can’t make it to ${show.name} and hopes you will keep an eye open for a few cards.` : "Can’t make it to a show? A friend who goes can look for a few cards on your want list."}</p>
        <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(code ? `${here}?with=${encodeURIComponent(code)}` : here)}`} size="lg" block className="mt-5">{code ? "Sign in to see which" : "Sign in"}</Button>
        <p className="mt-3 text-muted">No account yet? <Link href={`${ROUTES.signUp}?next=${encodeURIComponent(code ? `${here}?with=${encodeURIComponent(code)}` : here)}`} className={LINK}>Create one</Link></p>
      </>
    );
  } else {
    const asks = code && !knowsAlong(user.id, show.id, code), found = asks ? peekAlong(user.id, show.id, code) : null;
    if (found) {
      title = `${found.name} can’t make it`;
      body = (
        <>
          <p className="mt-3 text-lg">Will you keep an eye open at {show.name} for {found.entries.length > 1 ? "these" : "this"}?</p>
          <div className="mt-4"><Entries>{found.entries.map((e) => <Entry key={e.id} entry={e} />)}</Entries></div>
          <ActionForm action={alongAction.bind(null, "carry", show.id, code)} className="mt-5"><SubmitButton size="lg" block pendingLabel="One moment…">Yes, I’ll look for {found.name}</SubmitButton></ActionForm>
          <p className="mt-4">When a table lists one, it joins your walk. At the table, one tap asks {found.name}, and the answer comes back to your phone.</p>
          <p className="mt-2 text-muted">{found.name} never sees where you are or what is on your walk, only what you tap about these cards. {MONEY}</p>
        </>
      );
    } else {
      const { sent, carrying } = getAlong(user.id, show.id);
      if (sent.length) title = phase === "past" ? "From the show" : "Sent along";
      else if (carrying.length === 1) title = `For ${carrying[0].name}`;
      else if (carrying.length) title = "For your friends";
      const origin = siteOrigin(await headers()) ?? "", nothing = !sent.length && !carrying.length;
      body = (
        <>
          {asks && <Notice className="mt-4">{ALONG_LINK_OFF}.</Notice>}
          {phase === "live" && (sent.some((l) => l.to) || carrying.length > 0) && <BinderWatch href={`${base}/live?of=along`} version={alongNews(user.id, show.id)} />}
          {phase === "past" && nothing ? <EmptyState className="mt-5" title="This show is over" action={<Button href={ROUTES.shows}>Find the next one</Button>}>A list goes along to one show, and ends with it.</EmptyState> : nothing && !asks && (
            <EmptyState className="mt-5" title="Nothing sent along" action={<Button href={`${ROUTES.wants}#along`}>Go to my want list</Button>}>Can’t make it to {show.name}? Pick a few cards on your want list and send a friend who goes the link.</EmptyState>
          )}
          {[...sent].sort((a, b) => b.asked.length - a.asked.length || b.got.length - a.got.length).map((l) => <Sent key={l.id} list={l} show={show} link={l.code && `${origin}${here}?with=${l.code}`} />)}
          {carrying.map((l) => <Carrying key={l.id} list={l} show={show} who={user.id} base={base} heading={sent.length > 0 || carrying.length > 1} />)}
          {carrying.length > 0 && (
            <>
              <Button href={`${base}/walk`} size="lg" block className="mt-4">{phase === "live" ? "Go on with my walk" : "See my walk"}</Button>
              <p className="mt-3 text-sm text-muted">A card that is listed later joins your walk by itself. {MONEY}</p>
            </>
          )}
          {phase !== "past" && sent.length > 0 && <p className="mt-6"><Link href={`${ROUTES.wants}#along`} className={LINK}>Back to my want list</Link></p>}
        </>
      );
    }
  }
  return (
    <div className="page-narrow">
      <p className="mb-1"><Link href={base} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
      <h1 className="type-display text-heading wrap-anywhere md:text-4xl">{title}</h1>
      {body}
    </div>
  );
}

// ---- At home

function Card({ card }: { card: SentCard }) {
  const { entry, value } = card;
  if (!entry) return null;
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <div className="w-24 shrink-0"><CardFace card={entry} /></div>
        <div className="min-w-0 flex-1 basis-32">
          {!entry.grader && entry.condition && <p className="mb-2 font-bold">Condition: {cardGradeLine(entry)}</p>}
          <MarketValue value={value} layout="block" />
        </div>
      </div>
      {entry.notes && !namesPrice(entry.notes) && <p className="mt-3 line-clamp-4 whitespace-pre-line wrap-anywhere">The table says: {entry.notes}</p>}
      <PhotoLink url={entry.image_url} className="mt-1" />
    </>
  );
}
const ANSWERS = [["yes", "Yes, get it"], ["no", "No, thanks"], ["call", "Call me"]] as const;
function Asked({ card, who, showId }: { card: SentCard; who: string; showId: number }) {
  return (
    <section id={`q${card.id}`} aria-label={`${who} asks about ${card.title}`} className="mt-5 scroll-mt-20 rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case md:p-5">
      <p className="font-bold wrap-anywhere">{who} has this in front of them. Do you want it?</p>
      <h2 className="type-title mt-1 mb-3 text-2xl wrap-anywhere">{card.title}</h2>
      <Card card={card} />
      {card.gone && <Notice className="mt-3">It has just been marked sold. Ask {who} if they got it.</Notice>}
      <ActionForm action={alongAction.bind(null, "answer", showId, card.id)} className="mt-4 grid gap-2 sm:grid-cols-3">
        {ANSWERS.map(([value, label]) => (value === "yes" && card.gone ? null : (
          <SubmitButton key={value} name="reply" value={value} variant={value === "yes" ? "primary" : "secondary"} size="lg" className="px-2!" pendingLabel="Telling them…">{label}</SubmitButton>
        )))}
      </ActionForm>
      {card.want && <p className="mt-3 text-sm text-muted wrap-anywhere">On your want list: {card.want.query}{card.want.copy && `, ${card.want.copy.toLowerCase()}`}</p>}
    </section>
  );
}
function Got({ card, who, showId }: { card: SentCard; who: string; showId: number }) {
  return (
    <section id={`q${card.id}`} aria-label={`${who} got ${card.title}`} className="mt-5 scroll-mt-20 rounded-xl border-2 border-line-strong bg-surface p-4 md:p-5">
      <h2 className="type-title text-2xl wrap-anywhere">{who} got it for you</h2>
      <p className="mt-1 text-lg wrap-anywhere">{card.title}</p>
      <p className="mt-1 text-muted">{MONEY}</p>
      <ActionForm action={alongAction.bind(null, "close", showId, card.id)} className="mt-4">
        {card.want && <p className="mb-2 font-bold wrap-anywhere">Take “{card.want.query}” off your want list?</p>}
        <div className="flex flex-wrap gap-2">
          <SubmitButton name="op" value="off" pendingLabel="One moment…">{card.want ? "Yes, take it off" : "Good to know"}</SubmitButton>
          {card.want && <SubmitButton name="op" value="keep" variant="secondary" pendingLabel="One moment…">No, I want another</SubmitButton>}
        </div>
      </ActionForm>
    </section>
  );
}
const TOLD: Partial<Record<SentCard["state"], (who: string) => string>> = {
  yes: () => "You said: yes, get it.", call: () => "You said: call me.", declined: () => "You said: no, thanks.",
  no: (who) => `${who} had a look: not the right one.`, got: (who) => `${who} got it for you.`, off: () => "You are not looking for this any more.",
};
function Told({ card, who, showId }: { card: SentCard; who: string; showId: number }) {
  return (
    <li id={`q${card.id}`} className="scroll-mt-20 px-4 py-3">
      <b className="wrap-anywhere">{card.title}</b>
      <p>{TOLD[card.state]?.(who)}{card.gone && (card.state === "yes" || card.state === "call") && " It is marked sold now."}</p>
      {(card.state === "yes" || card.state === "call" || card.state === "declined") && (
        <ActionForm action={alongAction.bind(null, "answer", showId, card.id)}><button type="submit" name="reply" value="" className="min-h-11 underline decoration-2 underline-offset-4">Change my answer</button></ActionForm>
      )}
    </li>
  );
}
function Sent({ list, show, link }: { list: SentList; show: Show; link: string | null }) {
  const who = list.to || "Your friend", { asked, got } = list;
  const open = list.rest.filter((c) => c.state === "yes" || c.state === "call"), over = list.rest.filter((c) => !open.includes(c));
  const wants = <Entries>{list.entries.map((e) => <Entry key={e.id} entry={e} note={e.got ? `${who} got one` : e.paused ? "Paused, so not looked for" : undefined} />)}</Entries>;
  return (
    <section aria-label={list.to ? `With ${list.to}` : "Not with anybody yet"}>
      {asked.map((c) => <Asked key={c.id} card={c} who={who} showId={show.id} />)}
      {got.map((c) => <Got key={c.id} card={c} who={who} showId={show.id} />)}
      {open.length > 0 && <div className="mt-5"><Entries>{open.map((c) => <Told key={c.id} card={c} who={who} showId={show.id} />)}</Entries></div>}
      {showPhase(show) !== "past" && (
        <div className="mt-6">
          {link ? (
            <>
              <p className="mb-3 text-lg">Send this to one friend who goes. Once they say yes, the link is used up.</p>
              <SendLink text={`I can’t make it to ${show.name}. Could you keep an eye open for ${list.entries.length > 1 ? "a few cards" : "a card"} for me?`} url={link} />
              <p className="mt-2 text-sm text-muted wrap-anywhere select-all">{link}</p>
              <details><summary className={FOLD}>They are next to me: show a code</summary><QrCode value={link} label="Code for your friend to scan" className="my-2 w-48" /></details>
              <div className="mt-3">{wants}</div>
            </>
          ) : list.quit ? <p className="text-lg">Your friend is not looking any more. You can <Link href={`${ROUTES.wants}#along`} className="font-bold underline underline-offset-4">send the cards along with somebody else</Link>.</p> : (
            <>
              <h2 className="type-title mb-2 text-xl wrap-anywhere">{list.entries.length ? `${who} is looking for` : `${who} has nothing left to look for`}</h2>
              {list.entries.length > 0 && wants}
              <p className="mt-2 text-sm text-muted">You get an alert when {who} asks about a card. Change one on your want list and {who} looks for the new words.</p>
            </>
          )}
          {over.length > 0 && <details className="mt-2"><summary className={FOLD}>{plural(over.length, "card")} {who} told you about</summary><div className="mt-1"><Entries>{over.map((c) => <Told key={c.id} card={c} who={who} showId={show.id} />)}</Entries></div></details>}
          <div className="mt-2 -ml-5"><Move action={alongAction.bind(null, "back", show.id, list.id)} variant="ghost">{list.quit ? "Clear this away" : "Take it back"}</Move></div>
        </div>
      )}
    </section>
  );
}

// ---- At the show

function Carrying({ list, show, who, base, heading }: { list: CarriedList; show: Show; who: number; base: string; heading: boolean }) {
  const { name, entries, said } = list;
  return (
    <section aria-label={`For ${name}`} className="mt-6">
      {heading && <h2 className="type-title mb-2 text-xl wrap-anywhere">For {name}</h2>}
      {entries.length ? (
        <Entries>{entries.map((e) => <Entry key={e.id} entry={e} note={e.listed ? "A table has listed one" : "No table has listed one yet"} />)}</Entries>
      ) : <p className="text-lg">There is nothing left to look for.</p>}
      {said.length > 0 && (
        <details className="mt-3" open={!entries.length || undefined}>
          <summary className={FOLD}>What you told {name}</summary>
          <ul className="mt-1 divide-y divide-line rounded-xl border border-line bg-surface">
            {said.map((s) => (
              <li key={s.carried.row} className="px-4 py-3"><b className="wrap-anywhere">{s.title}</b><ForAlong who={who} base={base} card={s.card} carried={[s.carried]} /></li>
            ))}
          </ul>
        </details>
      )}
      <div className="-ml-5"><Move action={alongAction.bind(null, "quit", show.id, list.id)} variant="ghost">{`Stop looking for ${name}`}</Move></div>
    </section>
  );
}

export default withWord(AlongPage);
