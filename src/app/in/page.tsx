import type { Metadata } from "next";
import { MIN_PASSWORD_LENGTH, getCurrentUser } from "@/lib/auth";
import { siteContact } from "@/lib/ways-in/contact";
import { GetIn } from "./GetIn";

// Nothing of a code or a link is known here: they stand behind the #, which a browser keeps to itself.
export const metadata: Metadata = { title: "Can’t get in?", robots: { index: false }, referrer: "no-referrer" };

export default async function GetInPage() {
  const user = await getCurrentUser();
  return <div className="page-narrow"><GetIn contact={siteContact()} as={user?.name ?? ""} min={MIN_PASSWORD_LENGTH} /></div>;
}
