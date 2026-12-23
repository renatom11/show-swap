"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { refreshPricesLater } from "@/app/_lib/prices";
import { getCurrentUser } from "@/lib/auth";
import {
  claimDeal, finishWants, getCaseEntry, giveBack, handoverDesk, haveItAgain, holdByCode, readHandover, redeemHolds, setNamedInPassports, takeBack, takeByCode,
} from "@/lib/data";
import { toId, type ActionResult, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure, str } from "../cards/_lib/server";
import { dropHolds, keepHold, waitingHolds } from "./holds";

const everywhere = () => revalidatePath("/", "layout");

/** The code typed off the vendor's screen: on to the page the QR code opens. */
export async function typeHandoverAction(_prev: FormState, form: FormData): Promise<FormState> {
  const typed = str(form.get("code"), 20);
  const values = { code: typed };
  if (!typed) return { error: "Type the code on the vendor’s screen", values };
  const user = await getCurrentUser();
  let code: string;
  try {
    const r = readHandover(typed, { userId: user?.id ?? null, holds: (await waitingHolds()).map((h) => h.hold) });
    if (!r.ok) return { error: r.message, values };
    code = r.offer.code;
  } catch (e) {
    return { error: failure(e).message, values };
  }
  redirect(`/handover/${code}`);
}

/** The one tap. Signed in: it is in their cards. Signed out: it is kept for this browser. */
export async function takeCardAction(code: string, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  const holds = (await waitingHolds()).map((h) => h.hold);
  let to: string;
  try {
    if (user) {
      const r = takeByCode(user.id, String(code), new Date(), holds);
      if (!r.ok) return { error: r.message };
      refreshPricesLater([r.card_id]);
      to = `/cards/${r.card_id}/arrived`;
    } else {
      const r = holdByCode(String(code), holds);
      if (!r.ok) return { error: r.message };
      await keepHold(r.hold);
      to = `/handover/${encodeURIComponent(String(code))}`;
    }
    everywhere();
  } catch (e) {
    return { error: failure(e).message };
  }
  redirect(to);
}

/** Called by the page once somebody has signed in: whatever this browser was keeping moves into their cards. */
export async function keepCardsAction(): Promise<number[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const holds = (await waitingHolds()).map((h) => h.hold);
  await dropHolds();
  const ids = redeemHolds(user.id, holds);
  if (ids.length) {
    refreshPricesLater(ids);
    everywhere();
  }
  return ids;
}

/** "Add Gengar to my cards", from a finished reservation, trade or loop. */
export async function claimDealAction(deal: string, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let id: number;
  try {
    id = claimDeal(user.id, String(deal)).card_id;
  } catch (e) {
    return { error: failure(e).message };
  }
  refreshPricesLater([id]);
  everywhere();
  redirect(`/cards/${id}/arrived`);
}

export async function finishWantsAction(cardId: number, wantIds: number[], _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    finishWants(user.id, toId(cardId) ?? 0, Array.isArray(wantIds) ? wantIds.map(Number) : []);
  } catch (e) {
    return { error: failure(e).message };
  }
  everywhere();
  redirect(`/cards/${toId(cardId)}/arrived?found=1`);
}

export async function giveBackAction(cardId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    giveBack(user.id, toId(cardId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  everywhere();
  redirect("/cards");
}

/** Vendor: `op` "back" takes it out of the wrong hands, "again" says the card itself is back with them. */
export async function undoHandoverAction(handoverId: number, op: "back" | "again", _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const r = await undo(handoverId, op);
  return r.ok ? { message: r.message } : { error: r.message };
}
/** The same for the import page, which is one client component. */
export async function haveItAgainAction(handoverId: number): Promise<ActionResult> {
  return undo(handoverId, "again");
}
async function undo(handoverId: number, op: "back" | "again"): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    const id = toId(handoverId) ?? 0;
    let message = "It is yours again.";
    if (op === "back") takeBack(user.id, id);
    else message = haveItAgain(user.id, id).card_id === null ? "Noted. Import the file once more and it is back in your cards." : "It is back in your cards.";
    everywhere();
    return { ok: true, message };
  } catch (e) {
    return failure(e);
  }
}

/** Vendor: drop whatever is waiting on this card and show a new code. */
export async function newHandoverCodeAction(showCardId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const id = toId(showCardId) ?? 0;
  try {
    handoverDesk(user.id, id, new Date(), true);
  } catch (e) {
    return { error: failure(e).message };
  }
  if (getCaseEntry(id)) everywhere();
  return {};
}

export async function nameInPassportsAction(named: boolean, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  setNamedInPassports(user.id, named === true);
  everywhere();
  return {};
}
