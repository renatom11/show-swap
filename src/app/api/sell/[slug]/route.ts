// Taps on the round of somebody with cards to sell: been there, sold, undo. A plain endpoint and not a server action: a tap made without
// signal is sent again by the phone (src/components/sell/useSell.ts). Answers with the round as it is now, for that person alone.
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { TOO_MUCH, readJson } from "@/lib/body";
import { getShowBySlug, sellOps, sellPlan } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";

const answer = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

/** Bytes: 40 taps, each with all that was on the list, and a phone that has waited for hours sends many. */
const MAX_BODY = 200_000;
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  // Somebody else has signed in on this phone since.
  if (b.who !== user.id) return answer({ error: "That was tapped for another account" }, 409);
  const show = getShowBySlug((await params).slug);
  if (!show) return answer({ error: "That show is no longer listed" }, 404);
  try {
    const trouble = sellOps(user.id, show.id, b.ops);
    return answer({ plan: sellPlan(user.id, show.id), trouble });
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}
