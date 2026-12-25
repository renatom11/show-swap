import type { Metadata } from "next";
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import { ROUTES } from "@/components/routes";
import { PageHeader, Panel } from "@/components/ui";
import { MIN_PASSWORD_LENGTH, getCurrentUser, safeNext } from "@/lib/auth";
import { one } from "../_lib/form";
import { SignUpForm } from "./SignUpForm";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const rawNext = one((await searchParams).next);
  const next = safeNext(rawNext);
  if (await getCurrentUser()) redirect(next);
  const signInHref = rawNext && next === rawNext ? `${ROUTES.signIn}?next=${encodeURIComponent(next)}` : ROUTES.signIn;
  // They tapped "Ask them to hold it": this is a step of that, and the page says so.
  const hold = /^\/shows\/[a-z0-9-]+\/cards\/\d+#hold$/.test(next);
  return (
    <div className="page-narrow">
      {hold ? <PageHeader title="First, who is asking?" subtitle="The vendor sees your name with the hold. Then you are back at the card to ask for it. Free." />
        : <PageHeader title="Create an account" subtitle="One account to look for cards, to have a table and to run a show." />}
      <Panel>
        <SignUpForm next={next} minPassword={MIN_PASSWORD_LENGTH} />
      </Panel>
      <p className="mt-4 flex flex-wrap justify-center gap-x-6">
        <Link href={ROUTES.whoSees} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Who sees what</Link>
        <Link href={`${ROUTES.whoSees}#children`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Here for a child?</Link>
      </p>
      <p className="mt-1 text-center">
        Already have an account?{" "}
        <Link href={signInHref} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}
