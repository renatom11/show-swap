"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthError, getCurrentUser, safeNext, signIn } from "@/lib/auth";
import { text, type FormState } from "../_lib/form";

export type SignInState = FormState<"email" | "password">;

export async function signInAction(_prev: SignInState, form: FormData): Promise<SignInState> {
  const next = safeNext(text(form, "next"));
  if (await getCurrentUser()) redirect(next);
  const email = text(form, "email");
  const raw = form.get("password");
  const password = typeof raw === "string" ? raw : "";
  // The password is never sent back.
  const values = { email };
  const errors: SignInState["errors"] = {};
  if (!email) errors.email = "Enter your email";
  if (!password) errors.password = "Enter your password";
  if (errors.email || errors.password) return { values, errors };
  try {
    await signIn(email, password);
  } catch (e) {
    if (e instanceof AuthError) return { values, message: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(next);
}
