import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { one } from "@/app/_lib/form";
import { oneOf, toId, type RouteProps } from "@/app/cards/_lib/options";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug, lastKnown, noticesForCards, scanDesk } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { offlineEnabled } from "@/lib/pocket/worker";
import { boxDesk } from "../boxes/desk";
import { packDesk } from "./desk";
import { modesFor } from "./moment";
import { ScanDesk } from "./ScanDesk";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Scan a slab at ${show.name}` : "Show not found" };
}

async function ScanPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/scan`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  if (!getRegistration(user.id, show.id)) redirect(`/my-shows/${slug}`);
  const sp = await searchParams;
  const phase = showPhase(show);
  const desk = scanDesk(user.id, show.id);
  const modes = modesFor(phase).map((m) => m.mode);
  return (
    <div className="page max-w-2xl! pt-3!">
      <p className="text-sm">
        <Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case</Link>
        <span className="text-muted"> · {show.name}</span>
      </p>
      <h1 className="sr-only">Scan a slab</h1>
      <ScanDesk desk={packDesk(desk)} slug={show.slug} phase={phase} first={oneOf(one(sp.mode), modes) ?? modes[0]} open={toId(one(sp.added))} offline={offlineEnabled()} boxes={boxDesk(user.id, desk.show_vendor_id)}
        last={Object.fromEntries(lastKnown({ show, show_vendor_id: desk.show_vendor_id }))} notices={Object.fromEntries(noticesForCards(user.id, desk.cards.map((c) => c.card_id)))} />
      <AutoRefresh everyMs={20_000} />
    </div>
  );
}

export default withWordAlong(ScanPage);
