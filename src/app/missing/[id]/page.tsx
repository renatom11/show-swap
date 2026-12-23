import type { Metadata } from "next";
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import { one } from "@/app/_lib/form";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { toId, type RouteProps } from "@/app/cards/_lib/options";
import { Report } from "@/components/Report";
import { Button, Notice, PageHeader, Panel, SubmitButton, Textarea } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { cardIdsInCase, getRegistration, getShowBySlug, myOpenReports, ownMissingCard, readMissing, sawMissing } from "@/lib/data";
import { disputeMissingAction, missingToCaseAction, writeMissingAction } from "../actions";

export const metadata: Metadata = { title: "A missing notice", robots: { index: false } };

/** For somebody who was told of a notice, or has a slab with that number. */
export default async function MissingPage({ params, searchParams }: RouteProps<"id">) {
  const id = toId((await params).id) ?? 0;
  const user = await requireUser(`/missing/${id || ""}`);
  const mine = ownMissingCard(user.id, id);
  if (mine !== null) redirect(`/cards/${mine}/missing`);
  const n = readMissing(user.id, id);
  if (!n) {
    // The same for one that is over and one that never was.
    return (
      <div className="page-narrow">
        <PageHeader title="Nothing to see here" subtitle="There is no notice here for you. If there was one, it is over, and there is nothing you need to do." />
        <Button href="/alerts" variant="secondary">Back to my alerts</Button>
      </div>
    );
  }
  sawMissing(user.id, [n.id]);
  const slug = one((await searchParams).case);
  const show = /^[a-z0-9-]+$/.test(slug) ? getShowBySlug(slug) : null;
  const forCase = show && n.holding && getRegistration(user.id, show.id) && !cardIdsInCase(user.id, show.id).includes(n.holding.card_id) ? show : null;
  return (
    <div className="page-narrow">
      <PageHeader title="Is it this slab?" subtitle={<>{n.title}, cert <b className="type-number text-ink">{n.cert}</b></>} />
      {n.status === "paused" ? (
        <Notice className="mb-6">This notice is paused. Somebody said that there may be a mistake, and the people who run ShowSwap will look at it. There is nothing you need to do.</Notice>
      ) : (
        <>
          <p className="text-xl leading-snug font-bold wrap-anywhere">{n.words}</p>
          <p className="mt-2 text-muted">That is what they told us. We have not checked it, and it may be a mistake. It says nothing about whoever has the slab now: somebody may have bought it in good faith.</p>
        </>
      )}
      {n.status === "open" && (
        <div className="mt-7 space-y-5">
          <Panel title="If you have this slab, or are being offered it">
            <ul className="list-disc space-y-2 pl-5">
              <li>Compare the number with the label. One digit off is another slab.</li>
              <li>A deal can wait until you know more. Whether you go ahead is up to you.</li>
              <li>Please do not confront anybody, and do not try to keep a slab that somebody else is holding. If something feels wrong, ask the show’s organizer or the police.</li>
            </ul>
          </Panel>

          <Panel title="Write to the owner">
            {n.no_contact ? <p>{n.no_contact} The grading company or the show’s organizer can help instead.</p> : (
              <ActionForm action={writeMissingAction.bind(null, n.id)} className="space-y-3">
                <p>This is your choice. Nobody has been told that you saw this. If you write, you both see each other’s ShowSwap name, as in any conversation here.</p>
                <Textarea label="Your message" name="words" rows={3} maxLength={2000} defaultValue={`Hello, I saw your notice about ${n.title}, ${n.grader} cert ${n.cert}.`} />
                <SubmitButton pendingLabel="Sending…">Send it</SubmitButton>
              </ActionForm>
            )}
          </Panel>

          {n.holding && (
            <Panel title="Is it yours, and nothing is wrong?">
              <p className="mb-3">Say so with one tap. The notice is taken off every screen until the people who run ShowSwap have looked at it. The owner of the notice hears that somebody sees a mistake, not who.</p>
              <ActionForm action={disputeMissingAction.bind(null, n.id)}><SubmitButton variant="secondary" pendingLabel="One moment…">There is a mistake</SubmitButton></ActionForm>
            </Panel>
          )}
          {forCase && (
            <Panel title={`Your case at ${forCase.name}`}>
              <p className="mb-3">{n.holding!.name} is not in it yet, so that you could read this first.</p>
              <ActionForm action={missingToCaseAction.bind(null, n.id, forCase.slug)}><SubmitButton variant="secondary" pendingLabel="Adding…">Put it in the case</SubmitButton></ActionForm>
            </Panel>
          )}
          <p className="text-sm text-muted">The owner is told some days later that somebody saw the notice, never who or where. You hear when it is over.{n.show && <> The show it was last seen at: <Link href={`/shows/${n.show.slug}`} className="font-bold text-ink underline underline-offset-4">{n.show.name}</Link>.</>}</p>
          <Report kind="missing" id={n.id} label="Report this notice" reported={myOpenReports(user.id, "missing").has(n.id)} />
        </div>
      )}
    </div>
  );
}
