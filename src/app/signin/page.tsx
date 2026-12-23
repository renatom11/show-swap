import type { Metadata } from "next";
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import { ROUTES } from "@/components/routes";
import { PageHeader, Panel } from "@/components/ui";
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
      <PageHeader title="Sign in" subtitle={demo ? `As ${demo.name}, ${demo.who}. The password is the one you were given with the link to this demo.` : next !== "/" ? "Sign in to keep going." : undefined} />
      <Panel>
        <SignInForm next={next} email={demo?.email} />
      </Panel>
      <p className="mt-5 text-center">
        {demo ? "No password?" : "New here?"}{" "}
        <Link href={signUpHref} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
          Create an account
        </Link>
      </p>
    </div>
  );
}
