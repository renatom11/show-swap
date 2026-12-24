import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState } from "@/components/ui";
import { getShow, openPost } from "@/lib/data";

export const metadata: Metadata = { title: "This case is closed", robots: { index: false } };

/**
 * The link in a post: to the case it was made of. Short, so that it can be typed off a picture. And /p/12, typed on a television: the big board of
 * show 12 (src/lib/board/page.ts). A post's code is eight letters long, so the two never meet.
 */
export default async function PostLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toLowerCase();
  const board = /^[1-9]\d{0,6}$/.test(code) ? getShow(Number(code)) : null;
  if (board) redirect(`/shows/${board.slug}/board`);
  const to = openPost(code);
  if (to) redirect(`/shows/${to.slug}/vendors/${to.show_vendor_id}?post=${code}`);
  return (
    <div className="page-narrow">
      <h1 className="sr-only">This case is closed</h1>
      <EmptyState title="This case is not open any more" action={<><Button href={ROUTES.search}>Look for the card</Button><Button href={ROUTES.shows} variant="secondary">See the shows</Button></>}>
        The link was for a vendor’s case at a card show, and it has been closed. The same cards may be in another one.
      </EmptyState>
    </div>
  );
}
