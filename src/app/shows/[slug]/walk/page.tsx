import type { Metadata } from "next";
import Link from "@/components/Link";
import { cardTable } from "@/lib/booths";
import { More } from "@/components/More";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { SayAloud } from "@/components/aloud";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { tidyEyesLater } from "@/app/_lib/eyes";
import { sweepBreaksLater } from "@/app/_lib/away";
import { sweepLastCallLater } from "@/app/_lib/lastCall";
import { sweepLotsLater } from "@/app/_lib/lots";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { ForAlong } from "@/components/along/ForAlong";
import { AwayTag } from "@/components/away/AwayTag";
import { SendDug } from "@/components/dig/SendDug";
import { EmptyTable, JustLeft } from "@/components/away/EmptyTable";
import { BinderWatch } from "@/components/binders/BinderWatch";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { Crop } from "@/components/casephoto/Crop";
import { cx } from "@/components/cx";
import { EyesOnStop, LookerSwitch } from "@/components/eyes/WalkEyes";
import { FoundForYou, LookForFriend } from "@/components/hunt/HuntCards";
import { formatDateRange, plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Say, SayLink } from "@/components/say/Say";
import { LineHere } from "@/components/line/LineHere";
import { Steps } from "@/components/route/Steps";
import { WalkSeen } from "@/components/pocket/Seen";
import { TurnWatch } from "@/components/line/TurnWatch";
import { JustBought, ToldAtStop, ToldJustLeft, ToldLink } from "@/components/told/Told";
import { WarmUpInvite } from "@/components/taste/WarmUpInvite";
import { tasteFor } from "@/app/_lib/taste";
import { Button, EmptyState, Notice, Panel, SubmitButton } from "@/components/ui";
import { andList, forFriendsLine, saidOf } from "@/lib/along/words";
import { getCurrentUser } from "@/lib/auth";
import { NOT_KNOWN, askFor, digWords, missWords } from "@/lib/dig/boxes";
import { addedBy, heldForMe, alongNews, boughtCards, boughtEach, tickedBy, canWarmUp, copyCount, crowdOn, forThem, eyesForWalk, getCaseEntry, getShow, getShowBySlug, getWalk, helpsAt, huntOnWalk, inCasePhoto, lineAtStop, lotTag, openHoldsOn, turnAhead, walkCopy, wantsLeft, type HuntOnWalk, type Walk, type WalkEyes, type WalkItem, type WalkStop } from "@/lib/data";
import { cardTitle, showPhase, showToday } from "@/lib/format";
import { newSince, whyBack } from "@/lib/fresh/words";
import { turnSays } from "@/lib/line/words";
import { newHere, sayCard } from "@/lib/say/card";
import { askedOf } from "@/lib/told/from";
import { offlineEnabled } from "@/lib/pocket/worker";
import type { Show } from "@/lib/types";
import { cancelTheseAction } from "@/app/reservations/actions";
import { KeptForYou } from "@/app/reservations/_components/KeptForYou";
import { dismissGoneAction, restartWalkAction, walkHereAction, walkStopAction } from "./actions";
import { WalkOn } from "@/components/walk/ticks";
import { withWord } from "@/components/word/with-word";
import { JustAdded, PutOnWalk } from "./JustAdded";
import { RememberWalk, ScrollToStop } from "./RememberWalk";
import { WalkMap } from "./WalkMap";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `My walk at ${show.name}` : "Show not found" };
}

/** Cards listed at one booth before "more". */
const LISTED = 6;
/** The same for the cards of friends, which have buttons. */
const FOR_FRIENDS = 2;
const link = "font-bold underline decoration-2 underline-offset-4";
/** An answer may come, or change, any moment now. */
const WAITS = new Set(["asked", "yes", "call"]);
const back = (s: WalkStop) => s.since && whyBack(s.since, forThem(s, s.since).map((c) => c.name));

