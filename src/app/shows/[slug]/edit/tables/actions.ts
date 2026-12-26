"use server";
// What the organizer can do about the tables of their own show (src/lib/data/organizer.ts asks whose it is, every time).
import { revalidatePath } from "next/cache";
import { plural } from "@/components/format";
import { getCurrentUser } from "@/lib/auth";
import { AlarmError, LineTakenError, StandsError, TakenError, addLine, changeLine, correctWord, deletePaper, fixBooth, freeTable, letBack, markNotHere, noteToVendors, putLineBack, savePaper, sameVendor, notThem, sayWhoLineIs, swapBooths, takeBackNotHere, takeLastPaper, takeOff, takeWordBack, wordToAll } from "@/lib/data";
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
    if (e instanceof LineTakenError) {
      const both = { op: `both ${e.booth}`, label: `Keep both at ${e.booth}`, note: e.swap ? "" : "They then share that booth on your list." };
      return { error: e.message, values: typedValues(form), way: e.swap ? { op: `swap ${e.swap.with}`, label: "Swap the two", note: e.swap.note, or: both } : both };
    }
    const op = String(form.get("op") ?? "");
    if (e instanceof StandsError) {
      const go = (goes: number) => `${/^sure\b/.test(op) ? "sure " : ""}goes ${goes}`, [one, two] = e.on;
      const off = (w: typeof one) => ({ op: go(w.id), label: `“${w.text.length > 34 ? `${w.text.slice(0, 32).trimEnd()}…` : w.text}” goes`, note: `Written at ${w.time}, stands until ${w.until}.` });
      return { error: e.message, plain: true, values: typedValues(form), way: two ? { ...off(one), or: off(two) } : { op: go(0), label: "Keep both", note: "The new one stands above it.", or: { op: go(one.id), label: "Take its place", note: "The old one is then off every page, and does not come back." } } };
    }
    // What they said about the one that still stands goes along.
    if (e instanceof AlarmError) return { error: e.message, values: typedValues(form), way: { op: ["sure", /goes \d{1,15}$/.exec(op)?.[0]].filter(Boolean).join(" "), label: "Send it now", note: "Raise the alarm first. Then send this too, if it helps." } };
    return { error: failure(e).message, values: typedValues(form), ...(swap && { way: { op: `swap ${swap.id} ${swap.booth}`, label: "Swap the two", note: swap.note } }) };
  }
  revalidatePath("/shows", "layout");
  revalidatePath("/my-shows", "layout");
  return { message };
}

/** `seen`: the number this page showed. With op "swap 12 C15", the way out that TakenError offers: they change places with table 12, which was at C15. */
export async function fixBoothAction(tableId: number, seen: string, _prev: FormState, form: FormData): Promise<FormState> {
  const swap = /^swap (\d{1,15}) (.{1,60})$/.exec(str(form.get("op"), 90));
  const told = (...parts: string[]) => parts.filter(Boolean).join(" ");
  if (swap) return run(form, (me) => told("Swapped. Both vendors have been told.", swapBooths(me, toId(tableId) ?? 0, toId(swap[1]) ?? 0, [String(seen).slice(0, 60), swap[2]])));
  return run(form, (me) => {
    const { same, list, told: people = "" } = fixBooth(me, toId(tableId) ?? 0, str(form.get("booth"), 60), String(seen).slice(0, 60));
    return told(same ? "You and the vendor have the same number." : list ? "Changed on the show. The vendor has been told." : "Changed everywhere. The vendor has been told.", people, list);
  });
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
    const op = String(form.get("op") ?? ""), goes = /goes (\d{1,15})$/.exec(op);
    if (form.get("who") === "all") return `It is on your show’s pages until ${wordToAll(me, toId(showId) ?? 0, str(form.get("note"), 1000), str(form.get("for"), 10), /^sure\b/.test(op), new Date(), goes ? Number(goes[1]) : undefined)}. Not everybody will see it.`;
    const n = noteToVendors(me, toId(showId) ?? 0, str(form.get("note"), 1000));
    return n ? `It is in the alerts of ${plural(n, "vendor")}.` : "Saved, but no vendor of this show gets these notes.";
  });
}
export async function takeWordBackAction(noteId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => (takeWordBack(me, toId(noteId) ?? 0), "It is off every page. A phone without signal can still show it."));
}
/** A wrong one, in new words. It is none of the four of the day. */
export async function correctWordAction(noteId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => `Corrected. It is on your show’s pages until ${correctWord(me, toId(noteId) ?? 0, str(form.get("note"), 1000), form.get("op") === "sure")}. Not everybody will see it.`);
}
/** Their own list of who has which table. */
export async function paperAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const list = str(form.get("list"), 50_000);
  const done = await run(form, (me) => `${plural(savePaper(me, toId(showId) ?? 0, list), "line")} saved. Only you see them.`);
  // All of what was pasted comes back with an error: typedValues() would cut a long list short.
  return done.error ? { ...done, values: { list } } : done;
}
/** One line of it, as it stood on their screen: changed, taken out, put back, or said to be a vendor who has joined. `way` of a line that went puts it back. */
export async function lineAction(showId: number, booth: string, name: string, _prev: FormState, form: FormData): Promise<FormState> {
  const seen = { booth: String(booth).slice(0, 200), name: String(name).slice(0, 200) }, op = String(form.get("op") ?? "").slice(0, 400), show = toId(showId) ?? 0, is = /^is (\d{1,15})$/.exec(op), back = /^back (\d{1,3}) (\d{1,15})(?: (\d{1,15}) ([0-9a-f]{16})?)?$/.exec(op);
  let went = -1;
  const done = await run(form, (me) => {
    if (op === "yes") return sameVendor(me, show, seen), "Then it is the same vendor. They keep the booth.";
    if (op === "no") return `${notThem(me, show, seen)} The old invitation does not work any more.`;
    if (is) return sayWhoLineIs(me, show, seen, Number(is[1])), Number(is[1]) ? "Then they count as joined." : "Then they do not count for this line.";
    if (back) return putLineBack(me, show, { ...seen, is: Number(back[2]), used: Number(back[3] ?? 0), code: back[4] }, Number(back[1])), "The line is back, with everything it said.";
    if (op === "remove") { went = changeLine(me, show, seen, null); return "Taken off your list. Nobody’s table changed."; }
    const swap = op.startsWith("swap ");
    changeLine(me, show, seen, { booth: str(form.get("booth"), 200), name: str(form.get("name"), 400) }, swap ? op.slice(5) : op.startsWith("both ") ? op : "");
    return swap ? "Swapped on your list. Every other line is as it was." : "Line saved. Every other line is as it was.";
  });
  return done.error ? done : { ...done, at: "paper-count", ...(op === "no" && { way: { op: "new", label: "", note: "" } }), ...(went >= 0 && { way: { op: `back ${went}`, label: "Put it back", note: "" } }) };
}
/** Somebody who signed up and is not on it, with the name and the number they have. */
export async function addLineAction(showId: number, tableId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const done = await run(form, (me) => addLine(me, toId(showId) ?? 0, toId(tableId) ?? 0));
  return done.error ? done : { ...done, at: "paper-count" };
}
export async function lastPaperAction(showId: number, yes: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => { const n = takeLastPaper(me, toId(showId) ?? 0, yes === true); return n ? `${plural(n, "line")} saved. Only you see them.` : "Then not. You can paste a new list any time."; });
}
export async function dropPaperAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => (deletePaper(me, toId(showId) ?? 0), "Your list is deleted."));
}
