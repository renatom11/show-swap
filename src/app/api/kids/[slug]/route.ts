// Makes a kids' hunt (src/lib/data/kids.ts). The question is two numbers, how hard and how long, and `p` for mostly Pokémon. None of it is kept or written to a log.
// No account is looked at. Everything after this one answer happens on the phone.
import { TOO_MUCH, readJson } from "@/lib/body";
import { getShowBySlug, kidsHunt, kidsState } from "@/lib/data";
import { isLength, isLevel } from "@/lib/kids/types";
import { sameOrigin } from "@/lib/origin";

const answer = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

/** Bytes: two numbers and a yes. */
const MAX_BODY = 1_000;
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  if (!isLevel(b.d) || !isLength(b.m)) return answer({ error: "Pick one of each and try again" }, 400);
  const show = getShowBySlug((await params).slug);
  if (!show) return answer({ error: "That show is no longer listed" }, 404);
  const { state } = kidsState(show);
  if (state === "before") return answer({ error: "The doors are not open yet. Come back when they are." }, 409);
  if (state !== "open") return answer({ error: "The doors are closed. You can start a hunt while the show is open." }, 409);
  const hunt = kidsHunt(show.id, b.d, b.m, new Date(), Math.random, b.p === true);
  return hunt ? answer({ hunt }) : answer({ error: b.p === true ? "There are not enough Pokémon cards on the tables right now. Choose “A bit of everything”." : "There are not enough cards on the tables right now for a hunt." }, 409);
}
