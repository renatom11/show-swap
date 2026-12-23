import { getCurrentUser } from "@/lib/auth";
import { cardsCsv } from "@/lib/data";

/** "Download my cards". Only ever the signed-in person's own. */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "X-Robots-Tag": "noindex" };
  if (!user) return new Response("Sign in first.", { status: 401, headers });
  return new Response(cardsCsv(user.id), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="showswap-cards.csv"' } });
}
