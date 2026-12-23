// The signed-in person's own walk and holds, for their phone only.
import { getCurrentUser } from "@/lib/auth";
import { pocketMine } from "@/lib/data";
import { offlineEnabled } from "@/lib/pocket/worker";

const headers = { "cache-control": "private, no-store", vary: "cookie" };

export async function GET(_request: Request, { params }: RouteContext<"/api/pocket/[slug]/mine">): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401, headers });
  const mine = offlineEnabled() ? pocketMine(user.id, (await params).slug) : null;
  return mine ? Response.json(mine, { headers }) : new Response(null, { status: 404, headers });
}
