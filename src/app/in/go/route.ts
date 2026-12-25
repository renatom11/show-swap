// Two phones and one account: "Use another phone". Both ask here every two seconds while the code shows, and a phone that opens a link looks up whose
// it is. A POST even for looking: nothing here can be done by an address alone, and a code is never part of one. The rules are in src/lib/data/ways-in.ts.
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser, sessionToken, signInWithPhone } from "@/lib/auth";
import { readJson } from "@/lib/body";
import { answerPhone, askWithPhone, lookPhoneCode, lookWayBack, phoneNow, showPhoneCode } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
const word = (v: unknown) => (typeof v === "string" ? v.slice(0, 100) : "");

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const b = await readJson(request, 2000);
  if (!b) return answer({ error: "That was too much for one tap" }, 413);
  const user = await getCurrentUser();
  try {
    if (b.op === "show" || b.op === "now" || b.op === "say") {
      if (!user) return answer({ error: SIGNED_OUT.message }, 401);
      const mine = await sessionToken();
      if (b.op === "show") return answer(showPhoneCode(user.id, mine));
      if (b.op === "say") answerPhone(user.id, mine, word(b.number));
      return answer(phoneNow(user.id, mine));
    }
    // Nobody is moved from one account into another, whatever they scanned.
    if (user) return answer({ error: `You are signed in as ${user.name} on this device. Sign out first` }, 409);
    if (b.op === "look") return answer({ name: lookPhoneCode(word(b.code)) });
    if (b.op === "ask") return answer(askWithPhone(word(b.code), word(b.claim)));
    if (b.op === "wait") return answer({ in: await signInWithPhone(word(b.claim)) });
    if (b.op === "link") return answer({ name: lookWayBack(word(b.link)) });
    return answer({ error: "That is not something this page knows" }, 400);
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}
