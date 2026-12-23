import { revalidatePath } from "next/cache";
import { toId } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure, str } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { answerEyes } from "@/lib/data";
import { MAX_PHOTOS, readItems } from "@/lib/eyes/items";
import { MAX_PHOTO_BYTES } from "@/lib/eyes/photo";
import { sameOrigin } from "@/lib/origin";

/** Three pictures at their largest, and the words. */
const MAX_BODY = MAX_PHOTOS * MAX_PHOTO_BYTES + 20 * 1024;
const reply = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { status, headers: { "Cache-Control": "private, no-store" } });

/** The whole body, or null as soon as it is over the limit, whatever its Content-Length says. */
async function readBody(request: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY || !request.body) return null;
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** What somebody saw, with up to three pictures. A route and not a server action: pictures are over the limit for those. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!sameOrigin(request.headers)) return reply(403, "Open the page on ShowSwap and try again.");
  const user = await getCurrentUser();
  if (!user) return reply(401, SIGNED_OUT.message);
  let form: FormData;
  try {
    const body = await readBody(request);
    if (!body) return reply(413, "Those pictures are too big together. Take one off and send it again.");
    form = await new Response(body, { headers: { "Content-Type": request.headers.get("content-type") ?? "" } }).formData();
  } catch {
    return reply(400, "That did not arrive in one piece. Try again: nothing is lost.");
  }
  const verdicts: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    const [item] = name.startsWith("v-") ? readItems(name.slice(2)) : [];
    if (item && typeof value === "string") verdicts[item] = value;
  }
  try {
    const files = form.getAll("photo").filter((f): f is File => typeof f !== "string").slice(0, MAX_PHOTOS + 1);
    const photos = await Promise.all(files.map(async (f) => new Uint8Array(await f.arrayBuffer())));
    answerEyes(user.id, toId((await params).id) ?? 0, { verdicts, note: str(form.get("note"), 1000), photos });
  } catch (e) {
    return reply(400, failure(e).message);
  }
  revalidatePath("/", "layout");
  return reply(200);
}
