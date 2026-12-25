import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { errorMessage, parseId } from "@/app/reservations/_lib/forms";
import { Button, EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getCaseEntry, getOrCreateThread, getShow, listMyShows, NewPersonError, NotFoundError } from "@/lib/data";

export const metadata: Metadata = { title: "New message", robots: { index: false } };

/**
 * /inbox/new?vendor=<userId>&show=<showId>&card=<showCardId>: finds or opens that conversation and goes there.
 * /inbox/new?organizer=<showId>: the same with whoever runs that show. Their name shows once they have answered (./messages).
 */
export default async function NewThreadPage({ searchParams }: PageProps<"/inbox/new">) {
  const query = await searchParams;
  if (query.organizer !== undefined) {
    const at = parseId(query.organizer), me = await requireUser(`/inbox/new?organizer=${at ?? ""}`), run = at === null ? null : getShow(at);
    if (!run) notFound();
    if (run.organizer_id === me.id) redirect(`/shows/${run.slug}/edit`);
    let id: number;
    try { id = getOrCreateThread(me.id, run.organizer_id, { showId: run.id }).id; } catch (err) {
      return <div className="page-narrow"><EmptyState title="That message can’t be started" action={<Button href={`/shows/${run.slug}`}>Back to the show</Button>}>{errorMessage(err).replace(/\.$/, "")}.</EmptyState></div>;
    }
    redirect(`/inbox/${id}`);
  }
  const ids: Record<"vendor" | "show" | "card", number | null> = { vendor: null, show: null, card: null };
  const next = new URLSearchParams();
  for (const key of ["vendor", "show", "card"] as const) {
    if (query[key] === undefined) continue;
    ids[key] = parseId(query[key]);
    if (ids[key] === null) notFound();
    next.set(key, String(ids[key]));
  }
  if (query.ask === "condition" || (query.ask === "late" && ids.card !== null) || (query.ask === "box" && ids.card === null)) next.set("ask", query.ask);
  const user = await requireUser(`/inbox/new?${next}`);
  const { vendor, show, card } = ids;
  // Only people with a case can be written to first. Anyone else's name stays private.
  if (vendor === null || (vendor !== user.id && !listMyShows(vendor).some((s) => show === null || s.id === show))) notFound();

  let threadId: number;
  try {
    threadId = getOrCreateThread(user.id, vendor, { showId: show, showCardId: card, wordless: next.get("ask") === "condition" && card !== null && !getCaseEntry(card)?.grader }).id;
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    return (
      <div className="page-narrow">
        <EmptyState title="That message can’t be started" action={err instanceof NewPersonError && err.href ? <Button href={err.href}>{err.link}</Button> : <Button href="/inbox">Go to your inbox</Button>}>{errorMessage(err).replace(/\.$/, "")}.</EmptyState>
      </div>
    );
  }
  // With the question about a raw card or "I am running late" in the field, or what "Found a box of cards?" wrote on this phone (/inbox/[threadId]).
  redirect(`/inbox/${threadId}${next.has("ask") ? `?ask=${next.get("ask")}` : ""}`);
}
