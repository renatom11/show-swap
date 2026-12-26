"use server";
// The way in for somebody behind a table: one form that makes the account and the table together. Called by the form's own code and not as its
// `action`, so that what was typed is still there when the signal goes (./StartForm.tsx).
import { plainText } from "@/lib/plain-text";
import { revalidatePath } from "next/cache";
import { carryEye } from "@/app/_lib/eye";
import { carryKept } from "@/app/_lib/taste";
import { canHelp, failure } from "@/app/cards/_lib/server";
import { AuthError, MIN_PASSWORD_LENGTH, getCurrentUser, signIn, signUp } from "@/lib/auth";
import { BoothTakenError, ClosedHereError, NameTakenError, OtherTableError, joinUnder, getRegistration, getShowOnly, offerSpareKey, assertTableFree, openInvited } from "@/lib/data";
import { showPhase } from "@/lib/format";

export interface Start { booth: string; name: string; email: string; password: string; /** Their name is another table's already, and `name` is the one they take instead. */ rename?: boolean; /** The code of the link they came by (src/lib/data/invited.ts). */ invite?: string }
export interface Started { ok?: true; error?: string; field?: keyof Start; /** Another vendor has that booth: their page, where it can be reported. */ taken?: string; /** They can go on without a number. */ free?: true; /** The show whose organizer can help. */ organizer?: number }

const said = (v: unknown, max: number) => (typeof v === "string" ? plainText(v).trim().slice(0, max) : "");
export async function startAction(slug: string, input: Start): Promise<Started> {
  const show = getShowOnly(said(slug, 100));
  if (!show) return { error: "That show is no longer listed." };
  if (showPhase(show) === "past") return { error: "This show is over." };
  const invite = said(input?.invite, 16), booth = said(input?.booth, 20), name = said(input?.name, 81), email = said(input?.email, 200), password = typeof input?.password === "string" ? input.password : "";
  try {
    let user = await getCurrentUser();
    if (show.called_off && !(user && getRegistration(user.id, show.id))) return { error: "The organizer has called this show off, so nobody can join it now." };
    if (!user) {
      if (!name || name.length > 80) return { field: "name", error: "Enter your name or your shop’s name." };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { field: "email", error: "Enter a valid email address." };
      if (password.length < MIN_PASSWORD_LENGTH) return { field: "password", error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` };
      // Before there is an account: a wrong number is quickly put right.
      assertTableFree(show, name, booth, invite);
      try {
        user = await signUp({ name, email, password });
        offerSpareKey(user.id);
      } catch (e) {
        // Two taps, or the answer to the first got lost: the account is there, and so is its password.
        if (!(e instanceof AuthError) || !/email/i.test(e.message)) throw e;
        user = await signIn(email, password).catch((err) => { if (err instanceof AuthError) throw new AuthError("That email has an account already, with another password. Sign in instead."); throw err; });
      }
      await carryKept(user.id);
      await carryEye(user);
    }
    if (!getRegistration(user.id, show.id)) {
      const me = user.id;
      joinUnder(me, input?.rename === true ? name.slice(0, 80) : "", () => openInvited(me, show.id, booth, invite));
    }
  } catch (e) {
    if (e instanceof NameTakenError) return { field: "name", error: `${e.message}.`, taken: `/shows/${show.slug}/vendors/${e.holder.show_vendor_id}` };
    if (e instanceof OtherTableError) return { field: "name", error: `${e.message}.` };
    const organizer = canHelp(e, show, (await getCurrentUser())?.id);
    if (e instanceof ClosedHereError) return { field: e.what, error: e.message, organizer, ...(e.what === "booth" && { free: true }) };
    if (e instanceof BoothTakenError) return { field: "booth", error: e.message, free: true, organizer, taken: `/shows/${show.slug}/vendors/${e.holder.show_vendor_id}` };
    return { error: failure(e).message.replace(/([^.?!])$/, "$1.") };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
