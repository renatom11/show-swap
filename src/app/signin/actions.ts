"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthError, getCurrentUser, safeNext, signIn } from "@/lib/auth";
import { text, type FormState } from "../_lib/form";
import { carryKept } from "../_lib/taste";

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
    const user = await signIn(email, password);
    // What they said in the warm-up before signing in.
    await carryKept(user.id);
  } catch (e) {
    if (e instanceof AuthError) return { values, message: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(next);
}
