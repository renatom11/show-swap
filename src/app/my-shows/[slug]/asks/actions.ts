"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { sameOf } from "@/lib/same-day";
import { LOCATIONS, NotFoundError, ValidationError, answerAsk, cardIdsInCase, getCaseEntry, getShow, sawMissing, saying, setLocation, splitByNotice } from "@/lib/data";
import { refreshPricesLater } from "../../../_lib/prices";
import { oneOf, toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, refused } from "../../../cards/_lib/server";

function refresh() {
  revalidatePath("/my-shows", "layout");
  revalidatePath("/shows", "layout");
}

/**
 * Put one of your cards where the people asking for it can find it. The button pressed says where the card is.
 * The question leaves the list once it is answered, so the page and not the form says what happened.
 */
export async function answerAskAction(showId: number, cardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let target: string;
  try {
    if (sameOf(form)?.do === "there") return { message: "It stays at your other show." };
    const location = oneOf(form.get("location"), LOCATIONS);
    if (!location) throw new ValidationError("Say where the card is");
    const id = toId(cardId) ?? 0;
    const show = getShow(toId(showId) ?? 0);
    const [held] = show && !cardIdsInCase(user.id, show.id).includes(id) ? splitByNotice(user.id, [id]).held : [];
    if (held) sawMissing(user.id, [held.notice.id]);
    // To be read first. That page has the button that puts the card in the case.
    target = held
      ? `/missing/${held.notice.id}?case=${show!.slug}`
      : `/my-shows/${getShow(showId)?.slug}/asks?answered=${id}&told=${saying(sameOf(form), () => answerAsk(user.id, toId(showId) ?? 0, id, location)).told}`;
    refreshPricesLater([id]);
  } catch (e) {
    return refused(e);
  }
  refresh();
  redirect(target);
}

/** From behind the case to where people walking past can see it. */
export async function putOnFloorAction(showCardId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let target: string;
  try {
    const entry = getCaseEntry(toId(showCardId) ?? 0);
    if (!entry) throw new NotFoundError("That card is not in a case");
    setLocation(user.id, entry.show_card_id, "on_floor");
    target = `/my-shows/${getShow(entry.show_id)?.slug}/asks?floor=${entry.id}`;
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  redirect(target);
}
