// The public copy of a show for a phone to keep. The same answer for everybody: it never looks at who is asking.
import { pocketUpdate } from "@/lib/data";
import { AGE_HEADER } from "@/lib/pocket/names";
import { offlineEnabled } from "@/lib/pocket/worker";

export async function GET(request: Request, { params }: RouteContext<"/api/pocket/[slug]">): Promise<Response> {
  const { slug } = await params;
  const answer = offlineEnabled() ? pocketUpdate(slug, new URL(request.url).searchParams.get("have")) : null;
  if (!answer) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  // Phones ask past their own cache; this is for whatever sits in between.
  const headers = { "cache-control": "public, max-age=30", [AGE_HEADER]: String(answer.age) };
  if (answer.body === null) return new Response(null, { status: 204, headers });
  return new Response(answer.body, { headers: { ...headers, "content-type": "application/json; charset=utf-8" } });
}
