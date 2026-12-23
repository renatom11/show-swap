// The site's own address, for links that leave the site (a QR code on paper). Everywhere else use relative links.

const HOST = /^(?=.{1,253}(?::|$))[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/i;
const LOCAL = /^(?:localhost|[^.:]+\.localhost|127(?:\.\d{1,3}){3})(?::\d+)?$/i;

export function isLocalHost(host: string): boolean {
  return LOCAL.test(host);
}

/**
 * "https://showswap.example" for the current request, or null when it cannot be told safely.
 * SHOWSWAP_ORIGIN wins when it is set (use it behind a proxy that rewrites Host). Otherwise the Host header is used if it
 * is a plain host name; X-Forwarded-Host is ignored because a visitor can send any value in it.
 */
export function siteOrigin(headers: Pick<Headers, "get">, configured = process.env.SHOWSWAP_ORIGIN): string | null {
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Fall through to the request.
    }
  }
  const host = headers.get("host")?.trim().toLowerCase() ?? "";
  if (!HOST.test(host)) return null;
  const said = headers.get("x-forwarded-proto")?.split(",")[0].trim().toLowerCase();
  const scheme = said === "https" || said === "http" ? said : isLocalHost(host) ? "http" : "https";
  try {
    return new URL(`${scheme}://${host}`).origin;
  } catch {
    return null;
  }
}

/**
 * Did a page of this site send this request? Browsers say so in Sec-Fetch-Site, and those that do not (older ones, and any
 * on plain http) name the page's origin on every POST. A request with neither is not from a page. It stops other sites
 * from using a visitor's browser; a script can write any header it likes.
 */
export function sameOrigin(headers: Pick<Headers, "get">, configured = process.env.SHOWSWAP_ORIGIN): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const from = headers.get("origin");
  if (!from) return false;
  if (from === siteOrigin(headers, configured)) return true;
  try {
    return new URL(from).host === headers.get("host")?.trim().toLowerCase();
  } catch {
    return false; // "null": a sandboxed frame or a file
  }
}
