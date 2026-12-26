import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { one } from "@/app/_lib/form";
import { toId } from "@/app/cards/_lib/options";
import { PickList } from "@/components/table/PickList";
import { SharedList } from "@/components/table/SharedList";
import { TableWatch } from "@/components/table/TableWatch";
import { BoothTag } from "@/components/BoothTag";
import { Button, EmptyState } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { askedEnough, MAX_TOGETHER, TABLE_MINUTES, getOverlap, getVendorCase, myTable, roomToAsk, tableVersion } from "@/lib/data";

type Props = { params: Promise<{ slug: string; showVendorId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = { title: "Show them", robots: { index: false } };

/** The visitor's side of the handshake: first what will be shown, then the list both look at. */
async function TablePage({ params, searchParams }: Props) {
  const { slug, showVendorId } = await params;
  const id = toId(showVendorId) ?? 0;
  const found = getVendorCase(id);
  if (!found || found.show.slug !== slug) notFound();
  const booth = `/shows/${slug}/vendors/${id}`;
  const user = await requireUser(`${booth}/table`);
  if (found.vendor.user_id === user.id) redirect(`/my-shows/${slug}/table`);
  const o = getOverlap(user.id, id, undefined, true);
  if (!o) redirect(booth);
  const table = myTable(user.id, id);
  const sp = await searchParams;
  const editing = one(sp.edit) === "1";
  const name = o.vendor.name;
  const heading = (title: string) => (
    <>
      <p className="mb-2 text-sm"><Link href={booth} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{name}’s whole case</Link></p>
      <div className="mb-3 flex items-start justify-between gap-4">
        <h1 className="type-display min-w-0 text-heading wrap-break-word md:text-4xl">{title}</h1>
        <BoothTag booth={o.vendor.booth} className="mt-1.5" />
      </div>
    </>
  );
  const watch = table && <TableWatch href={`/shows/${slug}/live?of=table&at=${id}`} version={tableVersion([table])} />;
  if (table && !editing) {
    return (
      <div className="page max-w-4xl!">
        {watch}
        {heading(`You and ${name}`)}
        <p className="mb-4 text-muted">
          {name} sees this list too. <Link href={`${booth}/table?edit=1`} prefetch={false} className="font-bold text-ink underline decoration-2 underline-offset-4">Change what you show</Link>
        </p>
        <SharedList key={table.id} table={table} />
      </div>
    );
  }
  // They were looking at the list and it is gone: say so, and do not put the form to show it again under their thumb.
  if (one(sp.on) === "1" && !table) {
    return (
      <div className="page max-w-4xl!">
        {heading(`You and ${name}`)}
        <EmptyState title="The list has ended" action={<><Button href={booth}>Back to the case</Button><Button href={`${booth}/table`} variant="secondary" prefetch={false}>Show them again</Button></>}>
          {name} no longer sees any of it. What you agreed on is still there, in your holds and trades.
        </EmptyState>
      </div>
    );
  }
  // One they may not ask for again (askedEnough) is not offered for a hold.
  const here = o.here.map((c) => (c.hold && askedEnough(user.id, c.show_card_id!, o.vendor.booth) ? { ...c, hold: false } : c));
  // What they have asked for already comes last: it is there to be seen, not to be picked.
  const cards = [...here, ...o.bag], free = [...here.filter((c) => c.hold), ...here.filter((c) => c.reason === "asked")];
  const shown = table && new Set([...table.case_cards.map((c) => `booth:${c.show_card_id}`), ...table.bag_cards.map((c) => `bag:${c.card_id}`)]);
  const room = roomToAsk(user.id, { show_id: found.show.id, reg: id, vendor: name, booth: o.vendor.booth });
  return (
    <div className="page max-w-4xl!">
      {watch}
      {heading(o.closed && free.length ? `Ask ${name} to hold cards` : `What ${name} will see`)}
      {o.closed && free.length ? (
        <>
          <p className="mb-4 max-w-2xl text-muted">These cards of theirs are on your list. {name} gets one request, with your name, <b className="text-ink">{user.name}</b>, and the cards you leave ticked.</p>
          <PickList showVendorId={id} vendorName={name} most={MAX_TOGETHER} room={room} holdOnly sides={[{ title: "Cards in their case", cards: free }]} />
        </>
      ) : o.closed || !cards.length ? (
        <EmptyState title={o.closed ? "Not yet" : "Nothing to show right now"} action={<Button href={booth}>Back to the case</Button>}>
          {o.closed ? `${o.closed}.` : `Nothing in this case matches your want list, sets or walk, and there is nothing of yours to point out.`}
        </EmptyState>
      ) : (
        <>
          <p className="mb-4 max-w-2xl text-muted">
            Your name, <b className="text-ink">{user.name}</b>, and the cards you leave ticked, with the words under each one. Nothing else you own or look for. It ends after {TABLE_MINUTES} minutes, or as soon as one of you ends it.
          </p>
          <PickList
            showVendorId={id} vendorName={name} most={MAX_TOGETHER} room={room} on={shown ? [...shown] : undefined}
            sides={[{ title: "Your cards", cards: o.bag }, { title: "Cards in their case", cards: here }]}
          />
          {o.phase === "live" && <p className="mt-4">Is it another collector with a binder? <Link href={`/shows/${slug}/binders`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Open Two binders</Link></p>}
        </>
      )}
    </div>
  );
}

export default withWord(TablePage);
