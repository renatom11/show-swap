// The big board: a show on the television at the entrance (src/lib/data/board.ts says what is on it, and what never is). Public, like the show's
// page: the television is somebody else's machine, and the organizer should not have to sign in on it.
//
// A document of its own and not a page of the site. The browser in a television is years old and understands neither the site's styles nor its
// scripts; this one asks for nothing newer than Chrome 79. It also has no part that a new version of the site takes away while it is open.
//   (nothing)   the document. What moves in it is public/board/board.js
//   ?now        what it asks every 25 seconds
import { boardAnswer, getShowOnly } from "@/lib/data";
import { boardPage } from "@/lib/board/page";
import { siteOrigin } from "@/lib/origin";

type Props = { params: Promise<{ slug: string }> };

export async function GET(request: Request, { params }: Props): Promise<Response> {
  const { slug } = await params;
  if (new URL(request.url).searchParams.has("now")) {
    const json = boardAnswer(slug);
    return new Response(json ?? "{}", { status: json ? 200 : 404, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  const show = getShowOnly(slug);
  if (!show) return new Response(null, { status: 307, headers: { location: "/shows" } });
  return new Response(boardPage(show, siteOrigin(request.headers), process.env.SHOWSWAP_BUILD ?? "dev"), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
