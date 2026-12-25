"use server";
// What the organizer can do about the tables of their own show (src/lib/data/organizer.ts asks whose it is, every time).
import { revalidatePath } from "next/cache";
import { plural } from "@/components/format";
import { getCurrentUser } from "@/lib/auth";
import { TakenError, changeLine, deletePaper, fixBooth, freeTable, letBack, markNotHere, noteToVendors, savePaper, sayWhoLineIs, swapBooths, takeBackNotHere, takeLastPaper, takeOff } from "@/lib/data";
import { toId, type FormState } from "../../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../../cards/_lib/server";

async function run(form: FormData, work: (me: number) => string): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let message: string;
  try {
    message = work(user.id);
  } catch (e) {
    const swap = e instanceof TakenError ? e.swap : undefined;
    return { error: failure(e).message, values: typedValues(form), ...(swap && { way: { op: `swap ${swap.id} ${swap.booth}`, label: "Swap the two", note: swap.note } }) };
  }
  revalidatePath("/shows", "layout");
  revalidatePath("/my-shows", "layout");
  return { message };
}

/** `seen`: the number this page showed. With op "swap 12 C15", the way out that TakenError offers: they change places with table 12, which was at C15. */
export async function fixBoothAction(tableId: number, seen: string, _prev: FormState, form: FormData): Promise<FormState> {
  const swap = /^swap (\d{1,15}) (.{1,60})$/.exec(str(form.get("op"), 90));
  if (swap) return run(form, (me) => (swapBooths(me, toId(tableId) ?? 0, toId(swap[1]) ?? 0, [String(seen).slice(0, 60), swap[2]]), "Swapped. Both vendors have been told."));
  return run(form, (me) => (fixBooth(me, toId(tableId) ?? 0, str(form.get("booth"), 60), String(seen).slice(0, 60)), "Changed everywhere. The vendor has been told."));
}
export async function notHereAction(tableId: number, here: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => {
    if (here) return takeBackNotHere(me, toId(tableId) ?? 0), "Visitors see them at the table again.";
    return markNotHere(me, toId(tableId) ?? 0), "Visitors read “Not at the table today”. The vendor has been told.";
  });
}
export async function offShowAction(tableId: number, back: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => {
    if (back) return letBack(me, toId(tableId) ?? 0), "Their table is back. The vendor has been told.";
    return takeOff(me, toId(tableId) ?? 0), "Off your show. The vendor has been told.";
  });
}
/** Somebody else may join with the name and the number of a table that was taken off. The table stays off. */
export async function freeTableAction(showId: number, stopId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => (freeTable(me, toId(showId) ?? 0, toId(stopId) ?? 0), "Free. Somebody else can join with that name and number now."));
}
export async function noteAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => {
    const n = noteToVendors(me, toId(showId) ?? 0, str(form.get("note"), 1000));
    return n ? `It is in the alerts of ${plural(n, "vendor")}.` : "Saved, but no vendor of this show gets these notes.";
  });
}
/** Their own list of who has which table. */
export async function paperAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const list = str(form.get("list"), 50_000);
  const done = await run(form, (me) => `${plural(savePaper(me, toId(showId) ?? 0, list), "line")} saved. Only you see them.`);
  // All of what was pasted comes back with an error: typedValues() would cut a long list short.
  return done.error ? { ...done, values: { list } } : done;
}
/** One line of it, as it stood on their screen: changed, taken out, or said to be a vendor who has joined. */
export async function lineAction(showId: number, booth: string, name: string, _prev: FormState, form: FormData): Promise<FormState> {
  const seen = { booth: String(booth).slice(0, 200), name: String(name).slice(0, 200) }, op = str(form.get("op"), 30), show = toId(showId) ?? 0, is = /^is (\d{1,15})$/.exec(op);
  const done = await run(form, (me) => {
    if (is) return sayWhoLineIs(me, show, seen, Number(is[1])), Number(is[1]) ? "Then they count as joined." : "Then they do not count for this line.";
    if (op === "remove") return changeLine(me, show, seen, null), "Line removed. Nobody’s table changed.";
    return changeLine(me, show, seen, { booth: str(form.get("booth"), 200), name: str(form.get("name"), 400) }), "Line saved. Every other line is as it was.";
  });
  return done.error ? done : { ...done, at: "paper-count" };
}
export async function lastPaperAction(showId: number, yes: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => { const n = takeLastPaper(me, toId(showId) ?? 0, yes === true); return n ? `${plural(n, "line")} saved. Only you see them.` : "Then not. You can paste a new list any time."; });
}
export async function dropPaperAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => (deletePaper(me, toId(showId) ?? 0), "Your list is deleted."));
}
