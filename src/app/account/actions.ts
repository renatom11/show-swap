"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { readChannel } from "@/lib/channel";
import { getCurrentUser, sessionToken, signOut } from "@/lib/auth";
import { AuthError, ClosedHereError, ValidationError, changePassword, deleteAccount, makeSpareKey, setChannel, signOutOthers, updateProfile } from "@/lib/data";
import type { FormState as ActionState } from "../cards/_lib/options";
import { failure } from "../cards/_lib/server";
import { text, type FormState } from "../_lib/form";

export async function signOutAction(): Promise<void> {
  await signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

/** `organizer`: the show whose organizer can help with a name that is closed there. */
export type ProfileState = FormState<"name" | "bio" | "channel"> & { organizer?: number };

export async function updateProfileAction(_prev: ProfileState, form: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/account");
  const values = { name: text(form, "name"), bio: text(form, "bio"), ...(form.has("channel") && { channel: text(form, "channel") }) };
  if (!values.name) return { values, errors: { name: "Enter a name" } };
  if (values.name.length > 80) return { values, errors: { name: "Keep the name under 80 characters" } };
  if (values.bio.length > 500) return { values, errors: { bio: "Keep the bio under 500 characters" } };
  try {
    if (values.channel && !readChannel(values.channel)) return { values, errors: { channel: "That is not a link to a channel on one of these sites. Open your channel there and copy its address." } };
    updateProfile(user.id, { name: values.name, bio: values.bio });
    if (values.channel !== undefined) setChannel(user.id, values.channel);
  } catch (e) {
    if (e instanceof ValidationError) return { values, message: e.message, organizer: e instanceof ClosedHereError ? e.at : undefined };
    throw e;
  }
  revalidatePath("/", "layout");
  return { values, ok: true, message: "Saved" };
}

/** For good. The password is asked for again, and never sent back. */
export async function deleteAccountAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/account");
  const password = form.get("password");
  try {
    deleteAccount(user.id, typeof password === "string" ? password : "");
  } catch (e) {
    if (e instanceof ValidationError || e instanceof AuthError) return { error: e.message };
    throw e;
  }
  await signOut();
  revalidatePath("/", "layout");
  redirect("/account/deleted");
}

/** `key`: a new spare key, on its way to the screen this once. No password ever goes back. */
export interface GetInState { error?: string; message?: string; key?: string }
const word = (form: FormData, name: string) => { const v = form.get(name); return typeof v === "string" ? v : ""; };
async function own(work: (userId: number, session: string) => GetInState): Promise<GetInState> {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/account");
  let out: GetInState;
  try {
    out = work(user.id, await sessionToken());
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/account");
  return out;
}
export async function changePasswordAction(_prev: GetInState, form: FormData): Promise<GetInState> {
  return own((me, session) => ({ message: "Your password is changed. All your other devices are signed out.", key: changePassword(me, session, word(form, "old"), word(form, "password")) }));
}
export async function spareKeyAction(_prev: GetInState, form: FormData): Promise<GetInState> {
  return own((me) => ({ key: makeSpareKey(me, word(form, "password")) }));
}
export async function signOutOthersAction(): Promise<GetInState> {
  return own((me, session) => { const n = signOutOthers(me, session); return { message: n === 0 ? "No other device was signed in." : n === 1 ? "One other device is signed out." : `${n} other devices are signed out.` }; });
}
