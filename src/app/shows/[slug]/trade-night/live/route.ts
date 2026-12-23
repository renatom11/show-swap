// Every phone and the big screen ask here whether anything has changed. The answer is a version and the time left: no names, no cards.
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, nightPulse } from "@/lib/data";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const user = await getCurrentUser();
  const show = getShowBySlug((await params).slug);
  const room = new URL(request.url).searchParams.has("room");
  const pulse = user && show ? nightPulse(show.id, user.id, room) : null;
  return Response.json(pulse ?? { v: "", left: 0, round: 0 }, { headers: { "cache-control": "no-store" } });
}