async function WalkPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await getCurrentUser();
  const top = (
    <p className="mb-1">
      <Link href={base} className={cx("inline-flex min-h-11 items-center", link)}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link>
    </p>
  );

  // For somebody with nothing to walk to yet: a minute of yes and no finds the booths.
  const invite = canWarmUp(show) && (
    <WarmUpInvite slug={show.slug} played={(await tasteFor(user?.id ?? null)).length > 0} className="mt-6">The booths that have cards you like become a walk.</WarmUpInvite>
  );
  if (!user) {
    return (
      <div className="page max-w-2xl!">
        {top}
        <h1 className="type-display text-heading md:text-4xl">My walk</h1>
        <p className="mt-3 text-lg">
          One route past every booth that matters to you: the cards on your want list, what is on hold for you, the trades you agreed and anything you add on the way.
        </p>
        <p className="mt-3 text-muted">It tells you which way to walk, what to ask for at each table and which of your own cards to bring. When something sells, your walk changes with it.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(`${base}/walk`)}`} size="lg">Sign in to see your walk</Button>
          <Button href={`${ROUTES.signUp}?next=${encodeURIComponent(`${base}/walk`)}`} variant="secondary" size="lg">Create an account</Button>
        </div>
        {invite}
      </div>
    );
  }

  const readAt = new Date();
  const walk = getWalk(user.id, show.id, readAt);
  const { phase, stops, done, gone } = walk;
  const hunt = phase === "past" ? null : huntOnWalk(user.id, show.id, readAt);
  if (phase === "past") {
    return (
      <div className="page max-w-2xl!">
        {top}
        <h1 className="sr-only">My walk</h1>
        <EmptyState title="This show is over" action={<Button href={ROUTES.shows}>Find the next one</Button>}>There is nothing left to walk to.</EmptyState>
        <ToldLink who={user.id} slug={show.slug} taps={boughtEach(user.id, show.id)} className="mt-4" />
      </div>
    );
  }
  const live = phase === "live";
  sweepLotsLater(show.id);
  if (live) { sweepLastCallLater(show.id); sweepBreaksLater(show.id); tidyEyesLater(); }
  const eyes = live ? eyesForWalk(user.id, show, walk) : null;
  const [current, ...later] = stops;
  // Before the first step it is a packing list; after that it is only a reminder.
  const packing = !live || (!done.length && !walk.here);
  const carry = walk.bring.length > 0 && <Carry bring={walk.bring} packing={packing} folded={packing && live} />;
  // The table they were at last, for what they were told there: easier written down once it is behind them.
  const helps = live ? helpsAt(user.id, show) : [];
  const last = live ? done.filter((d) => d.seen && !helps.includes(d.show_vendor_id)).sort((a, b) => b.seen!.at - a.seen!.at)[0] : undefined;
  const left = last && <ToldJustLeft key={last.show_vendor_id} {...toldOf(user.id, show)} at={last.seen!.at} cards={last.seen!.cards.filter(askable).map((c) => askedOf(c, last))} wants={last.seen!.wants} />;
  const open = last && showToday(show.timezone, new Date(last.seen!.at)) === walk.day ? openHoldsOn(user.id, last.seen!.cards.map((c) => c.show_card_id)) : [];
  const counts = { n: wantsLeft(user.id, show.id).length, heard: boughtEach(user.id, show.id) };
  const bought = <><ToldLink who={user.id} slug={show.slug} top left={counts} />{live && <JustBought {...toldOf(user.id, show)} />}</>;
  const onMap = stops.filter((s) => s.on_map);
  // What friends at home have been asked, and what came back: that is read first, wherever on the page the card is.
  const waits = stops.flatMap((stop) => stop.items.flatMap((item) => item.carried?.flatMap((c) => (WAITS.has(c.state) ? [{ stop, item, c }] : [])) ?? [])), said = waits.filter((w) => w.c.state !== "asked");
  const { empty } = walk;
  // Next in line somewhere else: that table comes first, and the walk goes on from there. The heading that leads has the id "stop-title".
  const turn = live ? turnAhead(user.id, show, walk.start?.kind === "booth" ? walk.start.label : "", readAt) : null, before = turn && turn.n.table !== current?.show_vendor_id ? turn : null;
  // At a table nobody is at. Once they go on to the next one, and will hear about this one, there is nothing more to say.
  const atEmpty = empty && (empty.stop === current || !empty.reminded) && (
    <EmptyTable
      showId={show.id} vendorName={empty.stop.vendor_name} away={empty.away} now={readAt.getTime()} reminded={empty.reminded}
      instead={empty.instead && { ...empty.instead, next: empty.instead.show_vendor_id === current.show_vendor_id }} className={empty.stop === current ? undefined : "rounded-xl"}
    />
  );

  return (
    <div className="page">
      {top}
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="type-display text-heading md:text-4xl">My walk</h1>
        {current && (
          <p className="type-number text-xl">
            {live ? `Stop ${current.number} of ${walk.total}` : `${plural(walk.total, "booth")}, ${formatDateRange(walk.day, walk.day)}`}
            <span className="sr-only">: {current.booth && `booth ${current.booth}, `}{current.vendor_name}</span>
          </p>
        )}
        {live && <SayAloud text={`${before ? `${turnSays(before.n, before.there).title}. ` : ""}${current ? `Stop ${current.number} of ${walk.total}: ${current.booth && `booth ${current.booth}, `}${current.vendor_name}.` : done.length ? "That is everything on your list." : ""}`} />}
      </div>
      <JustAdded stops={stops.map((s) => ({ number: s.number, booth: s.booth, name: s.vendor_name, cards: s.items.flatMap((i) => i.cards.map((c) => c.show_card_id)) }))} />
      {hunt && <Friends hunt={hunt} base={base} />}
      {walk.along && (
        <div className="-mt-2 mb-4 leading-snug">
          <p><Link href={`${base}/along`} className={cx("inline-flex min-h-11 items-center", link)}><span className="min-w-0 wrap-anywhere">You also look for {andList(walk.along.names)}</span></Link></p>
          <p className="wrap-anywhere empty:hidden">{forFriendsLine(walk.along, walk.total)}</p>
          {live && said.map(({ stop, item, c }) => (
            <p key={`${c.list}:${item.key}`} role="status" className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-bold"><span className="min-w-0 wrap-anywhere">{saidOf(c)} {item.cards[0].name}</span><BoothTag booth={stop.booth} /></p>
          ))}
          {live && waits.length > 0 && <BinderWatch href={`${base}/live?of=along`} version={alongNews(user.id, show.id)} />}
        </div>
      )}
      {gone.length > 0 && (
        <Notice className="mb-4">
          <ul className="space-y-1">{gone.map((g) => <li key={g.show_card_id} className="wrap-anywhere">{g.text}</li>)}</ul>
          <ActionForm action={dismissGoneAction.bind(null, show.id, gone.map((g) => g.show_card_id))}>
            <button type="submit" className="min-h-11 underline decoration-2 underline-offset-4">Got it</button>
          </ActionForm>
        </Notice>
      )}
      {!live && current && (
        <Notice className="mb-4">This is your walk as it stands. It keeps up as vendors fill their cases, and it starts when the doors open.</Notice>
      )}

      {before && <Turn turn={before} showId={show.id} />}
      {live && <TurnWatch who={user.id} slug={show.slug} drawn={turn ? `${turn.n.id}.${turn.n.state}` : ""} />}
      {!current && bought}
      {!current && left}
      {!current && last && <StillHeld at={last} holds={open} />}
      {!current && hunt && <div className="mb-5"><Found hunt={hunt} showId={show.id} base={base} /></div>}
      {!current ? (
        done.length > 0 ? (
          <Panel>
            <h2 id={before ? undefined : "stop-title"} className="type-title text-2xl">That is everything on your list</h2>
            <p className="mt-1 text-muted">{plural(done.length, "booth")} done. A new match or a confirmed hold brings a stop back here.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button href={base}>Search the show</Button>
              <Button href={ROUTES.wants} variant="secondary">Your want list</Button>
            </div>
            {eyes && <EyesOnStop eyes={eyes} className="mt-5 border-t border-line pt-4" />}
          </Panel>
        ) : (
          <>
          {invite}
          {hunt && hunt.others.length > 0 && !hunt.solo ? <EmptyState className={invite ? "mt-5" : undefined} title={hunt.left ? "No table for you right now" : "That is every table"} action={<Button href={`${base}/together`}>See your group</Button>}>{!hunt.left ? "A new card for one of you brings a table back." : `${hunt.others.length === 1 ? `${hunt.others[0]} sees` : "Your friends see"} to the tables that are left.`}</EmptyState> : <EmptyState className={invite ? "mt-5" : undefined} title="Nothing to walk to yet" action={<><Button href={ROUTES.wants}>Write a want list</Button><Button href={base} variant="secondary">Search the show</Button></>}>
            Put the cards you are hunting on your want list and every booth that has one lands here. You can also ask a vendor to hold a card, or tap “Add to my walk” when you search.
          </EmptyState>}
          </>
        )
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start lg:gap-6">
          <div className="min-w-0 space-y-5 lg:col-start-1">
            {packing && carry}
            {empty?.stop !== current && atEmpty}
            {walk.note && <p className="leading-snug font-bold wrap-anywhere" aria-live="polite">{walk.note}</p>}
            {walk.crowd_note && <p className="leading-snug font-bold wrap-anywhere" aria-live="polite">{walk.crowd_note}</p>}
            {bought}
            {left}
            <CurrentStop
              who={user.id} told={live && !helps.includes(current.show_vendor_id)}
              say={live && !done.length && !helps.includes(current.show_vendor_id) && newHere(user, readAt.getTime())}
              key={current.id} stop={current} behind={last && open.length > 0 && <div className="border-b border-line bg-sunken px-4 py-2 md:px-5"><StillHeld at={last} holds={open} /></div>} leads={!before} show={show} live={live} canSkip={stops.length > 1} eyes={eyes}
              away={empty?.stop === current ? atEmpty : walk.left && <JustLeft showId={show.id} vendorName={current.vendor_name} away={walk.left.away} instead={walk.left.instead} onMap={current.on_map} />}
            />
            {hunt && <Found hunt={hunt} showId={show.id} base={base} />}
          </div>
          {walk.map && onMap.length > 0 && (
            <section aria-label="Map" className="min-w-0 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1">
              <WalkMap
                showId={show.id} map={walk.map} start={walk.start} live={live}
                crowd={live ? crowdOn(show, walk.map, readAt)?.areas : undefined}
                stops={onMap.map((s) => ({ number: s.number, booth: s.booth, path: s.path }))} done={done.map((d) => d.booth)} way={onMap[0].directions}
                turn={turn && { ...turnSays(turn.n, turn.there), steps: turn.steps, first: before !== null }}
              />
            </section>
          )}
          <div className="min-w-0 space-y-5 lg:col-start-1">
            {later.length > 0 && <Later stops={later} more={walk.more} base={base} />}
            {!packing && carry}
          </div>
        </div>
      )}

      <Rest walk={walk} show={show} live={live} />
      <ToldLink who={user.id} slug={show.slug} className="mt-4" top={false} left={counts} />
      {eyes && <LookerSwitch showId={show.id} on={eyes.on} />}
      <WalkOn who={user.id} base={`/shows/${show.slug}`} next={current?.id ?? 0} />
      {offlineEnabled() && <WalkSeen who={user.id} slug={show.slug} at={readAt.getTime()} walk={walkCopy(walk)} />}
      <RememberWalk showId={show.id} cards={stops.flatMap((s) => s.items.map((i) => i.key)).sort().join()} route={stops.map((s) => `${s.id}${s.away ? `-${s.away.until}` : ""}`).join()} />
      {current && live && <ScrollToStop turn={before !== null} stop={current.id} />}
      <AutoRefresh everyMs={60_000} />
      <SendDug />
    </div>
  );
}

/** Who they walk with, in one line. The rest is on the group's own page. */
function Friends({ hunt, base }: { hunt: HuntOnWalk; base: string }) {
  return (
    <div className="mb-4 leading-snug">
      <p className="flex flex-wrap items-center gap-x-4">
        <Link href={`${base}/together`} className={cx("inline-flex min-h-11 items-center", link)}><span className="min-w-0 wrap-anywhere">{hunt.others.length ? `With ${andList(hunt.others)}` : "Nobody has joined your group yet"}</span></Link>
        {hunt.waiting.length > 0 && <a href="#found" className={cx("inline-flex min-h-11 items-center", link)}>{hunt.waiting.length > 1 ? `${hunt.waiting.length} answers for you` : `${hunt.waiting[0].by} looked at a card for you`}</a>}
        {hunt.quiet.length > 0 && <Link href={`${base}/together`} className={cx("inline-flex min-h-11 items-center", link)}>No answer yet from {andList(hunt.quiet)}</Link>}
        {hunt.meeting && <span className="min-w-0 font-bold wrap-anywhere" data-meeting>{hunt.meeting}.{hunt.answers.length > 0 && hunt.more ? ` ${hunt.more}` : ""}</span>}
        {hunt.meeting && !hunt.answers.length && hunt.more && <Link href={`${base}/together`} className={cx("inline-flex min-h-11 items-center", link)}>{hunt.more}</Link>}
      </p>
      {hunt.news && <p className="font-bold wrap-anywhere" aria-live="polite">{hunt.news}</p>}
    </div>
  );
}
/** The first thing a friend found, after the stop they are on their way to. */
function Found({ hunt, showId, base }: { hunt: HuntOnWalk; showId: number; base: string }) {
  const [first, ...more] = hunt.waiting;
  if (!first) return null;
  return (
    <section id="found" aria-label="What your friends found" className="scroll-mt-20 rounded-xl border border-line bg-surface p-4">
      <FoundForYou key={first.entry.show_card_id} found={first} showId={showId} base={base} />
      {more.length > 0 && <Link href={`${base}/together`} className={cx("mt-1 inline-flex min-h-11 items-center", link)}>{plural(more.length, "more answer")}</Link>}
    </section>
  );
}

/** After "Done here": what they had asked for at that table and may not need any more. Nobody has to do anything, and the next stop is still what the page is about. */
function StillHeld({ at, holds }: { at: Walk["done"][number]; holds: ReturnType<typeof openHoldsOn> }) {
  if (!holds.length) return null;
  const where = at.booth ? `Booth ${cardTable(at.booth)}` : at.vendor_name, names = andList(holds.map((h) => h.name)), held = holds.every((h) => h.status === "confirmed");
  return (
    <ActionForm action={cancelTheseAction.bind(null, holds.map((h) => h.id))} className="flex flex-wrap items-center gap-x-4 leading-snug">
      <p className="min-w-0 wrap-anywhere" data-still-held>{held ? `${where} is still holding ${names} for you.` : `${where} still has your question to hold ${names}.`} Not going back for {holds.length > 1 ? "them" : "it"}?</p>
      <button type="submit" data-about={names} className={cx("inline-flex min-h-11 items-center text-left", link)}>{held ? "Tell them you don’t need it held" : "Take it back"}</button>
    </ActionForm>
  );
}

/** Whose notebook a number goes in. */
const toldOf = (who: number, show: Show) => ({ who, slug: show.slug, show: { name: show.name, timezone: show.timezone, ends_on: show.ends_on }, had: boughtCards(who, show.id), ticked: tickedBy(who, show.id), added: addedBy(who, show.id), held: heldForMe(who, show.id) });
const askable = (c: { intent: string }) => c.intent !== "pc";

/** A table where they are next or called, before the stop they were on their way to. */
function Turn({ turn: { n, steps, spot, there }, showId }: { turn: NonNullable<ReturnType<typeof turnAhead>>; showId: number }) {
  const says = turnSays(n, there);
  return (
    <section aria-labelledby="stop-title" className="@container mb-5 rounded-xl border-2 border-line-strong bg-surface p-4" data-turn>
      <h2 id="stop-title" className="type-title text-xl wrap-anywhere">{says.title}</h2>
      <p className="mt-1 leading-snug wrap-anywhere">{says.text} {n.booth && <Link href={n.href} className={link}>{n.vendor}</Link>}</p>
      <Steps steps={steps} className="mt-2" />
      {spot && !there && (
        <ActionForm action={walkHereAction.bind(null, showId)} className="mt-2">
          <input type="hidden" name="booth" value={spot} /><input type="hidden" name="turn" value="1" />
          <SubmitButton variant="secondary" size="sm" className="min-h-11!">I’m at {spot} now</SubmitButton>
        </ActionForm>
      )}
    </section>
  );
}
function CurrentStop({ who, told, behind, say, stop, leads, show, live, canSkip, eyes, away }: { /** Nothing comes before it. */ leads: boolean; who: number; told: boolean; /** They are new, and this is their first table. */ say: boolean; stop: WalkStop; show: Show; live: boolean; canSkip: boolean; eyes: WalkEyes | null; away: ReactNode; /** What is still open at the table they come from: under the way to this one, where the page stands after "Done here". */ behind: ReactNode }) {
  const act = walkStopAction.bind(null, show.id, stop.id);
  // On the way there, or under a list long enough to hide it: then it stands before the cards.
  const eyesFirst = eyes?.offer && (eyes.offer.how === "past" || stop.items.length > 2);
  const own = stop.items.filter((i) => i.reason !== "friend"), theirs = stop.items.filter((i) => i.reason === "friend");
  const bring = [...new Set(stop.items.filter((i) => i.reason === "trade" || i.reason === "loop").flatMap((i) => i.bring))];
  const lies = live ? inCasePhoto(show, stop.show_vendor_id, stop.items.flatMap((i) => i.cards.map((c) => c.show_card_id))) : null;
  return (
    // With large text (fewer than 19rem on a line) nothing stays put over the steps: "Done here" stands where the stop ends.
    <section id="current-stop" aria-labelledby={leads ? "stop-title" : "stop-name"} className="@container rounded-xl border-2 border-line-strong bg-surface shadow-case">
      <div className="felt rounded-t-[0.6rem] p-4 md:p-5 @max-[19rem]:p-3">
        <div className="flex flex-wrap items-center gap-4 @max-[19rem]:gap-2">
          <span className="flex min-w-20 shrink-0 flex-col items-center rounded-lg bg-[#ffe23d] px-3 py-2.5 text-[#171500] @max-[19rem]:max-w-full @max-[19rem]:flex-row @max-[19rem]:flex-wrap @max-[19rem]:gap-x-2 @max-[19rem]:py-1">
            <span className="text-sm leading-none font-bold">Booth</span>
            <span className={cx("type-number mt-1 leading-none wrap-anywhere @max-[19rem]:mt-0", stop.booth.length > 5 ? "text-2xl" : "text-5xl @max-[19rem]:text-4xl")}>{stop.booth || "TBA"}</span>
            {stop.was && <span className="mt-1 max-w-24 text-center text-sm leading-tight font-bold wrap-anywhere @max-[19rem]:mt-0 @max-[19rem]:max-w-none">was {stop.was}</span>}
          </span>
          <div className="min-w-0 flex-1 basis-32">
            <p className={cx("text-sm font-bold text-on-felt-muted", live && leads && !stop.skipped && "@max-[19rem]:hidden")}>{!live ? "First stop" : !leads ? "After that" : stop.skipped ? "You put this one off" : "Go to"}</p>
            <h2 id={leads ? "stop-title" : "stop-name"} className="type-title text-2xl wrap-anywhere @max-[19rem]:scroll-mt-14 @max-[19rem]:text-xl">
              <Link href={`/shows/${show.slug}/vendors/${stop.show_vendor_id}`} className="underline-offset-4 hover:underline">{stop.vendor_name}</Link>
            </h2>
          </div>
        </div>
        <Steps steps={stop.directions} className="mt-4 @max-[19rem]:mt-2" />
      </div>
      {away}
      {behind}
      {stop.timing && <p className={cx("px-4 py-2.5 font-bold md:px-5", stop.due ? "bg-reserved-bg text-reserved-fg" : "bg-sunken")}>{stop.timing}</p>}
      {stop.since && <p className="bg-sunken px-4 py-2.5 font-bold wrap-anywhere md:px-5">{back(stop)}</p>}
      {bring.length > 0 && <p className="bg-trade-bg px-4 py-2.5 font-bold text-trade-fg md:px-5">Have ready: {bring.join(", ")}</p>}
      {eyes && eyesFirst && <EyesOnStop eyes={eyes} className="border-b border-line bg-sunken px-4 py-3 md:px-5" />}
      <div className="p-4 md:p-5">
        <h3 className="sr-only">What to ask for</h3>
        <ul className="space-y-4">{own.slice(0, LISTED).map((i) => <Item key={i.key} item={i} timed={Boolean(stop.timing)} showId={show.id} live={live} who={who} base={`/shows/${show.slug}`} />)}</ul>
        {own.length > LISTED && (
          <details className="mt-3">
            <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-2 underline-offset-4">{own.length - LISTED} more at this booth</summary>
            <ul className="mt-2 space-y-4">{own.slice(LISTED).map((i) => <Item key={i.key} item={i} timed={Boolean(stop.timing)} showId={show.id} live={live} who={who} base={`/shows/${show.slug}`} />)}</ul>
          </details>
        )}
        {lies && <Crop photo={lies.photo} spots={lies.dots} ratio={2} alt={`Photo of the case, with a ring around ${lies.dots.length === 1 ? "the card" : "each of the cards"}`} className="mt-4" />}
        {stop.digs.length > 0 && (
          <div className={own.length ? "mt-4 border-t border-line pt-4" : undefined} data-dig-stop>
            {stop.digs.map((d, i) => (
              <div key={i} className="mb-3">
                <p className="type-title text-lg wrap-anywhere">Dig here: {digWords(d)}</p>
                <p className="mt-0.5 leading-snug wrap-anywhere">{missWords(d.sets)} Ask for {askFor(d)}. {NOT_KNOWN}</p>
              </div>
            ))}
            <Button href={`/shows/${show.slug}/dig/${stop.show_vendor_id}`} variant="secondary">My numbers, to dig with</Button>
          </div>
        )}
        {theirs.length > 0 && (
          <div className={own.length || stop.digs.length ? "mt-4 border-t border-line pt-4" : undefined}>
            <ul className="space-y-4">{theirs.slice(0, FOR_FRIENDS).map((i) => <Item key={i.key} item={i} timed={false} showId={show.id} live={live} who={who} base={`/shows/${show.slug}`} />)}</ul>
            {theirs.length > FOR_FRIENDS && (
              <details className="mt-3">
                <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-2 underline-offset-4">{plural(theirs.length - FOR_FRIENDS, "more card")} for your friends</summary>
                <ul className="mt-2 space-y-4">{theirs.slice(FOR_FRIENDS).map((i) => <Item key={i.key} item={i} timed={false} showId={show.id} live={live} who={who} base={`/shows/${show.slug}`} />)}</ul>
              </details>
            )}
          </div>
        )}
        {told && <ToldAtStop {...toldOf(who, show)} cards={stop.items.filter((i) => i.key.startsWith("card:")).flatMap((i) => i.cards.filter(askable).map((c) => askedOf(c, stop)))}
          wants={Object.fromEntries(stop.items.flatMap((i) => (i.wants ? i.cards.map((c) => [c.show_card_id, i.wants!] as const) : [])))} />}
        {live && <LineAtStop who={who} stop={stop} show={show} />}
        {say && <p><SayLink /><SayAtStop stop={stop} slug={show.slug} /></p>}
      </div>
      {eyes && !eyesFirst && <EyesOnStop eyes={eyes} className="border-t border-line bg-sunken px-4 py-3 md:px-5" />}
      {live && (
        <ActionForm action={act} className={cx("z-10 rounded-b-[0.6rem] border-t border-line bg-surface p-3 md:p-4", /* "Here" is not this table while another one comes first. */ leads && "sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] @max-[19rem]:static md:bottom-0")}>
          <input type="hidden" name="tick" value={stop.id} />
          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton name="op" value="done" size="lg" className="min-w-0 flex-1 basis-40 px-3!" pendingLabel="Finding the next one…">{canSkip ? "Done here, next stop" : "Done here"}</SubmitButton>
            {canSkip && <SubmitButton name="op" value="skip" variant="ghost" size="lg" className="shrink-0 px-3! text-base!">Skip for now</SubmitButton>}
          </div>
        </ActionForm>
      )}
    </section>
  );
}

function Item({ item, timed, showId, live, who, base }: { item: WalkItem; timed: boolean; showId: number; live: boolean; who: number; base: string }) {
  const hold = item.reason === "held" ? openHoldsOn(who, [item.cards[0].show_card_id]).find((h) => h.status === "confirmed") : undefined;
  return (
    <li>
      <div className="flex gap-3">
        <div className="w-13 shrink-0"><CardFace card={item.cards[0]} compact /></div>
        <div className="min-w-0">
          <p className="type-title text-base wrap-anywhere"><Link href={item.href} className="underline-offset-4 hover:underline">{item.title}</Link></p>
          <p className="mt-0.5 leading-snug">{item.ask}</p>
          {item.key.startsWith("card:") && item.reason !== "friend" && <CheckCopy id={Number(item.key.slice(5))} href={item.href} />}
          {hold && <KeptForYou hold={hold} />}
          {item.eta && !timed && <p className="mt-0.5 text-sm text-muted">When you said you would come: “{item.eta}”</p>}
        </div>
      </div>
      {item.friends && <LookForFriend showId={showId} showCardId={item.cards[0].show_card_id} friends={item.friends} live={live} />}
      {item.carried && live && <ForAlong who={who} base={base} card={item.cards[0].show_card_id} carried={item.carried} />}
    </li>
  );
}

/** "Take a number", for a table with three people in front of it. */
function LineAtStop({ who, stop, show }: { who: number; stop: WalkStop; show: Show }) {
  const line = lineAtStop(who, show, stop.show_vendor_id, stop.away !== null);
  if (!line || (!line.can && !line.mine)) return null;
  const cards = stop.items.filter((i) => i.key.startsWith("card:")).flatMap((i) => i.cards.filter(askable)).slice(0, 4).map((c) => ({ id: c.show_card_id, title: cardTitle(c) }));
  return <LineHere walk who={who} slug={show.slug} table={stop.show_vendor_id} vendor={stop.vendor_name} here={line} cards={cards} signIn="" />;
}

/** For the first card they came for; a second one is named where they could ask for both. */
function SayAtStop({ stop, slug }: { stop: WalkStop; slug: string }) {
  const [first, second] = stop.items.filter((i) => i.key.startsWith("card:")), c = first?.cards[0];
  const hold = first?.reason === "held" ? "yes" : first?.reason === "asked" ? "asked" : undefined;
  return <Say slug={slug} live soon card={c ? sayCard(c, { hold, lot: lotTag(c.show_card_id)?.size, away: stop.away?.about, other: second?.cards[0].name }) : null} />;
}

/** For a card that others have here as well: hold it, note how it is, and compare. */
async function CheckCopy({ id, href }: { id: number; href: string }) {
  const user = await getCurrentUser(), entry = getCaseEntry(id), show = entry && getShow(entry.show_id);
  const count = show && showPhase(show) === "live" && copyCount(entry, user?.id ?? null);
  if (!count || count.id !== id) return null;
  return <Link href={`${href}/copies#check-${id}`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">One of {count.total} copies here: check this one</Link>;
}

