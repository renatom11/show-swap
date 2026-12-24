import type { Metadata } from "next";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { SearchForm } from "@/components/SearchForm";
import { ShowCard } from "@/components/ShowCard";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { chooseShow, listMyShows, listShows, worthOf, type ShowWithStats, type Worth } from "@/lib/data";
import { showPhase, nowIso } from "@/lib/format";
import { one } from "../_lib/form";
import { WhichShow } from "./_components/WhichShow";
import { WorthNote } from "./_components/WorthNote";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = one((await searchParams).q).trim();
  return { title: q ? `Shows matching “${q}”` : "Card shows" };
}

function matches(show: ShowWithStats, q: string): boolean {
  const hay = `${show.name} ${show.venue} ${show.city} ${show.region}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
}

interface ShowListProps { title: string; shows: ShowWithStats[]; today: string; /** What each has for whoever is signed in. */ mine?: { worth: Worth; vending: ReadonlySet<number> } | null }
function ShowList({ title, shows, today, mine }: ShowListProps) {
  if (!shows.length) return null;
  return (
    <section className="mt-8 first-of-type:mt-6">
      <h2 className="type-title mb-3 text-xl">{title}</h2>
      <Shows shows={shows} today={today} mine={mine} />
    </section>
  );
}
function Shows({ shows, today, mine }: Omit<ShowListProps, "title">) {
  return (
      <ul className="panel-grid">
        {shows.map((s) => (
          <li key={s.id} className="flex">
            <ShowCard
              show={s}
              phase={showPhase(s, today)}
              vendor_count={s.vendor_count}
              card_count={s.card_count}
              href={`/shows/${s.slug}`}
              className="flex-1"
            >
              {mine && <WorthNote show={s} worth={mine.worth.shows.get(s.id)} plan={mine.worth.plans.get(s.id)} vending={mine.vending.has(s.id)} />}
            </ShowCard>
          </li>
        ))}
      </ul>
  );
}

export default async function ShowsPage({ searchParams }: Props) {
  const q = one((await searchParams).q).trim().slice(0, 100);
  const today = nowIso();
  const coming = listShows({ upcoming: true, today }), over = listShows({ upcoming: false, today });
  const current = coming.filter((s) => !q || matches(s, q)), past = over.filter((s) => !q || matches(s, q));
  /** The site has no show at all: nothing to look through. */
  const empty = !coming.length && !over.length;
  // For a visitor who is not signed in the page ends here: nothing below asks the database anything.
  const user = await getCurrentUser();
  const mine = user && current.length ? { worth: worthOf(user.id, today), vending: new Set(listMyShows(user.id).map((s) => s.id)) } : null;
  const tooFar = current.filter((s) => mine?.worth.plans.get(s.id) === "far");
  const near = tooFar.length ? current.filter((s) => !tooFar.includes(s)) : current;
  const live = near.filter((s) => showPhase(s, today) === "live");
  const upcoming = near.filter((s) => showPhase(s, today) === "upcoming");
  const choice = mine && !q ? chooseShow(mine.worth, current.filter((s) => !mine.vending.has(s.id)), today) : null;
  const none = !current.length && !past.length;
  return (
    <div className="page">
      <PageHeader
        title="Card shows"
        subtitle="Pick a show to see who has a table and search every case."
        actions={!empty && <Button href={ROUTES.newShow} variant="secondary">List your show</Button>}
      />
      {!empty && <SearchForm action={ROUTES.shows} label="Find a show" hideLabel placeholder="Show, city or venue" defaultValue={q} className="max-w-xl" />}
      {q && !none && (
        <p className="mt-3">
          Shows matching <b>“{q}”</b>.{" "}
          <Link href={ROUTES.shows} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Show all</Link>
        </p>
      )}
      {none ? (
        <EmptyState
          className="mt-6"
          title={empty ? "No shows are listed yet" : `No shows match “${q}”`}
          action={
            <>
              {!empty && <Button href={ROUTES.shows}>See all shows</Button>}
              <Button href={ROUTES.newShow} variant={empty ? "primary" : "secondary"}>List your show</Button>
            </>
          }
        >
          {empty ? "Run a show? List it and your vendors can start posting their cases." : "Try the city or the venue, or a shorter name."}
        </EmptyState>
      ) : (
        <>
          {mine?.worth.blank && !q && (
            <p className="mt-4 max-w-2xl text-muted">
              <Link href={ROUTES.wants} className="font-bold text-ink underline underline-offset-4">Write down a few cards you want</Link> and each show here says whether it is worth the drive.
            </p>
          )}
          {choice && mine && <WhichShow choice={choice} worth={mine.worth} />}
          <ShowList title="Open now" shows={live} today={today} mine={mine} />
          <ShowList title="Coming up" shows={upcoming} today={today} mine={mine} />
          {tooFar.length > 0 && (
            <details className="mt-6">
              <summary className="min-h-11 cursor-pointer py-2.5 font-bold">Too far for you ({tooFar.length})</summary>
              <div className="mt-2"><Shows shows={tooFar} today={today} mine={mine} /></div>
            </details>
          )}
          {!current.length && !q && (
            <p className="mt-6 text-muted">Nothing is on the calendar right now. Past shows are below.</p>
          )}
          <ShowList title="Past shows" shows={past} today={today} />
        </>
      )}
    </div>
  );
}
