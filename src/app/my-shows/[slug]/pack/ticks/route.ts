// Where the packing list sends its ticks. A plain endpoint and not a server action, because the phone may be in a basement:
// the browser needs to give up on a request, send it again, and never have the page reload under the vendor's thumb.
import { sameAnswer } from "@/lib/same-day";
import { revalidatePath } from "next/cache";
import { refreshPricesLater } from "@/app/_lib/prices";
import { oneOf, toId } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { TOO_MUCH, readJson } from "@/lib/body";
import { NotAllowedError, NotFoundError, PACK_DOES, applyPackTicks, getShowBySlug, nowIso, type PackTick } from "@/lib/data";
import { MAX_BATCH, type TicksAnswer } from "../ticks";

/** Bytes: 100 ticks are about 12,000. */
const MAX_BODY = 40_000;
function answer(body: TicksAnswer, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

function readTicks(body: unknown): PackTick[] | null {
  const list = (body as { ticks?: unknown } | null)?.ticks;
  if (!Array.isArray(list) || list.length > MAX_BATCH) return null;
  const ticks: PackTick[] = [];
  for (const t of list as Record<string, unknown>[]) {
    const cardId = toId(t?.cardId);
    const what = oneOf(t?.do, PACK_DOES);
    if (!cardId || !what) return null;
    ticks.push({ cardId, do: what, device: String(t.device ?? "").slice(0, 40), clock: count(t.clock), ageMs: count(t.ageMs), ...(count(t.n) > 0 && { n: count(t.n) }), ...(t.where !== undefined && { where: sameAnswer(t.where) }), held: t.held === "aside" || t.held === "other" ? t.held : t.held === true, ...(count(t.took) > 0 && { took: count(t.took) }) });
  }
  return ticks;
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await params;
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  // Only JSON: another site's form cannot send that without the browser asking us first.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return answer({ error: "Send JSON" }, 415);
  const show = getShowBySlug(slug);
  if (!show) return answer({ error: "That show is no longer listed" }, 404);
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  const ticks = readTicks(b);
  if (!ticks) return answer({ error: "Those ticks could not be read" }, 400);
  try {
    const results = applyPackTicks(user.id, show.id, ticks);
    revalidatePath("/my-shows", "layout");
    revalidatePath("/shows", "layout");
    refreshPricesLater(ticks.filter((t) => t.do === "floor" || t.do === "behind").map((t) => t.cardId));
    return answer({ results, saved_at: nowIso() });
  } catch (e) {
    const known = e instanceof NotAllowedError || e instanceof NotFoundError;
    return answer({ error: failure(e).message }, known ? 403 : 500);
  }
}
