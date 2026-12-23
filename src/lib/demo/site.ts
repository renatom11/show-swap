/** True on the shared demo on Cloudflare (SHOWSWAP_DEMO in wrangler.jsonc): shows the demo notice, keeps search engines out. */
export function isDemoSite(): boolean {
  return process.env.SHOWSWAP_DEMO === "1";
}
