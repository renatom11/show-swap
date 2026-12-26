import { clockAt } from "@/lib/clock";
import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { Button, EmptyState, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ASKS_KEPT_DAYS, MIN_ASKERS, getShowBySlug, hallGaps, whoToInvite, type Invited } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { gapCards, gapLines, gapTitle, hallShare, tablesLine } from "@/lib/hall-gaps/words";
import { InviteVendors } from "../../_components/InviteVendors";
import { inviteAction } from "./actions";

type Props = { params: Promise<{ slug: string }> };

const LINK = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";
const STATE: Record<Invited["state"], string> = { waiting: "Invited", joined: "Signed up", no: "Not coming" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `What ${show.name} is missing` : "Show not found" };
}

export default async function MissingPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, user = await requireUser(`${base}/edit/missing`);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">What {show.name} is missing</h1>
        <EmptyState title="Only the organizer can see this" action={<Button href={base}>Back to the show</Button>}>It is for whoever sells the tables.</EmptyState>
      </div>
    );
  }
  const phase = showPhase(show), past = phase === "past", g = hallGaps(user.id, show.id), ask = whoToInvite(user.id, show.id);
  // Names are promised only when there are some.
  const some = [...ask.gaps.values()].some((v) => v.length > 0);
  const counted = g.madeAt && `${new Intl.DateTimeFormat("en-US", { timeZone: show.timezone, month: "short", day: "numeric" }).format(new Date(g.madeAt))}, ${clockAt(g.madeAt, show.timezone)}`;
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={base} className={LINK}>{show.name}</Link></p>
      <PageHeader
        title={past ? "What this hall was missing" : "What this hall is missing"}
        subtitle={past ? "What people looked for and did not find, for when you fill the tables of your next show." : some ? "Cards that people want and no table has listed yet, and vendors who could bring them." : "Cards that people want and no table has listed yet."}
      />
      {g.gaps.length === 0 ? (
        g.heard ? (
          <EmptyState title={past ? "Nothing stood out" : "Nothing stands out"} action={<Button href={`${base}/edit/asks`} variant="secondary">What people ask for</Button>}>
            No kind of card {past ? "was" : "is"} missing for {MIN_ASKERS} or more people{past ? "" : `, as counted on ${counted}. It is counted once a day`}.
          </EmptyState>
        ) : (
          <EmptyState title={past ? "Not enough to go by" : "Not enough to go by yet"} action={!past && !show.called_off && (g.hall.joined ? <Button href={`${base}/post`}>Picture to post</Button> : <Button href={`${base}#invite`}>Invite vendors</Button>)}>
            {past
              ? `Fewer than ${MIN_ASKERS} people told ShowSwap what they were after${g.madeAt ? "" : `, or it is more than ${ASKS_KEPT_DAYS} days ago and was not counted`}.`
              : `A gap shows here once ${MIN_ASKERS} people ${phase === "live" ? "at the show" : "who are coming"} want the same kind of card and no table has listed it.${show.called_off ? "" : ` ${g.hall.joined ? "Post the show, so that people come and look" : "The first tables are what people come and look at"}.`}`}
          </EmptyState>
        )
      ) : (
        <div className="space-y-6">
          <div>
            <p>{hallShare(g.hall, phase)}</p>
            {!g.hall.tables && !past && <p><Link href={`${base}/edit`} className={LINK}>Say how many tables your hall has</Link></p>}
          </div>
          <ol className="space-y-4">
            {g.gaps.map((gap) => {
              const vendors = ask.gaps.get(gap.kind) ?? [];
              return (
                <li key={gap.kind}>
                  <Panel title={gapTitle(gap)}>
                    {gapLines(gap, phase, g.before).map((l) => <p key={l} className="mb-1">{l}</p>)}
                    <p className="text-muted">{tablesLine(gap, phase)}</p>
                    {vendors.length > 0 && (
                      <>
                        <h3 className="mt-5 font-bold">Vendors who showed this kind at another show</h3>
                        <ul className="divide-y divide-line">
                          {vendors.map((v) => (
                            <li key={v.show_vendor_id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
                              <div className="min-w-0 basis-56 grow">
                                <p className="font-bold wrap-anywhere">{v.vendor}</p>
                                <p className="text-sm"><Link href={`/shows/${v.show_slug}/vendors/${v.show_vendor_id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{plural(v.cards, "card")} at {v.show_name}</Link></p>
                              </div>
                              {ask.left > 0 && (
                                <ActionForm action={inviteAction.bind(null, show.id, gap.kind, v.show_vendor_id)}>
                                  <SubmitButton size="sm" pendingLabel="Inviting…">Invite them<span className="sr-only">: {v.vendor}</span></SubmitButton>
                                </ActionForm>
                              )}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </Panel>
                </li>
              );
            })}
          </ol>
          {!past && !some && !show.called_off && (
            <section aria-labelledby="send">
              <h2 id="send" className="type-title mb-1 text-xl">Know somebody who has them?</h2>
              <p className="mb-4 text-muted">There is no vendor to suggest right now. Send this to one you know.</p>
              <InviteVendors show={show} />
            </section>
          )}
        </div>
      )}
      {ask.invited.length > 0 && (
        <Panel title="Who you invited" className="mt-6" padded={false}>
          <ul className="divide-y divide-line">
            {ask.invited.map((i, n) => (
              <li key={n} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3">
                <span className="min-w-0 wrap-anywhere"><b>{i.vendor}</b> <span className="text-sm text-muted">for {gapCards(i)}</span></span>
                <span className="font-semibold">{STATE[i.state]}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {g.gaps.length > 0 && (
        <div className="mt-6 space-y-2 text-sm text-muted">
          {phase === "upcoming" && some && <p>An invitation says why, and the vendor can say no. You can ask each vendor once, and {ask.left === 0 ? "you have no invitations left for this show" : `you have ${plural(ask.left, "invitation")} left for this show`}.</p>}
          <p>{past ? "Counted" : "Counted once a day, last"} on {counted}, from want lists of people who {past ? "said they were" : "say they are"} coming and from searches. Only from {MIN_ASKERS} people up, in round numbers, and never who.</p>
        </div>
      )}
    </div>
  );
}
