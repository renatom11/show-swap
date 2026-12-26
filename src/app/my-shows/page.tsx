import type { Metadata } from "next";
import Link from "@/components/Link";
import { BoothTag } from "@/components/BoothTag";
import { PhasePill, ShowCard as ShowSummary } from "@/components/ShowCard";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { helpingAt, justListed, listMyShows, listShows, peopleLooking, pendingCountForVendor, nowIso, wentAtTwo, type MyShow } from "@/lib/data";
import { formatDateRange, showPhase } from "@/lib/format";
import { noCards } from "@/lib/tables/none";
import { lookingLine } from "@/lib/worth/words";
import type { RouteProps } from "../cards/_lib/options";
import { caseCount } from "./_lib/caseCount";

export const metadata: Metadata = { title: "My table" };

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
          <PhasePill phase={phase} off={show.called_off} />
        </div>
        <p className="mt-1 text-sm font-semibold">{formatDateRange(show.starts_on, show.ends_on)}</p>
        {place && <p className="text-sm text-muted">{place}</p>}
        <p className="mt-3 text-sm font-bold tabular-nums">
          {caseCount(show.case, noCards(show))}
        </p>
        {looking && !noCards(show) && <p className="mt-1 text-sm">{lookingLine(looking, true)}</p>}
      </div>
    </article>
  );
}

async function MyShowsPage({ searchParams }: RouteProps) {
  const user = await requireUser("/my-shows");
  const { left } = await searchParams;
  const today = nowIso();
  const mine = listMyShows(user.id);
  const current = mine.filter((s) => showPhase(s, today) !== "past");
  const past = mine.filter((s) => showPhase(s, today) === "past").reverse();
  const joined = new Set(mine.map((s) => s.id));
  const all = listShows({ upcoming: true, today }).filter((s) => !joined.has(s.id)), open = [...all.filter((s) => !justListed(s)), ...all.filter(justListed)];
  const running = listShows({ organizerId: user.id, upcoming: true, today, calledOff: true });
  const helping = helpingAt(user.id);
  const waiting = pendingCountForVendor(user.id);
  const looking = peopleLooking(user.id, [...current, ...open].map((s) => s.id));

  return (
    <div className="page">
      <PageHeader title="My table" subtitle={current.length ? undefined : "Bring your collection in once, and people at the show find your cards and your booth."} />
      {left && <Notice tone="success" className="mb-4">You left the show. Your cards are still in your collection.</Notice>}
      {helping && (
        <p className="mb-6"><Button href={`/shows/${helping.slug}/help?table=1`} size="lg" className="w-full md:w-auto">You help at {helping.vendor}’s table: open it</Button></p>
      )}
      {waiting > 0 && (
        <p className="mb-6"><Button href="/reservations?tab=requests" size="lg" className="w-full md:w-auto">{waiting === 1 ? "Answer 1 hold request" : `Answer ${waiting} hold requests`}</Button></p>
      )}

      {current.length > 0 && (
        <section aria-labelledby="mine">
          <h2 id="mine" className="type-title mb-3 text-xl">{current.every(noCards) ? "Open your table" : "Open your case"}</h2>
          <div className="panel-grid">{current.map((s) => <MyShowRow key={s.id} show={s} today={today} looking={looking.get(s.id)} />)}</div>
        </section>
      )}

      {wentAtTwo(user.id) && <p className="mt-6"><Link href="/my-shows/what-went" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">What went, all shows</Link></p>}

      {/* A tap leads to the form: a booth number, and that can wait. */}
      {open.length > 0 && (
        <section aria-labelledby="joinable" className={current.length > 0 ? "mt-10" : undefined}>
          <h2 id="joinable" className="type-title mb-3 text-xl">{current.length > 0 ? "Other shows you can join" : "Which show is your table at?"}</h2>
          <ul className="panel-grid">
            {open.map((s) => (
              <li key={s.id} className="flex min-w-0">
                <ShowSummary show={s} phase={showPhase(s, today)} href={`/my-shows/${s.slug}`} className="flex-1">
                  {looking.has(s.id) && <p className="mt-1 text-sm">{lookingLine(looking.get(s.id)!, false)}</p>}
                  <p className="mt-2 font-bold">Join with a table →</p>
                </ShowSummary>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!open.length && !current.length && <EmptyState title="No show is open for sign-up right now">Shows that list themselves on ShowSwap appear here.</EmptyState>}

      {running.length > 0 && (
        <section aria-labelledby="running" className="mt-10">
          <h2 id="running" className="type-title mb-3 text-xl">Shows you run</h2>
          <ul className="panel-grid">
            {running.map((s) => <li key={s.id} className="flex"><ShowSummary show={s} phase={showPhase(s, today)} vendor_count={s.vendor_count} card_count={s.card_count} href={`/shows/${s.slug}`} className="flex-1" /></li>)}
          </ul>
        </section>
      )}

      {past.length > 0 && (
        <section aria-labelledby="past" className="mt-10">
          <h2 id="past" className="type-title mb-3 text-xl">Past shows</h2>
          <div className="panel-grid">{past.map((s) => <MyShowRow key={s.id} show={s} today={today} />)}</div>
        </section>
      )}
      <p className="mt-8 text-muted">Running a show yourself? <Link href="/shows/new" className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4">List it on ShowSwap</Link></p>
    </div>
  );
}

export default withWord(MyShowsPage);
