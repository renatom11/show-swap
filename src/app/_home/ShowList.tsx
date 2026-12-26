import Link from "@/components/Link";
import { ShowCard } from "@/components/ShowCard";
import { ROUTES } from "@/components/routes";
import { hallOf, type ShowWithStats } from "@/lib/data";
import { showPhase } from "@/lib/format";

const MOST = 4;

export function ShowList({ title, shows }: { title: string; shows: readonly ShowWithStats[] }) {
  return (
    <section aria-labelledby="home-shows">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h2 id="home-shows" className="type-display text-[min(1.875rem,11vw)] md:text-4xl">{title}</h2>
        <Link href={ROUTES.shows} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">All shows</Link>
      </div>
      <ul className="panel-grid">
        {shows.slice(0, MOST).map((s) => (
          <li key={s.id} className="flex">
            <ShowCard show={s} phase={showPhase(s)} vendor_count={s.vendor_count} card_count={s.card_count} joined={s.table_count ? hallOf(s).joined : 0} href={`/shows/${s.slug}`} className="flex-1" />
          </li>
        ))}
      </ul>
    </section>
  );
}
