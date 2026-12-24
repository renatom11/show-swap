import { ourAnswer } from "@/components/answer";
import type { Say } from "@/lib/casephoto/spot";

/** "Not for sale" or "Come and look". Not kept on the phone: they see at once whether whoever waits has been told. */
export async function answerSpotTap(base: string, who: number, spot: number, say: Say): Promise<{ ok: true } | { error: string }> {
  const r = await fetch(`${base}/live`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who, spot, say }) });
  const told = await ourAnswer<{ ok: true } | { error: string }>(r, "ok" as never);
  if (!told) throw new Error("not ours");
  return told;
}
