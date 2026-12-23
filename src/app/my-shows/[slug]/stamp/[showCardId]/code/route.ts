// The vendor's screen asks here for the code of the moment, and for how many people have collected the stamp.
import { toId } from "@/app/cards/_lib/options";
import { getCurrentUser } from "@/lib/auth";
import { NotAllowedError, NotFoundError, ValidationError } from "@/lib/data";
import { siteOrigin } from "@/lib/origin";
import { deskState } from "../../_desk";

export async function GET(request: Request, { params }: { params: Promise<{ showCardId: string }> }): Promise<Response> {
  const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  const user = await getCurrentUser();
  if (!user) return answer({ error: "You are signed out. Sign in again to show the code." }, 401);
  try {
    return answer(deskState(user.id, toId((await params).showCardId) ?? 0, siteOrigin(request.headers)));
  } catch (e) {
    if (e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError) return answer({ error: e.message }, 409);
    throw e;
  }
}
