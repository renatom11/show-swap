// One guess at a slab whose label is covered. The answer is in the reply to a guess and nowhere before it (src/lib/data/guess.ts).
import { guessNow } from "@/app/_lib/eye";
import { getCurrentUser } from "@/lib/auth";
import { TOO_MUCH, readJson } from "@/lib/body";
import { NotAllowedError, NotFoundError, ValidationError, getShowBySlug } from "@/lib/data";
import { KEY } from "@/lib/guess/kept";
import { sameOrigin } from "@/lib/origin";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
const MAX_BODY = 500;

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  const { t, k, g, d, w } = b;
  if (!Number.isSafeInteger(t) || typeof k !== "string" || !KEY.test(k) || typeof g !== "number" || !Number.isInteger(g * 2) || typeof d !== "string" || !/^[a-z0-9-]{8,40}$/.test(d)) return answer({ error: "Pick one of the grades" }, 400);
  const show = getShowBySlug((await params).slug);
  if (!show) return answer({ error: "That show is no longer listed" }, 404);
  const user = await getCurrentUser();
  // It waited on a phone that is somebody else's by now, or nobody's: not into their account, and not into the cookie that the next one takes along.
  if (w && w !== user?.id) return answer({ error: "You are signed in as somebody else by now, or not at all. Load this page again" }, 409);
  try {
    return answer({ ok: true, told: await guessNow(user, show, { table: t as number, key: k, guess: g, tap: d }) });
  } catch (e) {
    if (e instanceof NotFoundError) return answer({ error: e.message }, 404);
    if (e instanceof ValidationError || e instanceof NotAllowedError) return answer({ error: e.message }, 400);
    console.error(e);
    return answer({ error: "Something went wrong on our side. Your guess is kept, and sent again." }, 500);
  }
}
