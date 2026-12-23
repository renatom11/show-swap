"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser, signOut } from "@/lib/auth";
import { AuthError, ValidationError, deleteAccount, updateProfile } from "@/lib/data";
import type { FormState as ActionState } from "../cards/_lib/options";
import { text, type FormState } from "../_lib/form";

export async function signOutAction(): Promise<void> {
  await signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

export type ProfileState = FormState<"name" | "bio">;

export async function updateProfileAction(_prev: ProfileState, form: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/account");
  const values = { name: text(form, "name"), bio: text(form, "bio") };
  if (!values.name) return { values, errors: { name: "Enter a name" } };
  if (values.name.length > 80) return { values, errors: { name: "Keep the name under 80 characters" } };
  if (values.bio.length > 500) return { values, errors: { bio: "Keep the bio under 500 characters" } };
  try {
    updateProfile(user.id, values);
  } catch (e) {
    if (e instanceof ValidationError) return { values, message: e.message };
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
