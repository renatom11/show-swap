/** True on the shared demo on Cloudflare (SHOWSWAP_DEMO in wrangler.jsonc): shows the demo notice, keeps search engines out. */
export function isDemoSite(): boolean {
  return process.env.SHOWSWAP_DEMO === "1";
}

/** Every account of the demo. */
export const DEMO_EMAIL_DOMAIN = "@showswap.test";

/** The coming show. Its hour before the doors can be looked at ahead of time (./before). */
export const UPCOMING_SLUG = "great-lakes-collectors-expo";

export const MIN_DEMO_PASSWORD = 8;
/** May this DEMO_PASSWORD be used? The one printed in the repository is refused. Without one nobody can sign in to the demo accounts. */
export function usableDemoPassword(secret: string | undefined): secret is string {
  return secret !== undefined && secret.length >= MIN_DEMO_PASSWORD && secret !== "showswap";
}

/** The two demo accounts that visitors are offered. Only the address is ever filled in for them: the password is the owner's to give. */
export const DEMO_DOORS = {
  vendor: { email: `vintage${DEMO_EMAIL_DOMAIN}`, name: "Vintage Vault", who: "a made-up vendor with a table at the show" },
  collector: { email: `fan${DEMO_EMAIL_DOMAIN}`, name: "Casey Collector", who: "a made-up collector with a want list" },
} as const;
export const demoDoor = (as: string) => (isDemoSite() && Object.hasOwn(DEMO_DOORS, as) ? DEMO_DOORS[as as keyof typeof DEMO_DOORS] : undefined);