/** Stops in sight after the next one: the way changes at each table, and the map shows all of them. */
const AHEAD = 3;
function Later({ stops, more, base }: { stops: WalkStop[]; more: number; base: string }) {
  const rest = stops.length > AHEAD + 1 ? stops.slice(AHEAD) : [], list = "divide-y divide-line rounded-xl border border-line bg-surface";
  return (
    <section aria-labelledby="later-title">
      <p><Link href={`${base}/walk/order`} prefetch={false} className={cx("inline-flex min-h-11 items-center", link)}>Change the order</Link></p>
      <h2 id="later-title" className="type-title mb-2 text-xl">After that</h2>
      <ol className={list}>{stops.slice(0, stops.length - rest.length).map((s) => <LaterStop key={s.id} stop={s} base={base} />)}</ol>
      {rest.length > 0 && <div className="mt-2"><More label={`${rest.length} more stops`}><ol start={AHEAD + 1} className={list}>{rest.map((s) => <LaterStop key={s.id} stop={s} base={base} />)}</ol></More></div>}
      {more > 0 && <p className="mt-2 text-sm text-muted">{plural(more, "more booth")} on your list. They come in as you finish these.</p>}
    </section>
  );
}
function LaterStop({ stop: s, base }: { stop: WalkStop; base: string }) {
  return (
          <li className="flex gap-3 px-4 py-3">
            <span className="type-number grid size-8 shrink-0 place-items-center rounded-full bg-[#171500] text-lg text-[#ffe23d] ring-1 ring-line-strong">{s.number}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <BoothTag booth={s.booth} was={s.was} />
                <Link href={`${base}/vendors/${s.show_vendor_id}`} className="min-w-0 font-bold wrap-anywhere underline-offset-4 hover:underline">{s.vendor_name}</Link>
                {s.skipped && <span className="text-sm text-muted">Put off</span>}
                <AwayTag away={s.away} />
              </div>
              <ul className="mt-1 text-sm">
                {s.items.slice(0, 3).map((i) => <li key={i.key} className="line-clamp-2 wrap-anywhere">{i.title}</li>)}
                {s.items.length > 3 && <li className="text-muted">and {s.items.length - 3} more</li>}
                {s.digs.map((d, i) => <li key={i} className="wrap-anywhere">Dig here: {digWords(d)}. {missWords(d.sets)}</li>)}
              </ul>
              {s.timing && <p className="mt-1 text-sm font-bold">{s.timing}</p>}
              {s.since && <p className="mt-1 text-sm font-bold wrap-anywhere">{back(s)}</p>}
              {!s.on_map && s.directions.map((d, i) => <p key={i} className="mt-1 text-sm text-muted">{d}</p>)}
            </div>
          </li>
  );
}

