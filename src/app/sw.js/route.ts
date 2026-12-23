// The service worker's script. A route and not a file in public/, so that on Cloudflare too it comes from the Worker: with these
// headers, with the build in it, and with SHOWSWAP_OFFLINE read while running (the kill switch, see src/lib/pocket/worker.ts).
import { offlineEnabled, removalScript, workerScript } from "@/lib/pocket/worker";

export const dynamic = "force-dynamic";

export function GET(): Response {
  // SHOWSWAP_BUILD is written into the code by next.config.ts.
  return new Response(offlineEnabled() ? workerScript(process.env.SHOWSWAP_BUILD ?? "dev") : removalScript(), {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "no-cache, no-store, must-revalidate",
      "content-security-policy": "default-src 'self'; script-src 'self'",
      "x-content-type-options": "nosniff",
    },
  });
}
