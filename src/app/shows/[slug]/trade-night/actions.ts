"use server";
// Trade night. Every rule is in src/lib/data/trade-night.ts; here is only who asks, and for what.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  arriveAtNight, blockTablemate, bringCards, cancelNight, cardGoneTonight, chairIsEmpty, changeMeTonight, getShow, joinNight, keepSeat, leaveNight, otherTable, removeFromNight, runNight, setNight,
  setWantPaused, sitAlone, sitWithFriend, type NightMove,
} from "@/lib/data";
import { parseTime } from "@/lib/hours";
import { toId, toIds, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

async function run(work: (userId: number) => string | void, form?: FormData): Promise<FormState> {
  const values = form && typedValues(form);
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values };
  let message: string | void;
  try {
    message = work(user.id);
  } catch (e) {
    // The page shows what changed meanwhile, next to the reason.
    revalidatePath("/shows/[slug]/trade-night", "layout");
    return { error: failure(e).message, values };
  }
  revalidatePath("/", "layout");
  return message ? { message } : {};
}
const me = (form: FormData) => ({ name: str(form.get("name"), 200), on_screen: form.get("on_screen") === "1", guests: Number(str(form.get("guests"), 3)) || 0 });
const id = (n: unknown) => toId(n) ?? 0;

export async function joinAction(showId: number, code: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run((u) => joinNight(u, id(showId), { ...me(form), with: String(code ?? "").slice(0, 12) }), form);
}
export async function changeAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((u) => { changeMeTonight(u, id(showId), me(form)); return "Saved."; }, form);
}
export async function friendAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((u) => sitWithFriend(u, id(showId), str(form.get("code"), 12)), form);
}

export type SeatMove = "here" | "leave" | "keep" | "unkeep" | "other" | "alone";
export async function seatAction(showId: number, move: SeatMove): Promise<FormState> {
  const show = id(showId);
  return run((u) => {
    if (move === "here") arriveAtNight(u, show);
    else if (move === "leave") leaveNight(u, show);
    else if (move === "keep" || move === "unkeep") keepSeat(u, show, move === "keep");
    else if (move === "other") otherTable(u, show);
    else if (move === "alone") sitAlone(u, show);
  });
}
export async function emptyAction(showId: number, personId: number): Promise<FormState> {
  return run((u) => { chairIsEmpty(u, id(showId), id(personId)); return "Noted. Their phone asks whether they are still here."; });
}
export async function blockMateAction(personId: number): Promise<FormState> {
  return run((u) => { blockTablemate(u, id(personId)); return "Blocked. They are not told."; });
}
export async function goneAction(showId: number, cardId: number): Promise<FormState> {
  return run((u) => cardGoneTonight(u, id(showId), id(cardId)));
}
export async function foundAction(wantId: number): Promise<FormState> {
  return run((u) => { setWantPaused(u, id(wantId), true); });
}

export async function binderAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const show = getShow(id(showId));
  const out = await run((u) => bringCards(u, id(showId), toIds(form.getAll("card"))));
  if (out.error || !show) return out;
  redirect(`/shows/${show.slug}/trade-night`);
}

// ---- the organizer

const MOVES: readonly NightMove[] = ["start", "pause", "carry_on", "one_more", "end"];
export async function runAction(showId: number, move: NightMove): Promise<FormState> {
  return MOVES.includes(move) ? run((u) => runNight(u, id(showId), move)) : { error: "Choose what to do" };
}
export async function removeAction(showId: number, personId: number): Promise<FormState> {
  return run((u) => { removeFromNight(u, id(showId), id(personId)); });
}
export async function setUpAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const show = getShow(id(showId));
  const time = (name: string) => parseTime(str(form.get(name), 8)) ?? -1;
  const out = await run((u) => setNight(u, id(showId), {
    day_no: Number(str(form.get("day"), 4) || 0), starts: time("starts"), ends: time("ends"), place: str(form.get("place"), 200), tables: Number(str(form.get("tables"), 6)), seats: Number(str(form.get("seats"), 6)),
  }), form);
  if (out.error || !show) return out;
  redirect(`/shows/${show.slug}/trade-night`);
}
export async function cancelAction(showId: number): Promise<FormState> {
  const show = getShow(id(showId));
  const out = await run((u) => cancelNight(u, id(showId)));
  if (out.error || !show) return out;
  redirect(`/shows/${show.slug}`);
}
