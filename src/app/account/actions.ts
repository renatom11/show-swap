"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser, signOut } from "@/lib/auth";
import { ValidationError, updateProfile } from "@/lib/data";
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
