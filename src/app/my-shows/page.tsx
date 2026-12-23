import type { Metadata } from "next";
import Link from "next/link";
import { BoothTag } from "@/components/BoothTag";
import { plural } from "@/components/format";
import { PhasePill, ShowCard as ShowSummary } from "@/components/ShowCard";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listMyShows, listShows, peopleLooking, pendingCountForVendor, nowIso, type MyShow } from "@/lib/data";
import { formatDateRange, showPhase } from "@/lib/format";
import { lookingLine } from "@/lib/worth/words";
import type { RouteProps } from "../cards/_lib/options";
import { JoinForm } from "./_components/JoinForm";

export const metadata: Metadata = { title: "My shows" };

function MyShowRow({ show, today, looking }: { show: MyShow; today: string; looking?: number }) {
  const phase = showPhase(show, today);
  const place = [show.venue, [show.city, show.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  return (
    <article className="relative flex min-w-0 flex-wrap items-start gap-4 rounded-xl border border-line bg-surface p-4 hover:border-line-strong has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus">
      <BoothTag booth={show.booth} size="lg" />
      <div className="min-w-0 flex-1 basis-40">
        <div className="flex flex-wrap-reverse items-start justify-between gap-x-3 gap-y-2">
          <h3 className="type-title min-w-0 text-lg wrap-break-word">
            <Link href={`/my-shows/${show.slug}`} className="outline-none after:absolute after:inset-0">{show.name}</Link>
          </h3>
          <PhasePill phase={phase} />
        </div>
        <p className="mt-1 text-sm font-semibold">{formatDateRange(show.starts_on, show.ends_on)}</p>
        {place && <p className="text-sm text-muted">{place}</p>}
        <p className="mt-3 text-sm font-bold tabular-nums">
          {show.card_count === 0 ? "Your case is empty" : `${plural(show.card_count, "card")} in your case`}
        </p>
        {looking && <p className="mt-1 text-sm">{lookingLine(looking, true)}</p>}
      </div>
    </article>
  );
}

export default async function MyShowsPage({ searchParams }: RouteProps) {
  const user = await requireUser("/my-shows");
  const { left } = await searchParams;
  const today = nowIso();
  const mine = listMyShows(user.id);
  const current = mine.filter((s) => showPhase(s, today) !== "past");
  const past = mine.filter((s) => showPhase(s, today) === "past").reverse();
  const joined = new Set(mine.map((s) => s.id));
  const open = listShows({ upcoming: true, today }).filter((s) => !joined.has(s.id));
  const running = listShows({ organizerId: user.id, upcoming: true, today });
  const waiting = pendingCountForVendor(user.id);
  const looking = peopleLooking(user.id, [...current, ...open].map((s) => s.id));

  return (
    <div className="page">
      <PageHeader
        title="My shows"
        subtitle="The shows you are vending at. Open one to fill your display case and keep it up to date from the booth."
        actions={
          <>
            <Button href={waiting > 0 ? "/reservations?tab=requests" : "/reservations"} variant="secondary">
              Holds
              {waiting > 0 && <span className="type-number rounded-full bg-danger px-1.5 text-xs leading-5 text-on-danger">{waiting}<span className="sr-only"> to answer</span></span>}
            </Button>
            <Button href="/cards" variant="secondary">My cards</Button>
          </>
        }
      />
      {left && <Notice tone="success" className="mb-4">You left the show. Your cards are still in your collection.</Notice>}
      {waiting > 0 && (
        <Notice className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>{waiting === 1 ? "1 person is" : `${waiting} people are`} waiting to hear if you will hold a card.</span>
          <Link href="/reservations?tab=requests" className="underline underline-offset-4">Answer hold requests</Link>
        </Notice>
      )}

      {running.length > 0 && (
        <section aria-labelledby="running" className="mb-10">
          <h2 id="running" className="type-title mb-3 text-xl">You run</h2>
          <ul className="panel-grid">
            {running.map((s) => <li key={s.id} className="flex"><ShowSummary show={s} phase={showPhase(s, today)} vendor_count={s.vendor_count} card_count={s.card_count} href={`/shows/${s.slug}`} className="flex-1" /></li>)}
          </ul>
        </section>
      )}

      <section aria-labelledby="vending">
        <h2 id="vending" className="type-title mb-3 text-xl">You are vending at</h2>
        {current.length === 0 ? (
          <EmptyState title="You have no table at a show yet">
            {open.length > 0 ? "Join one of the shows below. You only need a booth number, and you can add that later." : "No show is open for sign-up right now."}
          </EmptyState>
        ) : (
          <div className="panel-grid">{current.map((s) => <MyShowRow key={s.id} show={s} today={today} looking={looking.get(s.id)} />)}</div>
        )}
      </section>

      <section aria-labelledby="joinable" className="mt-10">
        <h2 id="joinable" className="type-title mb-3 text-xl">Shows you can join</h2>
        {open.length === 0 ? (
          <p className="text-muted">
            {current.length > 0 ? "You are in every show that is open right now." : "Nothing is listed yet."} Running a show yourself?{" "}
            <Link href="/shows/new" className="font-bold text-ink underline underline-offset-4">List it on ShowSwap</Link>.
          </p>
        ) : (
          <ul className="panel-grid">
            {open.map((s) => (
              <li key={s.id} className="min-w-0 space-y-2">
                <ShowSummary show={s} phase={showPhase(s, today)} vendor_count={s.vendor_count} card_count={s.card_count} href={`/shows/${s.slug}`}>
                  {looking.has(s.id) && <p className="mt-1 text-sm">{lookingLine(looking.get(s.id)!, false)}</p>}
                </ShowSummary>
                <details className="rounded-xl border border-line bg-surface px-4 py-3">
                  <summary className="font-bold">Join as a vendor</summary>
                  <div className="mt-4"><JoinForm showId={s.id} showName={s.name} /></div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="past" className="mt-10">
          <h2 id="past" className="type-title mb-3 text-xl">Past shows</h2>
          <div className="panel-grid">{past.map((s) => <MyShowRow key={s.id} show={s} today={today} />)}</div>
        </section>
      )}
    </div>
  );
}
