import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getMapForEdit, getShowBySlug, listVendors, mapVersion } from "@/lib/data";
import { EMPTY_MAP } from "@/lib/floormap";
import { MapEditorHere } from "./MapEditorHere";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Floor map of ${show.name}` : "Show not found" };
}

export default async function EditMapPage({ params }: Props) {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await requireUser(`${base}/edit/map`);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Floor map of {show.name}</h1>
        <EmptyState title="Only the organizer can edit this map" action={<Button href={base}>Back to the show</Button>}>
          You’re signed in as {user.name}. If you run this show, sign in with the account that listed it.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="page">
      <p className="mb-3">
        <Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
          <span aria-hidden="true" className="mr-1.5">←</span>{show.name}
        </Link>
      </p>
      <PageHeader title="Floor map" subtitle="Lay out the hall. Vendors appear on it by the booth number they typed, so use the labels printed on your tables." />
      <MapEditorHere
        showId={show.id}
        tables={show.table_count ?? 0}
        version={mapVersion(user.id, show.id)}
        initial={getMapForEdit(user.id, show.id) ?? EMPTY_MAP}
        vendors={listVendors(show.id).map((v) => ({ name: v.name, booth: v.booth, ...(v.user_id !== user.id && { write: `/inbox/new?vendor=${v.user_id}&show=${show.id}` }) }))}
        publicHref={`${base}/map`}
        editHref={`${base}/edit/map`}
      />
    </div>
  );
}
