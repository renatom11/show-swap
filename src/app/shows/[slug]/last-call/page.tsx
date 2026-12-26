import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { sweepLastCallLater } from "@/app/_lib/lastCall";
import { tasteFor } from "@/app/_lib/taste";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { AwayTag } from "@/components/away/AwayTag";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { CallTag } from "@/components/last-call/CallTag";
import { MarketValue, NotThePrice } from "@/components/MarketValue";
import { WarmUpInvite } from "@/components/taste/WarmUpInvite";
import { Steps } from "@/components/route/Steps";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState, Panel } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { breaksAt, canWarmUp, getLastCall, getShowBySlug, hasNoWants, marketValues, opensOn, type BoothBreak, type LastCall, type LastCallBooth, type LastCallCard, type MarketValues } from "@/lib/data";
import { hoursText, shortTime } from "@/lib/hours";
import { WalkMap } from "../walk/WalkMap";
import { BeenThere } from "./BeenThere";
import { TimeLeft } from "./TimeLeft";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Last call at ${show.name}` : "Show not found" };
}

const link = "font-bold underline decoration-2 underline-offset-4";

/** "These 4 booths are on one short loop, about 6 minutes of walking." */
function loopText(call: LastCall): string {
  const n = call.booths.filter((b) => b.number !== null).length;
  const walking = `about ${plural(call.walking ?? 0, "minute")} of walking`;
  if (n === 0) return call.booths.length ? "These vendors are happy to talk before the doors close." : "";
  if (n === 1) return `One booth is worth a last pass, ${walking} with the way out.`;
  return `These ${n} booths are on one short loop, ${walking}.`;
}

async function LastCallPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await getCurrentUser();
  const call = getLastCall(user?.id ?? null, show.id);
  const { doors, phase } = call;
  sweepLastCallLater(show.id);
  const top = (
    <p className="mb-1">
      <Link href={base} className={cx("inline-flex min-h-11 items-center", link)}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link>
    </p>
  );

  if (!doors || doors.state === "closed") {
    const opens = phase === "upcoming" ? opensOn(show, show.starts_on) : null;
    const back = doors && doors.day < show.ends_on;
    return (
      <div className="page max-w-2xl!">
        {top}
        <h1 className="sr-only">Last call</h1>
        <EmptyState
          title={phase === "upcoming" ? "The last call comes at the end of the day" : back ? "The doors are closed for today" : "The doors are closed"}
          action={<Button href={phase === "past" || (doors && !back) ? ROUTES.shows : base}>{phase === "past" || (doors && !back) ? "Find the next show" : "Search the show"}</Button>}
        >
          {phase === "upcoming" ? `In the last hours of a show, vendors say which cards they would like to talk about before closing.${opens === null ? "" : ` The doors open at ${shortTime(opens)}.`}`
            : back ? "Vendors start again tomorrow." : "What was on last call here is on its way home."}
        </EmptyState>
      </div>
    );
  }

  const away = breaksAt(show);
  const values = marketValues(call.booths.flatMap((b) => b.cards.map((c) => c.card.id)));
  const loop = call.booths.filter((b) => b.number !== null);
  const rest = call.booths.filter((b) => b.number === null);
  const text = loopText(call);
  const listless = (!user || hasNoWants(user.id)) && call.matches === 0 && canWarmUp(show);

  return (
    <div className="page">
      {top}
      <section className="felt rounded-xl p-4 md:p-6">
        <h1 className="type-title text-lg text-on-felt">Last call</h1>
        {doors.left !== null ? (
          <TimeLeft minutes={doors.left} closes={doors.demo ? "This is the demo show: its doors are always about an hour from closing." : `Doors close at ${shortTime(doors.closes!)}.`} />
        ) : (
          <p className="type-display text-heading md:text-4xl">One more lap before you go</p>
        )}
        {text && <p className="mt-3 max-w-2xl text-lg leading-snug font-bold md:text-xl">{text}</p>}
        {user && call.matches > 0 && <p className="mt-1 max-w-2xl text-on-felt">{call.matches === 1 ? "One card on last call is" : `${call.matches} cards on last call are`} for you. Those booths come first when time is short.</p>}
      </section>

      {!user && call.booths.length > 0 && (
        <Panel className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 basis-72 grow"><b>This lap could be yours.</b> <span className="text-muted">Sign in and the cards that match your want list, your sets or what you looked at come first.</span></p>
          <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(`${base}/last-call`)}`}>Sign in</Button>
        </Panel>
      )}

      {call.booths.length === 0 ? (
        <EmptyState
          className="mt-5" title={call.done.length ? "That was the whole lap" : "No vendor has called a card yet"}
          action={<><Button href={base}>Search the show</Button>{user && <Button href={`${base}/walk`} variant="secondary">My walk</Button>}</>}
        >
          {call.done.length ? "You have been to every booth that wanted to talk before closing. New ones show up here." : "Toward the end of the day vendors name the cards they would like to talk about. They show up here, yours first."}
        </EmptyState>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
          <div className="min-w-0 space-y-4">
            {Object.keys(values).length > 0 && <NotThePrice />}
            {loop.length > 0 && <ol className="space-y-4">{loop.map((b) => <Booth level="h2" key={b.show_vendor_id} booth={b} base={base} showId={show.id} values={values} signedIn={Boolean(user)} away={away.get(b.show_vendor_id)} />)}</ol>}
            {rest.length > 0 && (
              <section aria-labelledby="rest-title">
                {loop.length > 0 && <h2 id="rest-title" className="type-title mt-6 mb-2 text-xl">If there is time after that</h2>}
                <ul className="space-y-4">{rest.map((b) => <Booth level={loop.length > 0 ? "h3" : "h2"} key={b.show_vendor_id} booth={b} base={base} showId={show.id} values={values} signedIn={Boolean(user)} away={away.get(b.show_vendor_id)} />)}</ul>
              </section>
            )}
          </div>
          {call.map && loop.length > 0 && (
            <section aria-label="Map of the route" className="min-w-0 lg:sticky lg:top-20">
              <WalkMap showId={show.id} map={call.map} start={call.start} live={Boolean(user)} stops={loop.map((b) => ({ number: b.number!, booth: b.booth, path: b.path }))} done={call.done.map((d) => d.booth)} />
            </section>
          )}
        </div>
      )}
      {listless && (
        <WarmUpInvite slug={show.slug} played={(await tasteFor(user?.id ?? null)).length > 0} className="mt-6">{user ? "Add the wants it suggests, and a card on last call that matches comes first here." : "At the end you see which booths have cards you like."}</WarmUpInvite>
      )}
      {call.done.length > 0 && call.booths.length > 0 && <p className="mt-6 text-muted">Been there: {call.done.map((d) => d.vendor_name).join(", ")}.</p>}
      {doors.state === "before" && <p className="mt-6 text-muted">The doors are open {hoursText(doors)}.</p>}
      <AutoRefresh everyMs={60_000} />
    </div>
  );
}

