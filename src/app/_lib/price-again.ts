"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { cardMarket, getCard, getCaseEntry } from "@/lib/data";
import { refreshPrices } from "@/lib/pricing";
import { formatPrice } from "@/components/format";
import { toId, type FormState } from "../cards/_lib/options";

/**
 * "Try again" on a card that no price site has answered about. Opening the page asks them too, so this is for everybody who can open it.
 * A site that failed is asked about a card once a minute at most.
 */
export async function tryPriceAgain(cardId: number, showCardId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  const user = await getCurrentUser(), own = getCard(toId(cardId) ?? 0);
  const card = own && user && own.owner_id === user.id ? own : getCaseEntry(toId(showCardId) ?? 0);
  if (!card) return { error: "We could not find this card." };
  if (!cardMarket(card).silent.length) { revalidatePath("/", "layout"); return {}; }
  try {
    await refreshPrices([card.id], { retry: true });
  } catch (e) {
    console.error("market value refresh failed", e);
  }
  const { quotes, silent } = cardMarket(card);
  if (!quotes.length && silent.length) return { error: "Still no answer. Wait a minute and try again, or look it up below." };
  revalidatePath("/", "layout");
  return { said: quotes.length ? `Market value ${formatPrice(quotes[0].cents)}` : "They have no price for this card" };
}
