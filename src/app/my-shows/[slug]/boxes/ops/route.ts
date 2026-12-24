// What a vendor said about their boxes on their phone. A plain endpoint and not a server action: a tap made without signal is sent again
// by the phone (../outbox), and the search on the case page must not wait for it.
import { revalidatePath } from "next/cache";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { TOO_MUCH, readJson } from "@/lib/body";
import { MAX_OPS, cleanOp, type OpsAnswer } from "@/lib/boxes/plan";
import { changeBoxes } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";

const answer = (body: OpsAnswer, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

/** Bytes: 60 boxes with ten rows each. */
const MAX_BODY = 300_000;
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  // Somebody else has signed in on this phone since the tap.
  if (b.who !== user.id) return answer({ error: "That was saved for another account" }, 409);
  if (!Array.isArray(b.ops)) return answer({ error: "That could not be read" }, 400);
  try {
    const { at } = changeBoxes(user.id, b.ops.slice(0, MAX_OPS).flatMap((o) => cleanOp(o) ?? []));
    revalidatePath("/my-shows", "layout");
    // The line for buyers is on the card's page.
    revalidatePath("/shows", "layout");
    return answer({ at });
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}