/** `folded`: one line with the names, so that on a phone the first stop stays in sight. */
function Carry({ bring, packing, folded }: { bring: Walk["bring"]; packing: boolean; folded: boolean }) {
  const cards = (
    <ul className="space-y-2">
        {bring.map((b) => (
          <li key={b.name} className="leading-snug wrap-anywhere">
            <span className="font-bold">Your {b.name}</span>{" "}
            <span className="text-muted">
              {b.sure ? "for the trade you agreed with" : "in case you settle the trade with"} {b.vendor_name}{b.booth && `, ${b.booth}`}
            </span>
          </li>
        ))}
      </ul>
  );
  if (!folded) return <Panel as="section" title={packing ? "Pack these before you go" : "Cards to have on you"}>{cards}</Panel>;
  return (
    <details className="group rounded-xl border border-line bg-surface">
      <summary className="flex min-h-12 items-center gap-3 px-4 py-2 leading-snug">
        <span className="min-w-0 flex-1 wrap-anywhere"><span className="font-bold">Pack before you go:</span> {bring.map((b) => b.name).join(", ")}</span>
        <span className="shrink-0 text-sm font-bold underline underline-offset-4 group-open:hidden">Why</span>
      </summary>
      <div className="border-t border-line p-4">{cards}</div>
    </details>
  );
}

