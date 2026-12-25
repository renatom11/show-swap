import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROUTES } from "@/components/routes";
import Link from "@/components/Link";
import { Button, Notice, PageHeader, Panel } from "@/components/ui";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { demoDoor } from "@/lib/demo/site";
import { one } from "../_lib/form";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const rawNext = one(sp.next);
  const demo = demoDoor(one(sp.as));
  const next = safeNext(rawNext);
  const user = await getCurrentUser();
  // On the demo, a door to one of its accounts may be opened from inside another account. It says what that does, and asks for the password.
  if (user && (!demo || user.email === demo.email)) redirect(next);
  const signUpHref = rawNext && next === rawNext ? `${ROUTES.signUp}?next=${encodeURIComponent(next)}` : ROUTES.signUp;
  return (
    <div className="page-narrow">
      <PageHeader title="Sign in" subtitle={demo ? `As ${demo.name}, ${demo.who}. The password is the one you were given with the link to this demo.` : next !== "/" ? "This part takes a free account." : undefined} />
      {user && <Notice className="mb-4">You are signed in as <b className="wrap-anywhere">{user.name}</b>. Signing in here signs you out of that account on this device. Nothing in it changes. <Link href="/" className="font-bold underline underline-offset-4">Stay signed in</Link></Notice>}
      <Panel>
        <SignInForm next={next} email={demo?.email} instead={user !== null} />
        {!demo && <p className="mt-3 text-center"><Link href={ROUTES.getIn} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Can’t get in?</Link></p>}
      </Panel>
      {/* Most people who are sent here from "List a show" or "Set up your case" have no account yet. */}
      {!user && (
        <>
          <p className="mt-6 mb-2 text-center">{demo ? "No password?" : "New here?"}</p>
          <Button href={signUpHref} variant="secondary" size="lg" block>Create an account</Button>
        </>
      )}
    </div>
  );
}
