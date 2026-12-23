// Cards kept for somebody who scanned a handover code before signing in. The key to each is only in their own browser, in a
// cookie that scripts cannot read, so nobody can pick up a card by passing on a link.
import { cookies } from "next/headers";
import { HANDOVER_HOLD_MS, MAX_HOLDS, readHolds } from "@/lib/data";

const COOKIE = "showswap_handover";

/** Safe in server components. */
export async function waitingHolds(): Promise<{ hold: string; title: string; until: string }[]> {
  const raw = (await cookies()).get(COOKIE)?.value ?? "";
  return raw ? readHolds(raw.split("~")) : [];
}
/** Server action only. */
export async function keepHold(hold: string): Promise<void> {
  const all = [...(await waitingHolds()).map((h) => h.hold).filter((h) => h !== hold), hold].slice(-MAX_HOLDS);
  (await cookies()).set(COOKIE, all.join("~"), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: HANDOVER_HOLD_MS / 1000,
  });
}
/** Server action only. */
export async function dropHolds(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
