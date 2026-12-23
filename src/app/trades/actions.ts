"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { refreshPricesLater } from "@/app/_lib/prices";
import { errorMessage, formText, parseId } from "@/app/reservations/_lib/forms";
import { requireUser } from "@/lib/auth";
import {
  acceptTrade, cancelTrade, completeTrade, counterTrade, declineTrade, getTrade, proposeTrade, withdrawTrade, type TradeView,
} from "@/lib/data";

export interface TradeActionState { error?: string }

const ANSWERS: Record<string, (userId: number, tradeId: number) => TradeView> = {
  accept: acceptTrade, decline: declineTrade, withdraw: withdrawTrade, cancel: cancelTrade, complete: completeTrade,
};

/** One form, several buttons: `op` says which was pressed. The data layer checks who may do what. */
export async function answerTrade(_prev: TradeActionState, formData: FormData): Promise<TradeActionState> {
  const user = await requireUser("/trades");
  const id = parseId(formData.get("tradeId"));
  if (id === null) return { error: "Trade not found" };
  const op = String(formData.get("op"));
  if (!Object.hasOwn(ANSWERS, op)) return { error: "Choose what to do with this trade" };
  let error: string | undefined;
  try {
    ANSWERS[op](user.id, id);
  } catch (err) {
    error = errorMessage(err);
  }
  // Also after a refusal: the page then shows what changed in the meantime. Holds show on the case and card pages too.
  revalidatePath("/", "layout");
  return error ? { error } : {};
}

/** Sends a new proposal, or a counter-offer when `counter` is set, and goes to the conversation. */
export async function sendTrade(_prev: TradeActionState, formData: FormData): Promise<TradeActionState> {
  const user = await requireUser("/trades");
  const ids = (name: string) => formData.getAll(name).map((v) => parseId(v)).filter((n) => n !== null);
  const [give, get] = [ids("give"), ids("get")];
  const note = formText(formData, "note");
  let trade: TradeView;
  try {
    const counter = parseId(formData.get("counter"));
    if (counter !== null) {
      const iAmVendor = getTrade(user.id, counter).i_am_vendor;
      trade = counterTrade(user.id, counter, { note, attendeeCards: iAmVendor ? get : give, vendorCards: iAmVendor ? give : get });
    } else {
      trade = proposeTrade(user.id, { note, attendeeCards: give, vendorCards: get, threadId: parseId(formData.get("thread")) });
    }
  } catch (err) {
    return { error: errorMessage(err) };
  }
  refreshPricesLater([...trade.give, ...trade.get].flatMap((c) => c.card_id ?? []));
  revalidatePath("/", "layout");
  redirect(`/inbox/${trade.thread_id}`);
}
