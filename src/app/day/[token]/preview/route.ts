import { publicDayPicture } from "@/lib/data";

// The picture a chat or a feed shows with a link to somebody's day. It was drawn on their phone and sent along when they made the
// link: scrapers want a JPEG or PNG, and turning an SVG into one on Cloudflare would take a native module, or megabytes of
// WebAssembly and the CPU time of many requests. Read and checked piece by piece on the way in (src/lib/eyes/photo.ts).
const HEADERS = { "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const picture = publicDayPicture((await params).token);
  if (!picture) return new Response("Not found", { status: 404, headers: { ...HEADERS, "Cache-Control": "no-store" } });
  // Minutes, so that a link that is switched off takes its picture along.
  return new Response(picture, { headers: { ...HEADERS, "Content-Type": "image/jpeg", "Content-Disposition": "inline", "Cache-Control": "public, max-age=300", "Cross-Origin-Resource-Policy": "cross-origin" } });
}
