"use client";
// "Add Lightning Bolt to my cards", after "I bought it". It needs signal, because the card is made there and then can be traded at once. The purchase
// itself goes along, by the id of its tap: it may still wait on this phone. What was paid is not in here, and nobody hands it over.
export interface AddBuy { b: string; id: number; at: number; want?: number; n?: number }

/** Where it is in My cards now, or why not. */
export async function addBought(who: number, base: string, it: AddBuy): Promise<{ card?: number; error?: string }> {
  try {
    const r = await fetch(`${base}/live`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ who, bought: it.id, say: "add", tap: it.b, want: it.want, n: it.n, ageMs: Math.max(0, Date.now() - it.at) }), signal: AbortSignal.timeout(15_000),
    });
    const a = (await r.json()) as { card?: number; error?: string };
    return a.card || a.error ? a : { error: "That did not work. Try again in a moment." };
  } catch {
    return { error: "This needs signal. Try again in a moment." };
  }
}
