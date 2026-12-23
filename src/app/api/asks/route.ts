// Where AskBeacon reports a search. Answers at once; the log is written after the response.
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ASKS_KEPT_DAYS, recordAsk } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";

/** Tells one visitor from another, and nothing else: a random value, never stored as it is. A whole hall shares one Wi-Fi
 *  address, so counting addresses would turn a thousand people into one. */
const VISIT_COOKIE = "showswap_visit";
const VISIT = /^[\w-]{22}$/;
const MAX_BODY = 1000;

const done = (status = 204) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request.headers)) return done();
  if (/bot|crawl|spider|slurp|preview/i.test(request.headers.get("user-agent") ?? "")) return done();
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return done(413);
  let showId = 0;
  let q = "";
  let literal = false;
  try {
    const body = (await request.json()) as { show?: unknown; q?: unknown; literal?: unknown } | null;
    showId = Number(body?.show);
    q = typeof body?.q === "string" ? body.q.slice(0, 200) : "";
    literal = body?.literal === true;
  } catch {
    return done(400);
  }
  if (!Number.isInteger(showId) || showId < 1 || !q) return done(400);

  const store = await cookies();
  const visit = store.get(VISIT_COOKIE)?.value ?? "";
  if (!VISIT.test(visit)) {
    // Counted once the cookie comes back (the page asks again on 202), so a client that drops cookies is not a new person each time.
    store.set(VISIT_COOKIE, randomBytes(16).toString("base64url"), {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/asks", maxAge: ASKS_KEPT_DAYS * 24 * 60 * 60,
    });
    return done(202);
  }
  after(async () => {
    try {
      recordAsk({ showId, visit, q, literal, userId: (await getCurrentUser())?.id });
    } catch (err) {
      console.error("ask log failed", err);
    }
  });
  return done();
}
