import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { plural } from "@/components/format";
import { LoopRing, LoopSentence, type RingPerson } from "@/components/loops/LoopRing";
import { AddDealCard } from "@/components/passport/AddDealCard";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState, Notice, Panel, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { dealCards, getShowBySlug, loopBoard, sawMissing, type DealCard, type LoopBoard, type LoopView } from "@/lib/data";
import type { Show } from "@/lib/types";
import { pauseLoopsAction } from "./actions";
import { LoopPanel } from "./LoopPanel";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Three-way trades at ${show.name}` : "Show not found" };
}

async function LoopsPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await getCurrentUser();
  const top = (
    <>
      <p className="mb-1">
        <Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link>
      </p>
      <h1 className="type-display text-heading md:text-4xl">Three-way trades</h1>
      <p className="mt-2 max-w-2xl text-lg">Your card goes to one person, theirs to a second, and the one you want comes back to you.</p>
    </>
  );
  if (!user) {
    return (
      <div className="page max-w-3xl!">
        {top}
        <Example />
        <div className="mt-6 flex flex-wrap gap-3">
          <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(`${base}/loops`)}`} size="lg">Sign in to find yours</Button>
          <Button href={`${ROUTES.signUp}?next=${encodeURIComponent(`${base}/loops`)}`} variant="secondary" size="lg">Create an account</Button>
        </div>
      </div>
    );
  }

  const board = loopBoard(user.id, show.id);
  sawMissing(user.id, [...board.asked, ...board.agreed, ...board.waiting, ...board.found].flatMap((l) => l.people[l.people.length - 1].gives.missing?.id ?? []));
  const busy = board.asked.length + board.agreed.length + board.waiting.length > 0;
  const deals = dealCards(user.id).filter((d) => d.kind === "loop");
  const part = <Part board={board} show={show} />;
  const over = board.ended.length > 0 && <Ended loops={board.ended} show={show} me={user.id} deals={deals} />;
  const disagree = <Group title="You do not agree" loops={board.disagree} show={show} me={user.id} deals={deals} />;
  const outs = <><Group title="A card is not back yet" loops={board.out} show={show} me={user.id} deals={deals} /><Group title="Not the card you agreed on?" loops={board.wrong} show={show} me={user.id} deals={deals} /></>;
  if (board.phase === "past") {
    return (
      <div className="page max-w-3xl!">
        {top}
        <Notice className="mt-5">This show is over.</Notice>
        {disagree}
        {outs}
        <Group title="Agreed" loops={board.agreed} show={show} me={user.id} deals={deals} />
        {over}
      </div>
    );
  }
  return (
    <div className="page">
      {top}
      {(await searchParams).gone && <Notice className="mt-5">That trade fell through just before your yes: a card in it went, or somebody changed their mind. Nothing is held.</Notice>}
      <Group title="Needs your answer" loops={board.asked} show={show} me={user.id} />
      {disagree}
      {outs}
      <Group title="Agreed" loops={board.agreed} show={show} me={user.id} deals={deals} />
      <Group title="Waiting for the others" loops={board.waiting} show={show} me={user.id} />
      {board.found.length > 0 ? (
        <Group title={busy ? "More trades for you" : "Trades for you"} loops={board.found} show={show} me={user.id} note="Nobody has been asked yet. Your yes asks the others. The cards are held only when everyone is in." />
      ) : (
        !busy && <Nothing board={board} base={base} />
      )}
      {part}
      {over}
      <AutoRefresh everyMs={30_000} />
    </div>
  );
}

function Group({ title, note, loops, show, me, deals = [] }: { title: string; note?: string; loops: LoopView[]; show: Show; me: number; deals?: DealCard[] }) {
  if (!loops.length) return null;
  return (
    <section className="mt-7">
      <h2 className="type-title text-xl">{title}</h2>
      {note && <p className="mt-1 max-w-2xl text-sm text-muted">{note}</p>}
      <ul className="mt-3 grid gap-5 lg:grid-cols-2 lg:items-start">
        {loops.map((l) => <li key={l.id ?? l.key} className="min-w-0"><LoopPanel loop={l} show={show} me={me} deals={deals.filter((d) => d.ref === l.id)} /></li>)}
      </ul>
    </section>
  );
}

/** What to do when there is nothing to show: always the one thing that would change that. */
function Nothing({ board, base }: { board: LoopBoard; base: string }) {
  if (board.paused) return null;
  const pick = <Button href={`${base}/loops/cards`}>Pick cards you’d trade</Button>;
  if (!board.wants) {
    return (
      <EmptyState className="mt-6" title="What are you looking for?" action={<Button href={ROUTES.wants}>Write a want list</Button>}>
        A three-way trade ends with a card you are looking for, and your want list is empty.
      </EmptyState>
    );
  }
  if (board.hint) {
    const { give, get, size } = board.hint;
    return (
      <Panel className="mt-6 border-2! border-line-strong!">
        <p className="type-title text-xl">Your {give} could get you {get ?? "a card you are looking for"}</p>
        <p className="mt-1">There is a {size === 2 ? "straight swap" : "three-way trade"} waiting to happen here. It needs you to say that you would trade the {give} at this show.</p>
        <div className="mt-4">{pick}</div>
      </Panel>
    );
  }
  if (!board.cards && !board.vendor) {
    return (
      <EmptyState className="mt-6" title="What would you trade here?" action={pick}>
        Mark a few cards from your collection. ShowSwap then looks for a way round that ends with a card on your want list, or one missing from your sets.
      </EmptyState>
    );
  }
  return (
    <EmptyState className="mt-6" title={board.needsTable ? "It goes round, but nobody in it has a table" : "No way round yet"} action={<Button href={ROUTES.wants} variant="secondary">Add to my want list</Button>}>
      {board.needsTable ? "Your cards and lists fit those of other visitors here. But one of you has to have a table at this show, with the card in their case: that is where you meet. Then the trade comes up here, and you get an alert."
        : `${board.vendor ? "Nobody’s cards and lists line up with yours right now." : "One of the people in the trade has to have a table at this show: that is where you meet. Nobody with a table is in a trade that fits your cards and list right now."} It is worked out again as cases change, and you get an alert when a good one turns up.`}
    </EmptyState>
  );
}

