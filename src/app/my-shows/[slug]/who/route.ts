// "Who has it?", from the search box of a vendor's case (src/lib/data/sent.ts), and with ?offer= "Want to buy it?" (src/lib/data/offered.ts). Plain endpoints and not server actions: a search must
// not wait behind another one, and a tap made without signal is sent again by the phone (./outbox).
import { revalidatePath } from "next/cache";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { TOO_MUCH, readJson } from "@/lib/body";
import { askedAtTable, getShowBySlug, hallOf, offeredCard, sendOver, takeBackSent, takeBackTableAsk, whoHasIt } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { readAsk } from "@/lib/offered/ask";
import { sameOrigin } from "@/lib/origin";
import { askedFor } from "@/lib/search/spoken";
import { hallLine } from "@/lib/tables/hall";
import type { Told } from "./outbox";

type Ctx = { params: Promise<{ slug: string }> };
const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Bytes: one question. */
const MAX_BODY = 5_000;
export async function GET(request: Request, { params }: Ctx): Promise<Response> {
  const user = await getCurrentUser();
  const show = user && getShowBySlug((await params).slug);
  if (!show) return answer({ error: user ? "That show is no longer listed" : SIGNED_OUT.message }, user ? 404 : 401);
  try {
    const ask = new URL(request.url).searchParams;
    if (ask.has("offer")) return answer(offeredCard(user.id, show, readAsk(ask)));
    const found = whoHasIt(user.id, show.id, text(ask.get("q"), 200));
    return answer(found.booths.length || found.gone ? found : { ...found, hall: hallLine(hallOf(show), showPhase(show)) });
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}

export async function POST(request: Request, { params }: Ctx): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  const show = getShowBySlug((await params).slug);
  if (!show) return answer({ error: "That show is no longer listed" }, 404);
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  const q = text(b.q, 200), key = text(b.key, 60), ageMs = typeof b.ageMs === "number" && b.ageMs > 0 ? b.ageMs : 0;
  try {
    const out: Told = { ok: true };
    if (b.op === "sent") sendOver(user.id, show.id, { key, q, ageMs, showCardId: Number(b.card) });
    else if (b.op === "unsent") takeBackSent(user.id, show.id, key);
    else if (b.op === "asked") out.counted = askedAtTable(user.id, show.id, q, new Date(Date.now() - ageMs));
    else if (b.op === "unasked") takeBackTableAsk(user.id, show.id, askedFor(q));
    else return answer({ error: "That could not be read" }, 400);
    if (b.op === "sent" || b.op === "unsent") revalidatePath("/my-shows", "layout");
    return answer(out);
  } catch (e) {
    return answer({ error: failure(e).message }, 422);
  }
}