const weekday = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
/** What is behind them, and what is not for today. */
function Rest({ walk, show, live }: { walk: Walk; show: Show; live: boolean }) {
  const { done } = walk, holds = walk.aside.filter((a) => a.hold), aside = walk.aside.filter((a) => !a.hold);
  if (!done.length && !walk.aside.length) return null;
  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-2">
      {holds.length > 0 && (
        <section aria-labelledby="other-day" data-other-day>
          <h2 id="other-day" className="type-title mb-2 text-xl">Also asked, for another day</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {holds.map((a) => (
              <li key={a.key} className="px-4 py-3">
                <p className="font-bold wrap-anywhere">{a.hold!.at}, {weekday(a.hold!.day)}</p>
                <Link href={a.href} className="wrap-anywhere underline underline-offset-4">{a.title}</Link>
                <p className="mt-0.5 text-sm text-muted wrap-anywhere">{a.text}</p>
                <PutOnWalk card={a.hold!.card} title={a.title} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {done.length > 0 && (
        <section aria-labelledby="done-title">
          <h2 id="done-title" className="type-title mb-2 text-xl">Done</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {done.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><BoothTag booth={d.booth} /><span className="min-w-0 font-bold wrap-anywhere">{d.vendor_name}</span></p>
                  <p className="mt-1 line-clamp-2 text-sm text-muted wrap-anywhere">{d.cards.join(", ")}</p>
                  {d.since && <Link href={`/shows/${show.slug}/new#t${d.show_vendor_id}`} className={cx("inline-flex min-h-11 items-center", link)}>{newSince(d.since)}</Link>}
                </div>
                {live && (
                  <ActionForm action={walkStopAction.bind(null, show.id, d.id)} className="shrink-0">
                    <input type="hidden" name="tick" value={d.id} />
                    <SubmitButton name="op" value="reopen" variant="ghost" size="sm" className="-mr-3">Put back<span className="sr-only"> booth {d.booth}, {d.vendor_name}</span></SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
          {live && (
            <ActionForm action={restartWalkAction.bind(null, show.id)} className="mt-1">
              <SubmitButton variant="ghost" size="sm" className="-ml-3">Start the walk again</SubmitButton>
            </ActionForm>
          )}
        </section>
      )}
      {aside.length > 0 && (
        <section aria-labelledby="aside-title">
          <h2 id="aside-title" className="type-title mb-2 text-xl">Not on this walk</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {aside.map((a) => (
              <li key={a.key} className="px-4 py-3">
                <Link href={a.href} className={cx("wrap-anywhere", link)}>{a.title}</Link>
                <p className="mt-0.5 text-sm text-muted">{a.text}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default withWord(WalkPage);