/** How this person takes part, and who sees what because of it. */
function Part({ board, show }: { board: LoopBoard; show: Show }) {
  if (!board.vendor) {
    return (
      <Panel className="mt-8" title={board.cards ? `${plural(board.cards, "card")} you would trade here` : "You decide which cards take part"} actions={(board.cards > 0 || board.found.length > 0) && <Button href={`/shows/${show.slug}/loops/cards`} variant="secondary" size="sm">Change cards</Button>}>
        <p className="text-muted">Nobody can look through them. A card is shown only to people it would make a trade with, as belonging to “another collector”. Your name is shown when everyone in the trade has said yes.</p>
      </Panel>
    );
  }
  return (
    <Panel className="mt-8" title={board.paused ? "You are left out of three-way trades at this show" : board.cards ? `${plural(board.cards, "card")} from your case can go round` : "No card from your case can go round yet"}>
      <p className="text-muted">
        {board.paused
          ? "Nobody is offered a three-way trade with your cards."
          : `${board.cards ? "These are the cards marked for trade that are at the show and not held." : "Mark a card “For trade” or “Sale or trade” in your case, and bring it to the show."} People in a trade with you see your shop name, your booth, the card you would give and the one you would get.`}
      </p>
      <ActionForm action={pauseLoopsAction.bind(null, show.id, !board.paused)} className="mt-2">
        <SubmitButton variant={board.paused ? "secondary" : "ghost"} size="sm" className={board.paused ? undefined : "-ml-3"}>{board.paused ? "Take part again" : "Leave me out at this show"}</SubmitButton>
      </ActionForm>
    </Panel>
  );
}

/** It was agreed once: the cards and the cert numbers stay. */
const stopped = (l: LoopView) => l.status === "off" && l.certs.length > 0;
function Ended({ loops, show, me, deals }: { loops: LoopView[]; show: Show; me: number; deals: DealCard[] }) {
  // One that somebody took an answer back in stays readable as a whole.
  const full = loops.filter((l) => l.record || stopped(l)), short = loops.filter((l) => !l.record && !stopped(l));
  return (
    <section className="mt-8">
      <h2 className="type-title mb-2 text-xl">Earlier</h2>
      {full.length > 0 && <ul className="mb-5 grid gap-5 lg:grid-cols-2 lg:items-start">{full.map((l) => <li key={l.id} className="min-w-0"><LoopPanel loop={l} show={show} me={me} deals={deals.filter((d) => d.ref === l.id)} /></li>)}</ul>}
      {short.length > 0 && <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {short.map((l) => (
          <li key={l.id} id={`loop-${l.id}`} className="px-4 py-3">
            <p className="font-bold wrap-anywhere">Your {l.people[0].gives.name} for {l.people[l.people.length - 1].gives.name}</p>
            <p className="text-sm text-muted wrap-anywhere">{l.status === "done" ? "Done. The cards went round at the table." : l.ended_text}</p>
            <AddDealCard cards={deals.filter((d) => d.ref === l.id)} className="mt-2" />
          </li>
        ))}
      </ul>}
    </section>
  );
}

const example = (name: string, booth: string | null, card: string, set_name: string, grade: string, dollars: number): RingPerson => ({
  me: name === "You", name, booth,
  gives: { name: card, set_name, grade, grader: "PSA", condition: "", card_number: "", year: null, variant: "Holo", category: "Pokemon", image_url: "", value: { cents: dollars * 100, source: "tcgplayer" } },
});
/** For somebody who has not signed in: made-up people, and it says so. */
function Example() {
  const people = [example("You", null, "Typhlosion", "Neo Genesis", "8", 170), example("Vendor one", "A1", "Gengar", "Fossil", "7", 180), example("Vendor two", "C4", "Umbreon", "Neo Discovery", "7", 185)];
  return (
    <Panel className="mt-6">
      <p className="mb-4 font-bold">For example</p>
      <LoopRing people={people}>Three-way trade</LoopRing>
      <LoopSentence people={people} titles={people.map((p) => p.gives.name)} className="mt-4" />
      <p className="mt-2 text-muted">None of these three could have made this trade with just one of the others. ShowSwap knows what is in every case and who is looking for what, so it finds the way round. You all meet at one booth and swap there.</p>
    </Panel>
  );
}

export default withWord(LoopsPage);