function Booth({ level: Heading, booth: b, base, showId, values, signedIn, away }: { level: "h2" | "h3"; away?: BoothBreak; booth: LastCallBooth; base: string; showId: number; values: MarketValues; signedIn: boolean }) {
  return (
    <li className={cx("rounded-xl border-2 bg-surface p-4", b.pulls ? "border-line-strong" : "border-line")}>
      <div className="flex items-start gap-3">
        {b.number !== null && <span className="type-number grid size-8 shrink-0 place-items-center rounded-full bg-[#171500] text-lg text-[#ffe23d] ring-1 ring-line-strong"><span className="sr-only">Stop </span>{b.number}</span>}
        <div className="min-w-0 flex-1">
          <Heading className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg">
            <BoothTag booth={b.booth} />
            <Link href={`${base}/vendors/${b.show_vendor_id}`} className="type-title min-w-0 wrap-anywhere underline-offset-4 hover:underline">{b.vendor_name}</Link>
            <AwayTag away={away} />
          </Heading>
        </div>
      </div>
      {/* Below the number, not beside it: they need the width. */}
      <div className="@container"><Steps steps={b.directions} className="mt-2" /></div>
      {b.promises.length > 0 && (
        <ul className="mt-3 space-y-2">
          {b.promises.map((p) => (
            <li key={p.key} className="rounded-lg bg-reserved-bg px-3 py-2 leading-snug text-reserved-fg">
              <Link href={p.href} className="font-bold wrap-anywhere underline underline-offset-4">{p.title}</Link>
              <span className="block text-sm">{p.ask}</span>
            </li>
          ))}
        </ul>
      )}
      {b.cards.length > 0 && (
        <>
          <CallTag className="mt-3 text-sm!" />
          <ul className="mt-2 space-y-3">{b.cards.map((c) => <CalledRow key={c.card.show_card_id} item={c} base={base} value={values[c.card.id]} />)}</ul>
        </>
      )}
      {signedIn && <div className="mt-3"><BeenThere showId={showId} showVendorId={b.show_vendor_id} vendor={b.vendor_name} /></div>}
    </li>
  );
}

function CalledRow({ item: { card, why }, base, value }: { item: LastCallCard; base: string; value: MarketValues[number] }) {
  const details = [cardGradeLine(card), cardSetLine(card)].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-start gap-3">
      <div className="w-12 shrink-0"><CardFace card={card} compact /></div>
      <div className="min-w-0 flex-1 basis-32 leading-snug">
        <Link href={`${base}/cards/${card.show_card_id}`} className="font-bold wrap-anywhere underline-offset-4 hover:underline">{card.name}</Link>
        {details && <p className="text-sm text-muted wrap-anywhere">{details}</p>}
        {why && <p className="mt-0.5 text-sm font-bold">{why}</p>}
        {card.location === "behind_case" && <p className="mt-0.5 text-sm">Behind the case: ask for it.</p>}
      </div>
      <MarketValue value={value} layout="stack" className="shrink-0" />
    </li>
  );
}

export default withWord(LastCallPage);
