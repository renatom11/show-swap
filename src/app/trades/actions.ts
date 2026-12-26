"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { refreshPricesLater } from "@/app/_lib/prices";
import { errorMessage, formText, parseId } from "@/app/reservations/_lib/forms";
import { requireUser, safeNext } from "@/lib/auth";
import {
  answerHave, answerWrong, backOff, bothBack, haveAgain, haveOwn, givenBack, gotBack, notTheCard, theyHave, wrongSettled, acceptTrade, addFromLine, answerSwapped, cancelTrade, completeTrade, counterTrade, declineTrade, getTrade, once, proposeTrade, saySwapped, stillMine, tradeHappened, tradeStands, withdrawTrade, type TradeView,
} from "@/lib/data";
import { tapId } from "@/lib/tap";

export interface TradeActionState { error?: string; said?: string; /** Where to go on: the trade, when it now says what to do. */ at?: string }
const SAID: Record<string, string> = { wrong: "Written down. The page says what to do now.", wrong_yes: "Written down: it was another card.", wrong_no: "Written down: it was the right card.", settled: "Written down: it is settled.", gave_back: "Written down: you say that you gave it back. They are asked now.", both_back: "Written down: you say that you both have your own again. They are asked now.", have_again: "Written down: you have it again.", not_again: "Written down. The page says what to do now.", claim_off: "Taken back.", have_own: "Written down: you have it again.", they_have: "Written down. The page says what to do now.", have_it: "Written down: you have it.", have_not: "Written down: you do not have it.", got_back: "Written down: you have it back.", accept: "Trade agreed.", decline: "You said no to the trade.", withdraw: "You took the trade back.", cancel: "The trade is stopped.", complete: "Marked as traded.", did: "Written down: you swapped the cards.", did_not: "Written down: you did not swap.", back: "Taken back. You both say now that you did not swap.", stands: "Written down: you say that you did swap.", swapped: "Now ask them to tap “Yes, we swapped” on their own phone.", unsay: "Taken back. The trade is as you agreed it.", not_yet: "Written down. The trade is as you agreed it." };

const ANSWERS: Record<string, (userId: number, tradeId: number) => TradeView> = {
  accept: acceptTrade, decline: declineTrade, withdraw: withdrawTrade, cancel: cancelTrade, complete: completeTrade,
  did: (me, id) => tradeHappened(me, id, true), did_not: (me, id) => tradeHappened(me, id, false), stands: tradeStands, back: stillMine,
  swapped: (me, id) => saySwapped(me, id, true), unsay: (me, id) => saySwapped(me, id, false), not_yet: (me, id) => answerSwapped(me, id, false),
  they_have: theyHave, have_it: (me, id) => answerHave(me, id, true), have_not: (me, id) => answerHave(me, id, false), got_back: gotBack,
  wrong: notTheCard, wrong_yes: (me, id) => answerWrong(me, id, true), wrong_no: (me, id) => answerWrong(me, id, false), settled: wrongSettled, gave_back: givenBack, both_back: bothBack, have_again: (me, id) => haveAgain(me, id, true), not_again: (me, id) => haveAgain(me, id, false), claim_off: backOff, have_own: haveOwn,
};

/** One form, several buttons: `op` says which was pressed. The data layer checks who may do what. */
export async function answerTrade(_prev: TradeActionState, formData: FormData): Promise<TradeActionState> {
  const user = await requireUser("/trades");
  const id = parseId(formData.get("tradeId"));
  if (id === null) return { error: "Trade not found" };
  const op = String(formData.get("op"));
  if (!Object.hasOwn(ANSWERS, op)) return { error: "Choose what to do with this trade" };
  let error: string | undefined, at: string | undefined;
  const tap = await tapId();
  try {
    once(user.id, tap, () => { ANSWERS[op](user.id, id); });
    const t = getTrade(user.id, id);
    if (t.split || t.out.standing || t.wrong.standing) at = `trade-${id}`;
  } catch (err) {
    error = errorMessage(err);
  }
  // Also after a refusal: the page then shows what changed in the meantime. Holds show on the case and card pages too.
  revalidatePath("/", "layout");
  return error ? { error } : { said: SAID[op], ...(at && { at }) };
}

/** `card`: the one that was made, to be picked at once. */
export interface AddedCard { error?: string; said?: string; card?: number }
/** A line is enough for a card they want to give: it is read like a line typed at the table. The page stays, with what was picked and written. */
export async function addTradeCard(_prev: AddedCard, formData: FormData): Promise<AddedCard> {
  const user = await requireUser("/trades"), text = formText(formData, "card").slice(0, 200), tap = await tapId();
  if (!text) return { error: "Write the name of your card first" };
  try {
    const card = once(user.id, tap, () => addFromLine(user.id, parseId(formData.get("show")) ?? 0, text, "for_trade").id);
    refreshPricesLater([card], true);
    revalidatePath("/", "layout");
    return { card, said: "Added to My cards, and picked for this trade." };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

/** Sends a new proposal, or a counter-offer when `counter` is set, and goes to the conversation. */
export async function sendTrade(_prev: TradeActionState, formData: FormData): Promise<TradeActionState> {
  const user = await requireUser("/trades");
  const ids = (name: string) => formData.getAll(name).map((v) => parseId(v)).filter((n) => n !== null);
  const [give, get] = [ids("give"), ids("get")];
  const note = formText(formData, "note");
  let trade: TradeView;
  const tap = await tapId();
  const tableId = parseId(formData.get("table"));
  const asVendor = formData.get("vendor") === "1";
  try {
    const counter = parseId(formData.get("counter"));
    if (counter !== null) {
      const iAmVendor = getTrade(user.id, counter).i_am_vendor;
      trade = getTrade(user.id, once(user.id, tap, () => counterTrade(user.id, counter, { note, attendeeCards: iAmVendor ? get : give, vendorCards: iAmVendor ? give : get }).id));
    } else {
      trade = getTrade(user.id, once(user.id, tap, () => proposeTrade(user.id, {
        note, attendeeCards: asVendor ? get : give, vendorCards: asVendor ? give : get, threadId: parseId(formData.get("thread")), tableId, asVendor,
      }).id));
    }
  } catch (err) {
    return { error: errorMessage(err) };
  }
  refreshPricesLater([...trade.give, ...trade.get].flatMap((c) => c.card_id ?? []));
  revalidatePath("/", "layout");
  // Two people at a table go back to the list they are both looking at. It says a proposal is waiting.
  const back = formData.get("back");
  redirect(tableId !== null && typeof back === "string" ? safeNext(back, `/inbox/${trade.thread_id}`) : `/inbox/${trade.thread_id}`);
}
