// The lines of "Your table in three minutes", the one about what they buy and the one about boxes nobody lists. A plain endpoint and not a server action: a phone that lost
// its signal sends it again by itself, also while the page is being put away (src/components/quick/box.ts).
import { revalidatePath } from "next/cache";
import { refreshPricesLater } from "@/app/_lib/prices";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { TOO_MUCH, readJson } from "@/lib/body";
import { NotAllowedError, NotFoundError, ValidationError, buyingRead, getShowOnly, saveDigBox, saveQuick, saveQuickBuying } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

/** Bytes: 80 lines are about 25,000. */
const MAX_BODY = 60_000;
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  // Somebody else has signed in on this phone since: what the first one typed is not theirs.
  if (!user || (b.who !== undefined && b.who !== user.id)) return answer({ error: SIGNED_OUT.message }, 401);
  const show = getShowOnly((await params).slug);
  if (!show) return answer({ error: "That show is no longer listed" }, 404);
  try {
    if (typeof b.buying === "string") {
      // A refusal is an answer like any other: they are asked for other words.
      let read;
      try { read = buyingRead(saveQuickBuying(user.id, show, b.buying)); } catch (e) { if (e instanceof ValidationError) return answer({ error: e.message }); throw e; }
      revalidatePath("/shows", "layout");
      return answer({ ok: true, read });
    }
    if (typeof b.dig === "string") {
      try { saveDigBox(user.id, { key: "quick", says: b.dig, sort: String(b.sort) }); } catch (e) { if (e instanceof ValidationError) return answer({ error: e.message }); throw e; }
      revalidatePath("/shows", "layout");
      return answer({ ok: true });
    }
    const { touched, ...told } = saveQuick(user.id, show.id, b.lines);
    refreshPricesLater(touched);
    revalidatePath("/my-shows", "layout");
    revalidatePath("/shows", "layout");
    return answer(told);
  } catch (e) {
    // Anything but a refusal may be gone in a moment: the phone keeps the lines and tries again.
    const refused = e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError;
    return answer({ error: failure(e).message }, refused ? 422 : 500);
  }
}
