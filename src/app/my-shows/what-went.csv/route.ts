import { getCurrentUser } from "@/lib/auth";
import { wentCsv } from "@/lib/data";

/** The files of "What went, all shows": one month (?month=2027-01), or everything. Only the vendor's own. */
export async function GET(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "X-Robots-Tag": "noindex" };
  if (!user) return new Response("Sign in first.", { status: 401, headers });
  const asked = new URL(req.url).searchParams.get("month"), month = asked && /^\d{4}-\d{2}$/.test(asked) ? asked : null;
  const csv = asked && !month ? null : wentCsv(user.id, month);
  if (!csv) return new Response("Nothing is marked sold then.", { status: 404, headers });
  return new Response(csv, { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="what-went${month ? `-${month}` : ""}.csv"` } });
}
