import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { RouteProps } from "@/app/cards/_lib/options";
import Link from "@/components/Link";
import { NotebookHere } from "@/components/told/NotebookHere";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { behindTables, boughtAt, doorsNow, getShowBySlug, heldForMe, wantsLeft, wantsLeftAt } from "@/lib/data";
import { showPhase } from "@/lib/format";

export const metadata: Metadata = { title: "My money and prices", robots: { index: false } };

/** The server says whose page it is, when the doors close, what they bought and what is left on their list. The numbers are on the phone, and are not sent here. */
async function ToldPage({ params }: RouteProps<"slug">) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser(), phase = showPhase(show), bought = user ? boughtAt(user.id, show.id) : [];
  return (
    <div className="page max-w-2xl!">
      <p className="mb-1"><Link href={`/shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
      <h1 className="type-display mb-4 text-heading md:text-4xl">My money and prices</h1>
      <NotebookHere who={user?.id ?? 0} slug={show.slug} show={{ name: show.name, timezone: show.timezone, ends_on: show.ends_on }} held={user ? heldForMe(user.id, show.id) : undefined} had={bought.map((b) => b.show_card_id)} phase={phase}
        closes={phase === "live" ? doorsNow(show)?.closes_at ?? null : null} not={user ? behindTables(user.id, show) : []}
        left={user ? (bought.length ? wantsLeftAt : wantsLeft)(user.id, show.id) : []} heard={bought.map((b) => ({ b: b.tap, id: b.show_card_id, name: b.name, line: b.line, label: b.label, v: b.show_vendor_id, vendor: b.vendor, booth: b.booth, whom: b.whom, ...(b.copies > 1 && { n: b.copies }), ...(b.card_id && { card: b.card_id }), cents: 0, at: Date.parse(b.at) }))} />
    </div>
  );
}

export default withWord(ToldPage);
