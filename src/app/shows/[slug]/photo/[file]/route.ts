// The photo of a vendor's case. GET <id>-<version>: the picture. POST new, or <id> for one in its place: the picture itself is the body, a
// route and not a server action, because a picture is over the limit for those.
import { toId } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { atDesk, getCurrentUser } from "@/lib/auth";
import { readBytes } from "@/lib/body";
import { CASE_PHOTO_BYTES, casePhotoBytes, getShowBySlug, isOwner, saveCasePhoto } from "@/lib/data";
import { sameOrigin } from "@/lib/origin";

type Context = { params: Promise<{ slug: string; file: string }> };
const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "X-Robots-Tag": "noindex" };
/** The version is in the address, so a browser may keep it for good. Only the browser: when the doors close the address stops answering. */
const KEEP = "private, max-age=31536000, immutable";

export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const [, id, v] = /^(\d{1,15})-([0-9a-f]{12})$/.exec((await params).file) ?? [];
  const user = id ? await getCurrentUser() : null, look = (desk: (id: number) => boolean) => (id ? casePhotoBytes(user?.id ?? null, Number(id), v, desk) : null);
  const p = look(() => false) ?? (user && (await atDesk()) ? look(isOwner) : null);
  if (!p) return new Response("Not found", { status: 404, headers: HEADERS });
  return new Response(p.bytes, { headers: { ...HEADERS, "Content-Type": p.type, "Content-Disposition": "inline", ...(p.open && { "Cache-Control": KEEP }) } });
}
export async function POST(request: Request, { params }: Context): Promise<Response> {
  const reply = (body: object, status = 200) => Response.json(body, { status, headers: HEADERS });
  if (!sameOrigin(request.headers)) return reply({ error: "Open the page on ShowSwap and try again." }, 403);
  const user = await getCurrentUser(), { slug, file } = await params, show = getShowBySlug(slug);
  if (!user) return reply({ error: SIGNED_OUT.message }, 401);
  if (!show) return reply({ error: "That show is no longer listed" }, 404);
  const bytes = await readBytes(request, CASE_PHOTO_BYTES).catch(() => new Uint8Array());
  if (!bytes) return reply({ error: "That picture is too big. Try another one." }, 413);
  try {
    return reply({ ok: true, id: saveCasePhoto(user.id, show.id, bytes, file === "new" ? 0 : toId(file) ?? -1) });
  } catch (e) {
    return reply({ error: failure(e).message }, 400);
  }
}
