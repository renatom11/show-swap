"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, getInWithKey, getInWithLink } from "@/lib/auth";
import { failure } from "../cards/_lib/server";
import { text } from "../_lib/form";

export interface NewWay { error?: string; email?: string; /** They are in. The new spare key, on its way to the screen this once. */ key?: string }

/** A new password, with the spare key or with a link from the owner of the site. Then they are signed in here, and nowhere else. */
export async function getInAction(_prev: NewWay, form: FormData): Promise<NewWay> {
  const said = (name: string) => { const v = form.get(name); return typeof v === "string" ? v : ""; };
  const user = await getCurrentUser(), email = text(form, "email"), link = said("link");
  // Forgot the password and still signed in: fine for this account, and nobody is moved into another one. Says nothing about the email that was typed.
  if (user && (link || user.email !== email.toLowerCase())) return { email, error: `You are signed in as ${user.name} on this device. Sign out first` };
  let key: string;
  try {
    key = link ? await getInWithLink(link, said("password")) : await getInWithKey(email, said("key"), said("password"));
  } catch (e) {
    return { email, error: failure(e).message };
  }
  revalidatePath("/", "layout");
  return { key };
}
