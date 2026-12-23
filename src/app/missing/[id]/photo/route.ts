import { revalidatePath } from "next/cache";
import { toId } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { getMissingPhoto, saveMissingPhoto } from "@/lib/data";
import { MAX_PHOTO_BYTES } from "@/lib/eyes/photo";
import { sameOrigin } from "@/lib/origin";

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "X-Robots-Tag": "noindex" };
const reply = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { status, headers: PRIVATE });
type Context = { params: Promise<{ id: string }> };

/** The owner's own picture of their slab. For everybody else, the desk included, it does not exist. */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const user = await getCurrentUser();
  const photo = user && getMissingPhoto(user.id, toId((await params).id) ?? 0);
  if (!photo) return new Response("Not found", { status: 404, headers: PRIVATE });
  return new Response(photo.bytes, { headers: { ...PRIVATE, "Content-Type": photo.type, "Content-Disposition": "inline" } });
}

/** The picture itself is the body. A route and not a server action: a picture is over the limit for those. */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  if (!sameOrigin(request.headers)) return reply(403, "Open the page on ShowSwap and try again.");
  const user = await getCurrentUser();
  if (!user) return reply(401, SIGNED_OUT.message);
  const big = "That picture is too big. Try another one.";
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES || !request.body) return reply(413, big);
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_PHOTO_BYTES) { await reader.cancel(); return reply(413, big); }
      parts.push(value);
    }
    saveMissingPhoto(user.id, toId((await params).id) ?? 0, new Uint8Array(Buffer.concat(parts)));
  } catch (e) {
    return reply(400, failure(e).message);
  }
  revalidatePath("/cards", "layout");
  return reply(200);
}
