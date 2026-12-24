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
        subtitle="You get a page to share. Vendors sign up on it with their booth numbers and post their cards, and visitors see what will be there."
      />
      <Panel>
        <ShowForm action={createShowAction} submitLabel="List the show" pendingLabel="Listing…" cancelHref={ROUTES.shows} />
      </Panel>
    </div>
  );
}
