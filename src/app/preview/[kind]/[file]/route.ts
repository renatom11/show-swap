import { linkPicture, type PreviewKind } from "@/lib/data";

export const dynamic = "force-dynamic";

const KINDS: readonly string[] = ["show", "case", "card"] satisfies PreviewKind[];

/**
 * The picture a link shows in messages. Everybody may have it: it holds nothing that the page does not. What is closed, taken down or
 * unknown, and what is asked for while the server has enough to draw, gets the site's own picture instead, and nobody keeps that answer.
 */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string; file: string }> }): Promise<Response> {
  const { kind, file } = await params;
  const id = /^([1-9]\d{0,14})\.png$/.exec(file)?.[1];
  const picture = id && KINDS.includes(kind) ? linkPicture(kind as PreviewKind, Number(id)) : null;
  if (!picture) return new Response(null, { status: 302, headers: { Location: "/og.png", "Cache-Control": "no-store" } });
  const headers = { ETag: `"${picture.tag}"`, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" };
  if (request.headers.get("if-none-match")?.includes(picture.tag)) return new Response(null, { status: 304, headers });
  return new Response(picture.png, { headers: { ...headers, "Content-Type": "image/png", "Content-Disposition": "inline" } });
}
