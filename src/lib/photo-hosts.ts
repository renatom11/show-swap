// Whose card photos load by themselves. An imported file can name any address, and whoever runs that server would see the
// address of everybody who scrolls past the card, and could change the picture later. So only the apps people import from and
// the sources of market values are trusted; a photo from anywhere else is a link (PhotoLink) that somebody chooses to open.
// No imports in here: next.config.ts reads it too, for the Content-Security-Policy.

/** Domains of those companies. A host counts when it is one of these or under it. */
export const PHOTO_DOMAINS = [
  "getcollectr.com", "alt.xyz", "cardladder.com", "rarecandy.com", // imports
  "tcgplayer.com", "ebayimg.com", "tcgdex.net", // market values and set lists
] as const;

function parsed(url: string): URL | null {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

/** The address to load a card's photo from, always https, or null when it must not load by itself. */
export function photoSrc(url: string): string | null {
  // Part of the page already: no request to anybody.
  if (/^data:image\//i.test(url)) return url;
  const u = parsed(url);
  if (!u || u.port || !PHOTO_DOMAINS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`))) return null;
  u.protocol = "https:";
  return u.href;
}

/** For a photo that does not load by itself: where it is, to offer as a link. */
export function photoElsewhere(url: string): { href: string; host: string } | null {
  if (photoSrc(url)) return null;
  const u = parsed(url);
  return u && { href: u.href, host: u.hostname.replace(/^www\./, "") };
}

/**
 * The site's Content-Security-Policy. Everything comes from the site itself, but for those photos.
 * - Inline scripts are allowed because Next writes its page data as inline scripts. Telling those apart needs a nonce, and a
 *   nonce needs a proxy.ts, which the Cloudflare adapter calls experimental and unsupported (see README.md). Scripts from any
 *   other host are still refused, and so is sending data anywhere else.
 * - Inline styles: style attributes are used all over (card faces, maps, QR codes).
 * - blob: pictures are photos somebody just took, shown before they are sent.
 */
export function contentSecurityPolicy(dev = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${PHOTO_DOMAINS.flatMap((d) => [`https://${d}`, `https://*.${d}`]).join(" ")}`,
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
