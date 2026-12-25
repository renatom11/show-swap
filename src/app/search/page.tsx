import type { Metadata } from "next";
import Link from "@/components/Link";
import { SayAloud } from "@/components/aloud";
import { AskBeacon } from "@/components/asks/AskBeacon";
import { TellMe } from "@/components/asks/TellMe";
import { CardTile } from "@/components/CardTile";
import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Instead } from "@/components/search/Instead";
import { SearchForm } from "@/components/SearchForm";
import { SightingNote } from "@/components/sightings/SightingNote";
import { PhasePill, ShowCard } from "@/components/ShowCard";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { breaksFor, listShows, lotTags, marketValues, meantAnywhere, searchEachShow, sightingsOf, watchedAsk } from "@/lib/data";
import { formatDateRange, showPhase, nowIso } from "@/lib/format";
import { properLabel } from "@/lib/search/label";
import { one } from "../_lib/form";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Cards of each show: two rows on a phone. All of them are on the page of the show, with the map and the filters. */
const EACH = 4;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = one((await searchParams).q).trim();
  return {
    title: q ? `“${q}” at upcoming shows` : "Search for a card",
    description: "Find out which upcoming card show has the card you want, and which booth to walk to.",
  };
}

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams;
  const typed = one(sp.q).trim().slice(0, 100);
  const literal = one(sp.exact) === "1";
  const today = nowIso();
  let found = typed ? searchEachShow(typed, EACH, today) : [];
  const meant = typed && !literal && !found.length ? meantAnywhere(typed, today) : null;
  if (meant?.found) found = searchEachShow(meant.q, EACH, today);
  const q = meant?.q ?? typed;
  /** For reading. */
  const about = meant ? properLabel(meant.q) : typed;
  const results = found.flatMap((f) => f.entries), total = found.reduce((n, f) => n + f.matches, 0);
  const values = marketValues(results.map((r) => r.id));
  const lots = lotTags(results.map((r) => r.show_card_id));

  const away = breaksFor(results);
  const user = q && !results.length ? await getCurrentUser() : null;
  const want = q && !results.length ? { user_id: user?.id ?? 0, query: q, form: "any" as const, min_grade: null, id: user ? watchedAsk(user.id, q, null)?.id : undefined } : null;
  const seen = want && sightingsOf(user?.id ?? null, [want], today).get(want);
  const shows = q && results.length ? [] : listShows({ upcoming: true, today });

  return (
    <div className="page">
      <AskBeacon q={typed} literal={literal} />
      <PageHeader title="Is this card at a show?" subtitle="Search every case at every show that’s open now or coming up." />
      <SearchForm
        key={typed}
        action={ROUTES.search}
        label="Search for a card"
        hideLabel
        placeholder="Card or player"
        defaultValue={typed}
        className="max-w-2xl"
      />

      {q && results.length > 0 && (
        <>
          <SayAloud at="found" text={`${plural(total, "card")} for “${about}” at ${plural(found.length, "show")}.`} />
          <p id="found" className="mt-5 font-bold tabular-nums">
            {plural(total, "card")} for “{about}” at {plural(found.length, "show")}
          </p>
          {meant && <Instead q={typed} meant={meant.q} back={`${ROUTES.search}?q=${encodeURIComponent(typed)}&exact=1`} />}
          <div className="mt-4 space-y-10">
            {found.map(({ entries, matches }) => {
              const s = entries[0];
              const showHref = `/shows/${s.show_slug}`;
              return (
                <section key={s.show_id} aria-labelledby={`show-${s.show_id}`}>
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b-2 border-ink pb-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <h2 id={`show-${s.show_id}`} className="type-title min-w-0 text-xl wrap-break-word md:text-2xl">
                          <Link href={showHref} className="underline-offset-4 hover:underline">{s.show_name}</Link>
                        </h2>
                        <PhasePill phase={showPhase(s, today)} />
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {[formatDateRange(s.starts_on, s.ends_on), s.venue, [s.city, s.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <p className="font-bold">{plural(matches, "match", "matches")}</p>
                  </div>
                  <ul className="card-grid">
                    {entries.map((e) => (
                      <li key={e.show_card_id} className="flex min-w-0">
                        <CardTile
                          card={e}
                          value={values[e.id]}
                          location={e.location}
                          status={e.status}
                          vendor_name={e.vendor_name}
                          booth={e.booth}
                          href={`${showHref}/cards/${e.show_card_id}`}
                          lot={lots.get(e.show_card_id)}
                          away={away.get(e.show_vendor_id)}
                          className="flex-1"
                        />
                      </li>
                    ))}
                  </ul>
                  {matches > entries.length && <Button href={`${showHref}?q=${encodeURIComponent(q)}`} variant="secondary" size="lg" block className="mt-4">See all {matches.toLocaleString("en-US")} at this show</Button>}
                </section>
              );
            })}
          </div>
        </>
      )}

      {q && results.length === 0 && (
        <div id="found"><SayAloud at="found" text={`Nobody has listed “${about}” at an upcoming show.`} /><EmptyState className="mt-6" title={shows.length ? `No one has listed “${about}” at an upcoming show` : "No show is coming up on ShowSwap right now"} action={
            <>
              <TellMe q={q} user={user} showId={null} here={`${ROUTES.search}?q=${encodeURIComponent(q)}`} />
              {shows.length > 0 && <Button href={ROUTES.shows} variant="secondary">Browse shows</Button>}
            </>
          }>
          {meant && <>You typed “{typed}”. </>}{shows.length ? "Try fewer words, or just the name." : `So there is no table to look through yet. We can tell you when a vendor lists “${about}”.`}
        </EmptyState></div>
      )}
      {seen && <SightingNote sighting={seen} wantId={want?.id ?? null} q={q} canAsk={Boolean(user)} className="mt-4 rounded-xl border border-line bg-surface p-4" />}

      {!q && !shows.length && (
        <p className="mt-4 max-w-2xl text-muted">
          No show is coming up on ShowSwap right now, so there is no table to look through. Run one? <Link href={ROUTES.newShow} className="font-bold text-ink underline underline-offset-4">List your show</Link>
        </p>
      )}
      {!q && shows.length > 0 && (
        <p className="mt-4 max-w-2xl text-muted">
          Try a name, a set or a grade, like <Link href={`${ROUTES.search}?q=charizard`} className="font-bold text-ink underline underline-offset-4">charizard</Link> or{" "}
          <Link href={`${ROUTES.search}?q=prizm+psa+10`} className="font-bold text-ink underline underline-offset-4">prizm psa 10</Link>. Each result shows the show, the vendor and the booth.
        </p>
      )}

      {shows.length > 0 && (
        <section className="mt-10" aria-labelledby="shows-title">
          <h2 id="shows-title" className="type-title mb-3 text-xl">{q ? "Shows you can browse" : "Or pick a show"}</h2>
          <ul className="panel-grid">
            {shows.slice(0, 6).map((s) => (
              <li key={s.id} className="flex">
                <ShowCard show={s} phase={showPhase(s, today)} vendor_count={s.vendor_count} card_count={s.card_count} href={`/shows/${s.slug}`} className="flex-1" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
