"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LoopGoneError, cardOut, legAgain, wrongCard, acceptLoop, answerEnded, finishLoop, getShow, joinLoop, leaveLoop, passOnLoop, saveLoopOffers, setLoopsPaused, type LoopView } from "@/lib/data";
import { toId, toIds, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str } from "../../../cards/_lib/server";

const ANSWERS: Record<string, (userId: number, loopId: number) => LoopView> = { yes: acceptLoop, no: leaveLoop, done: finishLoop,
  did: (me, id) => answerEnded(me, id, "yes"), did_not: (me, id) => answerEnded(me, id, "no"), back: (me, id) => answerEnded(me, id, "back"),
  ...Object.fromEntries((["they_have", "have_it", "have_not", "got_back"] as const).map((op) => [op, (me: number, id: number) => cardOut(me, id, op)])),
  ...Object.fromEntries((["wrong", "wrong_yes", "wrong_no", "settled"] as const).map((op) => [op, (me: number, id: number) => wrongCard(me, id, op)])),
  ...Object.fromEntries((["have_again", "not_again", "claim_off"] as const).map((op) => [op, (me: number, id: number) => legAgain(me, id, op)])) };

/** Yes, no and done, for a suggestion (`key`) or a loop that is under way (`id`). The data layer checks who may do what. */
export async function loopAction(showId: number, loop: { id: number | null; key: string }, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const op = str(form.get("op"), 10);
  const show = toId(showId) ?? 0;
  let out: FormState = {};
  let gone = false;
  try {
    const id = toId(loop?.id);
    let after: LoopView | null = null;
    if (id) {
      if (!Object.hasOwn(ANSWERS, op)) return { error: "Choose what to do with this trade" };
      after = ANSWERS[op](user.id, id);
      gone = after.status === "off" && op !== "no" && !after.record && !after.outAnswers.length;
    } else if (op === "yes") after = joinLoop(user.id, show, String(loop?.key ?? ""));
    else if (op === "no") passOnLoop(user.id, show, String(loop?.key ?? ""));
    else return { error: "Choose what to do with this trade" };
    // The trade may have moved to another part of the page: they land at its head, where it says how it stands.
    if (after?.record || (after && /^wrong|^settled|_again$|^claim/.test(op)) || (after?.outAnswers.length && op !== "no")) out = { at: `loop-${after.id}`, said: "Written down." };
    else if (after && op !== "no" && after.status !== "off") out = { at: `loop-${after.id}`, said: after.status === "done" ? "Trade done." : op === "done" ? "You say you swapped." : after.status === "agreed" ? "Everyone is in." : `${after.yes} of ${after.people.length} have said yes.` };
  } catch (e) {
    out = { error: failure(e).message };
    gone = !loop?.id && op === "yes" && e instanceof LoopGoneError;
  }
  // Also after a refusal: the page then shows what changed. Holds show on the case and card pages too.
  revalidatePath("/", "layout");
  // The loop is off the page by then, and an answer inside it would go with it.
  if (gone) redirect(`/shows/${getShow(show)?.slug ?? ""}/loops?gone=1`);
  return out;
}

/** "I'd trade these at this show": the whole selection. */
export async function saveOffersAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  try {
    saveLoopOffers(user.id, show.id, toIds(form.getAll("card")));
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/", "layout");
  redirect(`/shows/${show.slug}/loops`);
}

/** Vendors: take part at this show, or not. */
export async function pauseLoopsAction(showId: number, paused: boolean, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    setLoopsPaused(user.id, toId(showId) ?? 0, paused === true);
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/", "layout");
  return {};
}
