// The same answer as on the show page, a little later: for a page that is left open. Only ever about the person who asks.
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, whatNow } from "@/lib/data";
import { whatNowView } from "@/app/_lib/whatNow";
import { tasteFor } from "@/app/_lib/taste";

const headers = { "cache-control": "private, no-store", vary: "cookie" };

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const show = getShowBySlug((await params).slug);
  if (!show) return new Response(null, { status: 404, headers });
  const user = await getCurrentUser();
  const hasTaste = (await tasteFor(user?.id ?? null)).some((a) => a.liked);
  return Response.json({ who: user?.id ?? null, ...whatNowView(whatNow(show, user?.id ?? null, { hasTaste })) }, { headers });
}
