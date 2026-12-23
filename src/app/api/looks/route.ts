// Where LookBeacon reports that a signed-in visitor looked at a card. Answers at once and says nothing either way.
import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { recordLook } from "@/lib/data";

const MAX_BODY = 200;
const done = (status = 204) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return done();
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return done(413);
  let id = 0;
  try {
    id = Number(((await request.json()) as { card?: unknown } | null)?.card);
  } catch {
    return done(400);
  }
  if (!Number.isInteger(id) || id < 1) return done(400);
  after(async () => {
    const user = await getCurrentUser();
    if (user) recordLook(user.id, id);
  });
  return done();
}
