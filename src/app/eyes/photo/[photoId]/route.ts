import { toId } from "@/app/cards/_lib/options";
import { getCurrentUser } from "@/lib/auth";
import { getEyesPhoto } from "@/lib/data";

const PRIVATE = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Robots-Tag": "noindex",
};

/** One picture, for the three people it is for. For anybody else, signed in or not, it does not exist. */
export async function GET(_request: Request, { params }: { params: Promise<{ photoId: string }> }): Promise<Response> {
  const user = await getCurrentUser();
  const photo = user && getEyesPhoto(user.id, toId((await params).photoId) ?? 0);
  if (!photo) return new Response("Not found", { status: 404, headers: PRIVATE });
  return new Response(photo.bytes, { headers: { ...PRIVATE, "Content-Type": photo.type, "Content-Disposition": "inline" } });
}
