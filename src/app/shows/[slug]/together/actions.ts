"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import {
  answerHunt, answerMeeting, getShow, goMyself, joinHunt, leaveHunt, replyHunt, setHuntLink, setHuntMeeting, setHuntSolo, shareHuntWants, startHunt, type HuntReply, type MeetSays, type Says, type SharedNumbers,
} from "@/lib/data";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

async function run(showId: number, form: FormData, act: (userId: number, showId: number) => void, message?: string): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  try {
    act(user.id, show.id);
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath(`/shows/${show.slug}`, "layout");
  return { message };
}
const ticked = (form: FormData) => form.getAll("want").slice(0, 200).flatMap((v) => toId(Number(v)) ?? []);

/** The sets left ticked, and of each the numbers left ticked. A long one has no ticks of its own: it is all of them. */
function numbers(form: FormData): SharedNumbers {
  const out: Record<string, string[] | "all"> = {}, whole = new Set(form.getAll("whole").map(String));
  for (const v of form.getAll("set").slice(0, 50)) { const id = toId(Number(v)); if (id) out[id] = whole.has(String(id)) ? "all" : []; }
  for (const v of form.getAll("number").slice(0, 2000)) {
    const [, id, slot] = /^(\d+):(.{1,20})$/.exec(String(v)) ?? [], list = id && out[id];
    if (Array.isArray(list)) list.push(slot);
  }
  return out;
}

/** Start a group, or join the one behind this link. */
export async function joinAction(showId: number, code: string, _prev: FormState, form: FormData): Promise<FormState> {
  const input = { name: str(form.get("name"), 200), wants: ticked(form), sets: numbers(form), leave: form.get("leave") === "1" };
  return run(showId, form, (me, show) => (code ? joinHunt(me, show, String(code), input) : startHunt(me, show, input)));
}
export async function leaveAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, leaveHunt);
}
export async function linkAction(showId: number, on: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me, show) => setHuntLink(me, show, on === true));
}
export async function wantsAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me, show) => shareHuntWants(me, show, ticked(form), undefined, numbers(form)), "Saved");
}
export async function myselfAction(showId: number, showVendorId: number, on: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me, show) => goMyself(me, show, toId(showVendorId) ?? 0, on === true));
}
export async function soloAction(showId: number, on: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me, show) => setHuntSolo(me, show, on === true));
}
export async function meetAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const time = /^(\d{1,2}):(\d{2})/.exec(str(form.get("time"), 10)), soon = /^\d{1,2}$/.exec(str(form.get("when"), 5));
  const off = str(form.get("op"), 10) === "off";
  return run(showId, form, (me, show) => setHuntMeeting(me, show, off ? null : {
    where: str(form.get("where"), 20), booth: str(form.get("booth"), 40), ...(soon ? { in: Number(soon[0]) } : { minute: time ? Number(time[1]) * 60 + Number(time[2]) : -1 }),
  }));
}
/** "On my way", or "Later". `key`: the meeting that stood on their page. */
export async function meetAnswerAction(showId: number, key: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me, show) => answerMeeting(me, show, String(key), str(form.get("says"), 10) as MeetSays));
}
/** "It's here, looks good", for a friend. */
export async function answerAction(showId: number, showCardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const says = str(form.get("says"), 10);
  return run(showId, form, (me, show) => answerHunt(me, show, toId(showCardId) ?? 0, says === "undo" ? null : (says as Says)));
}
/** What whoever wants the card says to that. */
export async function replyAction(showId: number, showCardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me, show) => replyHunt(me, show, toId(showCardId) ?? 0, str(form.get("reply"), 10) as HuntReply));
}
