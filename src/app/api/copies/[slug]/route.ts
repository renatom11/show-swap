// What somebody noted about the copies they have held. A plain endpoint and not a server action: a remark made without signal is sent again
// by the phone (src/components/best/useLooks.ts). Photos never come here: only marks, centering figures and the note.
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { TOO_MUCH, readJson } from "@/lib/body";
import { getShowBySlug, saveLooks } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";

const answer = (body: { ok?: true; error?: string }, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

/** Bytes: 40 remarks with a note each. */
const MAX_BODY = 60_000;
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  // Somebody else has signed in on this phone since.
  if (b.who !== user.id) return answer({ error: "That was noted for another account" }, 409);
  const show = getShowBySlug((await params).slug);
  if (!show) return answer({ error: "That show is no longer listed" }, 404);
  try {
    saveLooks(user.id, show.id, b.looks);
    return answer({ ok: true });
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}
