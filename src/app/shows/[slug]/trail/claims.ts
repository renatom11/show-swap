// Stamps waiting for their owner to sign in: the signed claims from claimWithCode, kept in the visitor's own browser.
// The cookie cannot be read by scripts and is not in any link, so a claim cannot be passed on the way a link can.
import { cookies } from "next/headers";
import { CLAIM_MS, MAX_CLAIMS, readClaim } from "@/lib/data";

const COOKIE = "showswap_stamps";

/** Good claims only. Safe in server components. */
export async function waitingClaims(): Promise<string[]> {
  const raw = (await cookies()).get(COOKIE)?.value ?? "";
  return raw.split("~").slice(0, MAX_CLAIMS).filter((c) => readClaim(c));
}

/** Server action / route handler only. The newest scan of a card replaces the one before. */
export async function keepClaim(claim: string): Promise<void> {
  const card = (c: string) => c.split("-")[0];
  const all = [...(await waitingClaims()).filter((c) => card(c) !== card(claim)), claim].slice(-MAX_CLAIMS);
  (await cookies()).set(COOKIE, all.join("~"), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: CLAIM_MS / 1000,
  });
}

/** Server action / route handler only. */
export async function dropClaims(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
