import type { Metadata } from "next";
import { ROUTES } from "@/components/routes";
import { PageHeader, Panel } from "@/components/ui";
import Link from "@/components/Link";
import { requireUser } from "@/lib/auth";
import { myShowsToRepeat } from "@/lib/data";
import { formatDateRange } from "@/lib/format";
import { ShowForm } from "../_components/ShowForm";
import { createShowAction } from "../actions";

export const metadata: Metadata = { title: "List your show" };

export default async function NewShowPage() {
  const user = await requireUser(ROUTES.newShow), before = myShowsToRepeat(user.id);
  return (
    <div className="page-narrow">
      <PageHeader
        title="List your show"
        subtitle="You get a page to share. Vendors sign up on it with their booth numbers and post their cards, and visitors see what will be there."
      />
      {before.length > 0 && (
        <Panel title="Same show, next date" className="mb-6">
          <p className="text-muted">One date is enough: the hall, its map, the times and your text come along.</p>
          <ul>{before.map((s) => <li key={s.id}><Link href={`/shows/${s.slug}/edit/again`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4 wrap-anywhere">{s.name}, {formatDateRange(s.starts_on, s.ends_on)}</Link></li>)}</ul>
        </Panel>
      )}
      <Panel>
        <ShowForm action={createShowAction} submitLabel="List the show" pendingLabel="Listing…" cancelHref={ROUTES.shows} />
      </Panel>
    </div>
  );
}
