import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { errorMessage, parseId } from "@/app/reservations/_lib/forms";
import { Button, EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getOrCreateThread, listMyShows, NotFoundError } from "@/lib/data";

export const metadata: Metadata = { title: "New message", robots: { index: false } };

/** /inbox/new?vendor=<userId>&show=<showId>&card=<showCardId>: finds or opens that conversation and goes there. */
export default async function NewThreadPage({ searchParams }: PageProps<"/inbox/new">) {
  const query = await searchParams;
  const ids: Record<"vendor" | "show" | "card", number | null> = { vendor: null, show: null, card: null };
  const next = new URLSearchParams();
  for (const key of ["vendor", "show", "card"] as const) {
    if (query[key] === undefined) continue;
    ids[key] = parseId(query[key]);
    if (ids[key] === null) notFound();
    next.set(key, String(ids[key]));
  }
  const user = await requireUser(`/inbox/new?${next}`);
  const { vendor, show, card } = ids;
  // Only people with a case can be written to first. Anyone else's name stays private.
  if (vendor === null || (vendor !== user.id && !listMyShows(vendor).some((s) => show === null || s.id === show))) notFound();

  let threadId: number;
  try {
    threadId = getOrCreateThread(user.id, vendor, { showId: show, showCardId: card }).id;
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    return (
      <div className="page-narrow">
        <EmptyState title="That message can’t be started" action={<Button href="/inbox">Go to your inbox</Button>}>{errorMessage(err)}.</EmptyState>
      </div>
    );
  }
  redirect(`/inbox/${threadId}`);
}
