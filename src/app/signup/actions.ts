"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthError, MIN_PASSWORD_LENGTH, getCurrentUser, safeNext, signUp } from "@/lib/auth";
import { offerSpareKey } from "@/lib/data";
import { text, type FormState } from "../_lib/form";
import { carryEye } from "../_lib/eye";
import { carryKept } from "../_lib/taste";

export type SignUpState = FormState<"name" | "email" | "password">;

export async function signUpAction(_prev: SignUpState, form: FormData): Promise<SignUpState> {
  const next = safeNext(text(form, "next"));
  if (await getCurrentUser()) redirect(next);
  const name = text(form, "name");
  const email = text(form, "email");
  const raw = form.get("password");
  const password = typeof raw === "string" ? raw : "";
  // The password is never sent back.
  const values = { name, email };
  const errors: SignUpState["errors"] = {};
  if (!name) errors.name = "Enter your name or your shop’s name";
  else if (name.length > 80) errors.name = "Keep the name under 80 characters";
  if (!email) errors.email = "Enter your email";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address";
  if (password.length < MIN_PASSWORD_LENGTH) errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters`;
  if (errors.name || errors.email || errors.password) return { values, errors };
  try {
    const user = await signUp({ name, email, password });
    // The start page says it itself.
    if (next !== "/") offerSpareKey(user.id);
    // What they said in the warm-up before they had an account.
    await carryKept(user.id);
    await carryEye(user);
  } catch (e) {
    if (e instanceof AuthError) {
      if (e.about === "name") return { values, errors: { name: e.message } };
      return /email/i.test(e.message) ? { values, errors: { email: e.message } } : { values, message: e.message };
    }
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(next);
}
