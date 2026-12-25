import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { plural } from "@/components/format";
import { Button, EmptyState, PageHeader, Panel, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ASKS_KEPT_DAYS, MIN_ASKERS, getShowBySlug, organizerAsks, whereTheCrowdGoes, type AskTally } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { CrowdGoes } from "./CrowdGoes";
import { CategoryBars, Legend, TimeColumns } from "./charts";

type Props = { params: Promise<{ slug: string }> };

const MISSING = 15;
/** A category needs this many questions before the page calls it a gap. */
const GAP_MIN = 5;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `What people ask for at ${show.name}` : "Show not found" };
}

/** The category whose questions were answered least, if most of them were not. */
function gap(rows: AskTally[]): AskTally | undefined {
  return rows
    .filter((r) => r.label !== "Other" && r.asked >= GAP_MIN && r.found < r.asked / 2)
    .sort((a, b) => a.found / a.asked - b.found / b.asked || b.asked - a.asked)[0];
}

export default async function ShowAsksPage({ params }: Props) {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await requireUser(`${base}/edit/asks`);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">What people ask for at {show.name}</h1>
        <EmptyState title="Only the organizer can see this" action={<Button href={base}>Back to the show</Button>}>
          If you have a table here, open your case: it shows what people ask for next to what you own.
        </EmptyState>
      </div>
    );
  }
  // Before the show the vendors are under "What this hall is missing", where they can be invited.
  const past = showPhase(show) === "past";
  const a = organizerAsks(user.id, show.id, undefined, past);
  const crowd = a.phase === "upcoming" ? null : whereTheCrowdGoes(user.id, show.id);
  const worst = gap(a.categories);
  return (
    <div className="page max-w-4xl!">
      <p className="mb-1 text-sm"><Link href={`${base}/edit`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Edit {show.name}</Link></p>
      <PageHeader title="What people ask for" subtitle={`Every card search at ${show.name}, counted by person. Use it to pick the vendors for your next show.`} />
      {a.people < MIN_ASKERS ? (
        <EmptyState title={past ? "Not enough people searched" : "Nothing to show yet"} action={past ? <Button href={`${base}/edit/missing`}>What this hall was missing</Button> : !show.called_off && <Button href={`${base}/sign`}>Print the entrance sign</Button>}>
          {past ? `Fewer than ${MIN_ASKERS} people searched the show, so there is nothing to go by. At your next one, a sign at the door that opens the search gets it going.`
            : `This fills in once ${MIN_ASKERS} different people have searched the show.${show.called_off ? "" : " A sign at the door that opens the search gets it going."}`}
        </EmptyState>
      ) : (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat label="Questions that found a card" value={`${Math.round((a.found / a.asked) * 100)}%`} hint={`${a.found} of ${a.asked}`} className="col-span-2 md:col-span-1" />
            <Stat label="People who asked" value={a.people.toLocaleString("en-US")} />
            <Stat label="Questions no case could answer" value={(a.asked - a.found).toLocaleString("en-US")} />
          </dl>

          {a.recruits.length > 0 && (
            <Panel title="Vendors who could fill the gaps" padded={false}>
              <p className="border-b border-line px-4 py-3 text-muted">They weren’t signed up for this show. Their cases at other shows hold cards people looked for here in vain.</p>
              <ul className="divide-y divide-line">
                {a.recruits.map((r) => (
                  <li key={r.show_vendor_id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
                    <div className="min-w-0 basis-72 grow">
                      <h3 className="type-title text-lg wrap-anywhere">{r.vendor}</h3>
                      <p className="font-semibold">Has what {plural(r.people, "person", "people")} asked for</p>
                      <p className="text-sm text-muted">{r.labels.slice(0, 4).join(", ")}{r.labels.length > 4 && ` and ${r.labels.length - 4} more`}</p>
                    </div>
                    <Button href={`/shows/${r.show_slug}/vendors/${r.show_vendor_id}`} variant="secondary" size="sm">See their case at {r.show_name}</Button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <p><Link href={`${base}/edit/missing`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{past ? "What this hall was missing, by kind of card" : "What this hall is missing, by kind of card"}</Link></p>

          <Panel title="By category">
            {worst && <p className="mb-4 max-w-2xl"><b>{worst.label} is the biggest gap.</b> {worst.found === 0 ? `None of ${plural(worst.asked, "question")}` : `Only ${worst.found} of ${plural(worst.asked, "question")}`} found a card.</p>}
            <Legend />
            <CategoryBars rows={a.categories} />
          </Panel>

          <Panel title={a.times.unit === "hour" ? (a.times.today ? "Today, by hour" : "By hour") : "By day"}>
            <Legend />
            <TimeColumns bars={a.times.bars} unit={a.times.unit} />
          </Panel>

          <Panel title={past ? "Nobody had listed it" : "Nobody has listed it"} padded={false}>
            {a.missing.length === 0 ? (
              <p className="p-4 text-muted">Nothing that {MIN_ASKERS} or more people asked for is missing from the cases.</p>
            ) : (
              <ol className="divide-y divide-line">
                {a.missing.slice(0, MISSING).map((m) => (
                  <li key={m.label} className="flex items-baseline gap-4 px-4 py-3">
                    <span className="type-number w-8 shrink-0 text-right text-xl">{m.people}</span>
                    <span className="min-w-0 flex-1 font-bold wrap-anywhere"><span className="sr-only">people asked for </span>{m.label}</span>
                    {m.category && <span className="shrink-0 text-sm text-muted">{m.category}</span>}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          <p className="text-sm text-muted">
            A question is one person looking for one card, however often they search. A search is listed only after {MIN_ASKERS} different people have made it. Vendors’ own searches don’t count. The searches are deleted {ASKS_KEPT_DAYS} days after the show ends. What stays is which kinds of card were missing, in round numbers.
          </p>
        </div>
      )}
      {crowd && <CrowdGoes report={crowd} />}
    </div>
  );
}
