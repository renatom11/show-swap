// "Did you mean Charizard?" for a pasted list that is being looked through (src/components/wants/PasteList.tsx), what is on the want list already, and what lies in My cards. Saves nothing. A plain
// endpoint and not a server action: "Save" must not wait behind it, and without signal nobody has to hear that it did not arrive.
import { SIGNED_OUT } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { TOO_MUCH, readJson } from "@/lib/body";
import { MAX_WANTS, MAX_WANT_LENGTH, listSlips, onList, ownFree } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  const b = await readJson(request, 100_000);
  if (!b) return answer(TOO_MUCH, 413);
  const lines = Array.isArray(b.lines) ? b.lines.slice(0, MAX_WANTS * 2).map((l) => (typeof l === "string" ? l.slice(0, MAX_WANT_LENGTH) : "")) : [];
  return answer({ slips: listSlips(lines), have: onList(user.id), own: ownFree(user.id, lines) });
}
