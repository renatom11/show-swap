import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { toId } from "@/app/cards/_lib/options";
import { one } from "@/app/_lib/form";
import { refreshSetListsLater } from "@/app/_lib/sets";
import { BoothTag } from "@/components/BoothTag";
import { Digging } from "@/components/dig/Digging";
import { MissingList } from "@/components/dig/MissingList";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { Button, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { digTableAt, digTables, getShowBySlug } from "@/lib/data";
import { askFor, saysWords, sortWords } from "@/lib/dig/boxes";
import { showPhase } from "@/lib/format";
import { addFoundAction } from "../actions";

type Props = { params: Promise<{ slug: string; showVendorId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = { title: "Dig here", robots: { index: false } };

async function DigPage({ params, searchParams }: Props) {
  const { slug, showVendorId } = await params, set = one((await searchParams).set).slice(0, 80);
  const show = getShowBySlug(slug), here = show && digTableAt(show.id, toId(showVendorId) ?? 0);
  if (!show || !here || showPhase(show) === "past") notFound();
  const user = await getCurrentUser(), base = `/shows/${show.slug}`, id = here.show_vendor_id;
  const mine = user?.id === here.user_id, [table] = user && !mine ? digTables(user.id, show, new Date(), id) : [];
  const sets = table ? [...new Set(table.boxes.flatMap((b) => b.sets.map((s) => s.id)))] : [];
  // Names make a box sorted by name, and the cards that come out of it.
  if (table) refreshSetListsLater(table.boxes.flatMap((b) => b.sets.map((s) => ({ key: s.key, total: null }))));
  return (
    <div className="page max-w-2xl!">
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <BoothTag booth={here.booth} size="lg" />
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="type-display text-2xl wrap-anywhere md:text-3xl">Dig here</h1>
          <p><Link href={`${base}/vendors/${id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span className="min-w-0 wrap-anywhere">{here.vendor}</span></Link></p>
        </div>
      </header>
      {table && user ? (
        <Digging who={user.id} slug={show.slug} table={table}>
          <ActionForm action={addFoundAction.bind(null, show.id, sets)}><SubmitButton pendingLabel="Adding…">Add to my cards</SubmitButton></ActionForm>
        </Digging>
      ) : (
        <ul className="mb-6 space-y-2">
          {here.boxes.map((b) => <li key={b.key} className="leading-snug wrap-anywhere">Ask for <b>{askFor(b)}</b>: {saysWords(b.says, 20)}, {sortWords(b)}.</li>)}
        </ul>
      )}
      {mine ? <Button href={`/my-shows/${show.slug}/boxes#nobody-lists`} variant="secondary">Change your boxes</Button> : !user ? (
        <>
          <p className="mb-4 leading-snug">Building a set? Sign in, say which numbers you are missing, and this page becomes your list to dig with. It works without signal.</p>
          <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(`${base}/dig/${id}${set ? `?set=${encodeURIComponent(set)}` : ""}`)}`}>Sign in</Button>
        </>
      ) : (
        <details open={!table} className="mt-6 rounded-xl border border-line bg-surface">
          <summary className="min-h-12 px-4 py-3 font-bold">{table ? "Missing numbers from another set?" : "Which numbers are you missing?"}</summary>
          <div className="border-t border-line p-4">
            {!table && <p className="mb-4 leading-snug">Say it once, and this page becomes your list to dig with. It works without signal.</p>}
            <MissingList name={set || (here.boxes.length === 1 && here.boxes[0].says.length === 1 ? here.boxes[0].says[0] : undefined)} />
          </div>
        </details>
      )}
      <p className="mt-6 flex flex-wrap gap-x-5"><Link href={`${base}/walk`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">My walk</Link><Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{show.name}</Link></p>
    </div>
  );
}

export default withWord(DigPage);
