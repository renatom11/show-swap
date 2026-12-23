import type { Metadata } from "next";
import Link from "next/link";
import { ROUTES } from "@/components/routes";
import { SearchForm } from "@/components/SearchForm";
import { ShowCard } from "@/components/ShowCard";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { listShows, type ShowWithStats } from "@/lib/data";
import { showPhase, todayIso } from "@/lib/format";
import { one } from "../_lib/form";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = one((await searchParams).q).trim();
  return { title: q ? `Shows matching “${q}”` : "Card shows" };
}

function matches(show: ShowWithStats, q: string): boolean {
  const hay = `${show.name} ${show.venue} ${show.city} ${show.region}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
}

function ShowList({ title, shows, today }: { title: string; shows: ShowWithStats[]; today: string }) {
  if (!shows.length) return null;
  return (
    <section className="mt-8 first-of-type:mt-6">
      <h2 className="type-title mb-3 text-xl">{title}</h2>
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
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function ShowsPage({ searchParams }: Props) {
  const q = one((await searchParams).q).trim().slice(0, 100);
  const today = todayIso();
  const current = listShows({ upcoming: true, today }).filter((s) => !q || matches(s, q));
  const past = listShows({ upcoming: false, today }).filter((s) => !q || matches(s, q));
  const live = current.filter((s) => showPhase(s, today) === "live");
  const upcoming = current.filter((s) => showPhase(s, today) === "upcoming");
  const none = !current.length && !past.length;
  return (
    <div className="page">
      <PageHeader
        title="Card shows"
        subtitle="Pick a show to see who’s vending and search every case."
        actions={<Button href={ROUTES.newShow} variant="secondary">List your show</Button>}
      />
      <SearchForm action={ROUTES.shows} label="Find a show" hideLabel placeholder="Show, city or venue" defaultValue={q} className="max-w-xl" />
      {q && !none && (
        <p className="mt-3">
          Shows matching <b>“{q}”</b>.{" "}
          <Link href={ROUTES.shows} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Show all</Link>
        </p>
      )}
      {none ? (
        <EmptyState
          className="mt-6"
          title={q ? `No shows match “${q}”` : "No shows are listed yet"}
          action={
            <>
              {q && <Button href={ROUTES.shows}>See all shows</Button>}
              <Button href={ROUTES.newShow} variant={q ? "secondary" : "primary"}>List your show</Button>
            </>
          }
        >
          {q ? "Try the city or the venue, or a shorter name." : "Run a show? List it and your vendors can start posting their cases."}
        </EmptyState>
      ) : (
        <>
          <ShowList title="Open now" shows={live} today={today} />
          <ShowList title="Coming up" shows={upcoming} today={today} />
          {!current.length && !q && (
            <p className="mt-6 text-muted">Nothing is on the calendar right now. Past shows are below.</p>
          )}
          <ShowList title="Past shows" shows={past} today={today} />
        </>
      )}
    </div>
  );
}
