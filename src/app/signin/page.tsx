import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROUTES } from "@/components/routes";
import { Button, PageHeader, Panel } from "@/components/ui";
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
  if (await getCurrentUser()) redirect(next);
  const signUpHref = rawNext && next === rawNext ? `${ROUTES.signUp}?next=${encodeURIComponent(next)}` : ROUTES.signUp;
  return (
    <div className="page-narrow">
      <PageHeader title="Sign in" subtitle={demo ? `As ${demo.name}, ${demo.who}. The password is the one you were given with the link to this demo.` : next !== "/" ? "This part takes a free account." : undefined} />
      <Panel>
        <SignInForm next={next} email={demo?.email} />
      </Panel>
      {/* Most people who are sent here from "List a show" or "Set up your case" have no account yet. */}
      <p className="mt-6 mb-2 text-center">{demo ? "No password?" : "New here?"}</p>
      <Button href={signUpHref} variant="secondary" size="lg" block>Create an account</Button>
    </div>
  );
}
