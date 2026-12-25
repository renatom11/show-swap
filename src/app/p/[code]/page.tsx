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
  if (/^\d{1,7}$/.test(code)) {
    const show = getShow(Number(code));
    if (show) redirect(`/shows/${show.slug}/board`);
    return (
      <div className="page-narrow">
        <h1 className="sr-only">No show with this number</h1>
        <EmptyState title={`There is no show with the number ${Number(code)}`} action={<Button href={ROUTES.shows}>See the shows</Button>}>
          The address for the television is on the organizer’s phone, on the page “The big board”. Type it again, with the number at the end.
        </EmptyState>
      </div>
    );
  }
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
