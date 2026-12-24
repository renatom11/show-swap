// Where LookBeacon reports that a signed-in visitor looked at a card. Answers at once and says nothing either way.
import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readJson } from "@/lib/body";
import { recordLook } from "@/lib/data";

const MAX_BODY = 200;
const done = (status = 204) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return done();
  const b = await readJson(request, MAX_BODY);
  if (!b) return done(413);
  const id = Number(b.card);
  if (!Number.isInteger(id) || id < 1) return done(400);
  after(async () => {
    const user = await getCurrentUser();
    if (user) recordLook(user.id, id);
  });
  return done();
}
