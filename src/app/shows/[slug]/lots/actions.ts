"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { tapId } from "@/lib/tap";
import {
  addToLot, answerSplit, answerSwap, breakUpLot, claimShare, holdLot, leaveSplit, letGroupGo, makeLot, once, offerSwap, passLotCard, renameLot, seekSplit, sellLot, setMeeting, stopSeeking, takeBackSwap, takeFromLot,
} from "@/lib/data";
import { plural } from "@/components/format";
import { toId, toIds, type ActionResult, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

/** Signed in, tried, and every page that shows a lot, a hold or a walk drawn again: also after a refusal, which means something moved. */
async function run(work: (userId: number) => string | void, form?: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, ...(form && { values: typedValues(form) }) };
  let out: FormState = {};
  try {
    const message = work(user.id);
    if (message) out = { message };
  } catch (e) {
    out = { error: failure(e).message, ...(form && { values: typedValues(form) }) };
  }
  revalidatePath("/", "layout");
  return out;
}
const id = (v: unknown) => toId(v) ?? 0;

/** From the vendor's case: the ticked cards become a lot, or join one that stands. */
export async function makeLotAction(showId: number, showCardIds: number[], input: { name: string; note: string; lotId: number }): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const ids = toIds(Array.isArray(showCardIds) ? showCardIds : []);
  try {
    if (id(input?.lotId)) addToLot(user.id, id(input.lotId), ids);
    else once(user.id, await tapId(), () => { makeLot(user.id, id(showId), { name: String(input?.name ?? "").slice(0, 200), note: String(input?.note ?? "").slice(0, 500), showCardIds: ids }); });
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: `${plural(ids.length, "card")} ${ids.length === 1 ? "goes" : "go"} together now. ShowSwap looks for people who would split them.` };
}

/** "I'd take these, find me someone for the rest", and taking that back. */
export async function seekAction(lotId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((user) => {
    if (form.get("op") === "stop") { stopSeeking(user, id(lotId)); return "You are not looking for anybody any more."; }
    return seekSplit(user, id(lotId), toIds(form.getAll("card")))
      ? undefined
      : "Noted. You get an alert when somebody turns up who wants the rest.";
  }, form);
}

/** Everything a person in a group does. The data layer checks who may do what, and whether it still can be done. */
export async function splitAction(splitId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const split = id(splitId);
  return run((user) => {
    switch (str(form.get("op"), 12)) {
      case "yes": answerSplit(user, split, true); return;
      case "no": leaveSplit(user, split); return;
      case "take": passLotCard(user, split, id(form.get("card")), user); return;
      case "move": {
        // "give:<person>", "give:0" for back with the unclaimed ones, or "swap:<card>".
        const [kind, what] = str(form.get("to"), 40).split(":");
        const card = id(form.get("card"));
        if (kind === "give") { passLotCard(user, split, card, toId(what) ?? null); return; }
        if (kind === "swap") { offerSwap(user, split, card, id(what)); return "Asked. The cards change places when they say yes."; }
        return;
      }
      case "swap-yes":
      case "swap-no":
        answerSwap(user, split, { from: id(form.get("from")), give: id(form.get("give")), get: id(form.get("get")) }, form.get("op") === "swap-yes");
        return;
      case "swap-back": takeBackSwap(user, split); return;
      case "time": setMeeting(user, split, str(form.get("when"), 20)); return "The new time is set. Everybody has been told.";
      case "claim": claimShare(user, split); return;
    }
  }, form);
}

/** Everything the vendor does with a lot that stands. */
export async function lotAction(lotId: number, splitId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const lot = id(lotId);
  return run((user) => {
    switch (str(form.get("op"), 12)) {
      case "hold": holdLot(user, id(splitId)); return;
      case "let-go": letGroupGo(user, id(splitId)); return;
      case "sold-group": sellLot(user, lot, { splitId: id(splitId) }); return;
      case "sold-other": sellLot(user, lot, "other"); return;
      case "break-up": breakUpLot(user, lot); return;
      case "take-out": takeFromLot(user, lot, toIds(form.getAll("card"))); return;
      case "rename": renameLot(user, lot, { name: str(form.get("name"), 200), note: str(form.get("note"), 500) }); return "Saved.";
    }
  }, form);
}
