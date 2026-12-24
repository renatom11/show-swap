"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError, SESSION_COOKIE, deleteSession, getCurrentUser, safeNext, signIn } from "@/lib/auth";
import { isDemoDoor } from "@/lib/demo/site";
import { text, type FormState } from "../_lib/form";
import { carryEye } from "../_lib/eye";
import { carryKept } from "../_lib/taste";

export type SignInState = FormState<"email" | "password">;

export async function signInAction(_prev: SignInState, form: FormData): Promise<SignInState> {
  const next = safeNext(text(form, "next"));
  const email = text(form, "email");
  // Out of one account and into another in one go: only into the demo's own, and only from the page that says so (./page.tsx).
  const instead = text(form, "instead") === "1" && isDemoDoor(email);
  if (!instead && (await getCurrentUser())) redirect(next);
  const raw = form.get("password");
  const password = typeof raw === "string" ? raw : "";
  // The password is never sent back.
  const values = { email };
  const errors: SignInState["errors"] = {};
  if (!email) errors.email = "Enter your email";
  if (!password) errors.password = "Enter your password";
  if (errors.email || errors.password) return { values, errors };
  try {
    const before = instead ? (await cookies()).get(SESSION_COOKIE)?.value : undefined;
    const user = await signIn(email, password);
    deleteSession(before);
    // What they said in the warm-up before signing in.
    await carryKept(user.id);
    await carryEye(user);
  } catch (e) {
    if (e instanceof AuthError) return { values, message: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(next);
}
