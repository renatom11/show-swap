// The document of the big board. Everything that is the same all day is in it: the code to scan, the name of the show, and for whoever sets
// it up the short address to type on a television. On a phone there is only that.
import { encodeQr, qrPath, QUIET_ZONE } from "@/lib/qr";
import type { Show } from "@/lib/types";

const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Without the scheme, as it is typed. */
const plain = (url: string) => url.replace(/^https?:\/\//, "");
function code(url: string, ink: string, quiet: number, label: string): string {
  const m = encodeQr(url), n = m.length + 2 * quiet;
  // qrPath() starts behind its quiet zone.
  return `<svg viewBox="${QUIET_ZONE - quiet} ${QUIET_ZONE - quiet} ${n} ${n}" role="img" aria-label="${safe(label)}" shape-rendering="crispEdges"><path fill="${ink}" d="${qrPath(m)}"/></svg>`;
}
/** The short address of a show's board: src/app/p. */
export const boardPath = (show: Pick<Show, "id">) => `/p/${show.id}`;

const LOGO = `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="5" width="14" height="20" rx="2.6" fill="none" stroke="#f3f8f4" stroke-width="2.4" transform="rotate(-9 11 15)"/><rect x="13" y="7" width="14" height="20" rx="2.6" fill="#ffe23d" transform="rotate(7 20 17)"/></svg>`;

export function boardPage(show: Pick<Show, "id" | "slug" | "name">, origin: string | null, build: string): string {
  const page = `/shows/${show.slug}`, short = `${origin ?? ""}${boardPath(show)}`, v = encodeURIComponent(build), name = safe(show.name);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#12503b">
<title>${name}: the big board</title>
<link rel="icon" href="/icon.svg">
<link rel="preload" href="/board/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/board/board.css?v=${v}">
</head>
<body>
<main id="board" data-build="${safe(build)}" data-from="${page}/board?now">
<div class="stage">
<div id="word"></div>
<div id="head"></div>
<div id="scene"></div>
<div id="foot">${LOGO}<span class="show">${name}</span><span class="hours" id="hours"></span></div>
</div>
<div class="rail">
<div class="clock num" id="clock"></div>
<div class="pair"><div class="back"></div><div class="card">${origin ? `<div class="qr">${code(origin + page, "#171500", 0, `The page of ${show.name}`)}</div>` : ""}<div class="words"><h2 class="display" id="ask">Is your card here?</h2><p class="say" id="say">Ask the hall: which table has it?</p></div></div></div>
</div>
</main>
<div id="help"><span>On the TV, open <b>${safe(plain(short))}</b></span><button type="button" id="full">Full screen</button><a href="${page}">To the show</a></div>
<div id="phone">
<h1 class="display">The big board</h1>
<p>This page is for a television or a projector: what was just put on the tables of ${name}, and the code that brings people to the show.</p>
<p>On the TV, open</p>
<p class="addr">${safe(plain(short))}</p>
${origin ? `<div class="qr">${code(short, "#14201a", QUIET_ZONE, "The address of the big board")}</div>` : ""}
<a href="${page}">Go to the show</a>
</div>
<script src="/board/board.js?v=${v}"></script>
</body>
</html>`;
}
