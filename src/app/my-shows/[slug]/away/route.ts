// Stepping away from the table, and coming back (src/lib/data/away.ts). A plain endpoint and not a server action, for the same
// reason as the packing list: the phone may have no signal, and then it sends the tap again by itself.
import { revalidatePath } from "next/cache";
import { sweepBreaksLater } from "@/app/_lib/away";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import type { AwayTap } from "@/lib/away";
import { TOO_MUCH, readJson } from "@/lib/body";
import { AuthError, NotAllowedError, NotFoundError, ValidationError, getShowBySlug, myAway, tapAway } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";
import type { AwayAnswer } from "./outbox";

type Ctx = { params: Promise<{ slug: string }> };
/** Bytes: one tap, or a name. */
const MAX_BODY = 5_000;
function answer(body: Partial<AwayAnswer>, status = 200): Response {
  return Response.json({ now: Date.now(), ...body }, { status, headers: { "cache-control": "no-store" } });
}
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

function readTap(body: unknown): AwayTap | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const base = { tap: String(b.tap ?? "").slice(0, 60), ageMs: count(b.ageMs) };
  if (!base.tap) return null;
  switch (b.op) {
    case "away": case "more": return { op: b.op, minutes: count(b.minutes), ...base };
    case "who": return { op: "who", name: String(b.name ?? "").slice(0, 200), ...base };
    case "done": return { op: "done", line: b.line === "last" || b.line === "off" ? b.line : "", ...base };
    case "back": case "read": case "stay": return { op: b.op, ...base };
    default: return null;
  }
}

export async function GET(_request: Request, { params }: Ctx): Promise<Response> {
  const user = await getCurrentUser();
  const show = user && getShowBySlug((await params).slug);
  if (!show) return answer({ view: null }, user ? 404 : 401);
  sweepBreaksLater(show.id);
  return answer({ view: myAway(user.id, show.id) });
}

export async function POST(request: Request, { params }: Ctx): Promise<Response> {
  if (!sameOrigin(request.headers)) return answer({ error: "That came from another site" }, 403);
  const user = await getCurrentUser();
  if (!user) return answer({ error: SIGNED_OUT.message }, 401);
  const show = getShowBySlug((await params).slug);
  if (!show) return answer({ error: "That show is no longer listed" }, 404);
  const b = await readJson(request, MAX_BODY);
  if (!b) return answer(TOO_MUCH, 413);
  const tap = readTap(b);
  if (!tap) return answer({ error: "That could not be read" }, 400);
  try {
    const { note } = tapAway(user.id, show.id, tap);
    revalidatePath(`/shows/${show.slug}`, "layout");
    revalidatePath("/my-shows", "layout");
    return answer({ view: myAway(user.id, show.id), note });
  } catch (e) {
    const known = e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError || e instanceof AuthError;
    return answer({ error: failure(e).message, ...(known && { view: myAway(user.id, show.id) }) }, known ? 422 : 500);
  }
}
