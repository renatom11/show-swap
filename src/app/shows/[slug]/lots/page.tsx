import { redirect } from "next/navigation";

/** There is no list of lots any more: each stands with its vendor and on its cards, and one's own under Holds. Old links lead to the show. */
export default async function LotsPage({ params }: { params: Promise<{ slug: string }> }) {
  redirect(`/shows/${(await params).slug}`);
}
