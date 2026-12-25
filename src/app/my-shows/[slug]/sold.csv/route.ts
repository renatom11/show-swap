import { getCurrentUser } from "@/lib/auth";
import { getShowOnly, soldCsv } from "@/lib/data";

/** "Download today's list" on My case and Pack up. Only the vendor's own: whoever helps at the table gets what anybody else gets. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const user = await getCurrentUser();
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "X-Robots-Tag": "noindex" };
  if (!user) return new Response("Sign in first.", { status: 401, headers });
  const show = getShowOnly((await params).slug), csv = show && soldCsv(user.id, show);
  if (!show || !csv) return new Response("You have no table at that show.", { status: 404, headers });
  return new Response(csv, { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="sold-${show.slug.replace(/[^a-z0-9-]/g, "")}.csv"` } });
}
