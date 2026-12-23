import type { Metadata } from "next";
import { ROUTES } from "@/components/routes";
import { PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ShowForm } from "../_components/ShowForm";
import { createShowAction } from "../actions";

export const metadata: Metadata = { title: "List your show" };

export default async function NewShowPage() {
  await requireUser(ROUTES.newShow);
  return (
    <div className="page-narrow">
      <PageHeader
        title="List your show"
        subtitle="Opt your show in and vendors can sign up with their booth numbers and post their cases. You get a page to share that says which cards will be there."
      />
      <Panel>
        <ShowForm action={createShowAction} submitLabel="List the show" pendingLabel="Listing…" cancelHref={ROUTES.shows} />
      </Panel>
    </div>
  );
}
