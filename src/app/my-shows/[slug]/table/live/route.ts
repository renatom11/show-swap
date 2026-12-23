// The vendor's phone asks here every few seconds whether somebody came to the table, left, or agreed on something, or was sent by another vendor.
// It gets a version, no names and no cards.
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, sentToMe, tableNews, tablesAt } from "@/lib/data";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const user = await getCurrentUser();
  const show = getShowBySlug((await params).slug);
  const v = user && show ? tableNews(tablesAt(user.id, show.id), sentToMe(user.id, show)) : "";
  return Response.json({ v }, { headers: { "cache-control": "no-store" } });
}
