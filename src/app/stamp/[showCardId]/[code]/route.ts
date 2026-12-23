// Where a vendor's QR code points. Whoever opens it with their phone's camera ends up on the exhibit's page: with the stamp
// when they are signed in, or with the stamp waiting for them when they are not. The code itself is dropped from the address.
import { revalidatePath } from "next/cache";
import { toId } from "@/app/cards/_lib/options";
import { keepClaim } from "@/app/shows/[slug]/trail/claims";
import { getCurrentUser } from "@/lib/auth";
import { claimWithCode, getCaseEntry, getShow, stampWithCode } from "@/lib/data";

/** A relative address: the host the server sees is not always the one the visitor typed. */
const go = (to: string) => new Response(null, { status: 303, headers: { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" } });

export async function GET(_request: Request, { params }: { params: Promise<{ showCardId: string; code: string }> }): Promise<Response> {
  const { showCardId, code } = await params;
  const entry = getCaseEntry(toId(showCardId) ?? 0);
  const show = entry && getShow(entry.show_id);
  if (!entry || !show) return go("/shows");
  const page = `/shows/${show.slug}/trail/${entry.show_card_id}`;
  const user = await getCurrentUser();
  if (user) {
    const r = stampWithCode(user.id, { showCardId: entry.show_card_id }, code);
    if (r.ok && r.fresh) revalidatePath(`/shows/${show.slug}`, "layout");
    return go(`${page}?stamp=${r.ok ? (r.fresh ? "new" : "had") : r.why}`);
  }
  const r = claimWithCode({ showCardId: entry.show_card_id }, code);
  if (r.ok) await keepClaim(r.claim);
  return go(`${page}?stamp=${r.ok ? "waiting" : r.why}`);
}
