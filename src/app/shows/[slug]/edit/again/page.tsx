import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { Button, EmptyState, Input, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getShowBySlug, getShowHours, getShowMap } from "@/lib/data";
import { formatDateRange, showToday } from "@/lib/format";
import { repeatShowAction } from "../../../actions";

type Props = { params: Promise<{ slug: string }> };
export const metadata: Metadata = { title: "Same show, next date" };

export default async function AgainPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, user = await requireUser(`${base}/edit/again`);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">{show.name} again</h1>
        <EmptyState title="Only the organizer can list this show again" action={<Button href={base}>Back to the show</Button>}>If you run it, sign in with the account that listed it.</EmptyState>
      </div>
    );
  }
  const days = Math.round((Date.parse(show.ends_on) - Date.parse(show.starts_on)) / 86_400_000) + 1, timed = getShowHours(show).some((h) => h.opens !== null || h.closes !== null);
  const along = [show.venue || show.city ? "the hall" : "", timed ? "the door times" : "", show.entry ? "the entry" : "", getShowMap(show.id) ? "the floor map" : "", show.description ? "your text" : ""].filter(Boolean);
  return (
    <div className="page-narrow">
      <PageHeader title="Same show, next date" subtitle={`From ${show.name}, ${formatDateRange(show.starts_on, show.ends_on)}.`} />
      <Panel>
        <ActionForm action={repeatShowAction.bind(null, show.id)} className="space-y-4">
          <Input label={days > 1 ? "First day" : "Date"} name="starts_on" type="date" required min={showToday(show.timezone)} hint={days > 1 ? `It lasts ${days} days again.` : "One day again."} />
          <Input label="Name" name="name" defaultValue={show.name} maxLength={120} required />
          <p className="text-muted">
            {along.length ? `The new show has ${along.length > 1 ? `${along.slice(0, -1).join(", ")} and ${along.at(-1)}` : along[0]} already.` : ""} It starts with no vendors and no cards. The vendors of this show are listed there, ready for you to invite. You can change everything afterwards.
          </p>
          <div className="flex flex-wrap gap-3">
            <SubmitButton pendingLabel="Listing…">List it</SubmitButton>
            <Button href={`${base}/edit`} variant="ghost">Cancel</Button>
          </div>
        </ActionForm>
      </Panel>
    </div>
  );
}
