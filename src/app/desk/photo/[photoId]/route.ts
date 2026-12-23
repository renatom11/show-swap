import { toId } from "@/app/cards/_lib/options";
import { getCurrentUser } from "@/lib/auth";
import { getDeskPhoto, isOwner } from "@/lib/data";

/** A picture of a reported answer, for an owner. For anybody else, and for any other picture, it does not exist. */
export async function GET(_request: Request, { params }: { params: Promise<{ photoId: string }> }): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "X-Robots-Tag": "noindex" };
  const user = await getCurrentUser();
  const photo = user && isOwner(user.id) ? getDeskPhoto(user.id, toId((await params).photoId) ?? 0) : null;
  if (!photo) return new Response("Not found", { status: 404, headers });
  return new Response(new Uint8Array(photo.data), { headers: { ...headers, "Content-Type": photo.type, "Content-Disposition": "inline" } });
}
