// The way to one booth in words, for whoever can't read a map that small: from the entrance, or from the booth they stand at. No account.
import type { Metadata } from "next";
import Form from "next/form";
import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { SayAloud } from "@/components/aloud";
import { Button, EmptyState, Input } from "@/components/ui";
import { getShowBySlug, getShowMap, listVendors } from "@/lib/data";
import { boothIndex, describeBooth, matchBooths } from "@/lib/floormap";
import { waysFrom } from "@/lib/route/say";
import { one } from "../../../_lib/form";

export const metadata: Metadata = { title: "How to walk there", robots: { index: false } };
const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

export default async function WayPage({ params, searchParams }: PageProps<"/shows/[slug]/way">) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, sp = await searchParams, map = getShowMap(show.id), top = <p className="mb-3"><Link href={base} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>;
  const index = boothIndex(map?.booths.map((b) => b.label) ?? []), [to] = matchBooths(one(sp.to).slice(0, 40), index);
  if (!map || !to) {
    return (
      <div className="page-narrow">
        {top}
        <EmptyState title={map ? "That booth is not on the map" : "No floor map for this show"} action={<Button href={map ? `${base}/map` : base}>{map ? "Open the floor map" : "See the vendors"}</Button>}>{map ? "Look at the number once more, or find the table on the map." : "So there are no directions here. Booth numbers are on every card and vendor."}</EmptyState>
      </div>
    );
  }
  const asked = one(sp.from).trim().slice(0, 40), [from] = asked ? matchBooths(asked, index) : [], there = from === to;
  const way = waysFrom(map, from ?? "", [to])[0];
  const who = listVendors(show.id).filter((v) => matchBooths(v.booth, index).includes(to)).map((v) => v.name).join(" and ");
  return (
    <div className="page-narrow">
      {top}
      <h1 className="type-display text-heading wrap-anywhere">To booth {to}</h1>
      {who && <p className="mt-1 text-lg leading-snug wrap-anywhere">{who}</p>}
      {asked && <SayAloud at="way-answer" text={`${from ? `You are at ${from}.` : `There is no booth “${asked}” on the map. This is the way from the entrance:`} ${there ? "This is the table." : way?.steps[0] ?? ""}`.trim()} />}
      <div id="way-answer" className="mt-4 text-lg leading-snug" data-way>
        {from && <p className="font-bold">You are at {from}.</p>}
        {asked && !from && <p className="font-bold text-danger-text wrap-anywhere">There is no booth “{asked}” on the map. This is the way from the entrance:</p>}
        {there ? <p>This is the table.</p>
          : way?.steps.length ? <ol className="mt-2 list-decimal space-y-2 pl-[1.4em]">{way.steps.map((s) => <li key={s} className="wrap-anywhere">{s}</li>)}</ol>
          : <p>{from ? "The map shows no way to walk there from here." : "The map does not show where people come in. Type a booth you stand at."}</p>}
        {!there && way?.paces ? <p className="mt-2 text-muted">About {way.paces} steps.</p> : null}
      </div>
      {/* A new key empties the field once it has been answered. */}
      <Form key={from ?? asked} action={`${base}/way`} className="mt-6 flex flex-wrap items-end gap-2 border-t border-line pt-4">
        <input type="hidden" name="to" value={to} />
        <Input label={`${from ? "Somewhere else now" : "Already inside"}? Type the number on a table near you`} name="from" defaultValue={from ? "" : asked} placeholder="C12" maxLength={40} autoComplete="off" autoCapitalize="characters" enterKeyHint="go" required className="grow basis-40" />
        <Button type="submit" className="grow">Start from there</Button>
      </Form>
      <p className="mt-4 text-muted">{describeBooth(map, to)}</p>
      <p><Link href={`${base}/map?booth=${encodeURIComponent(to)}`} className={LINK}>Open the floor map</Link></p>
    </div>
  );
}
