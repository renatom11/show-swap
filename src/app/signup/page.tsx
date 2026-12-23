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
  return (
    <div className="page-narrow">
      <PageHeader title="Create an account" subtitle="One account to look for cards, to have a table and to run a show." />
      <Panel>
        <SignUpForm next={next} minPassword={MIN_PASSWORD_LENGTH} />
      </Panel>
      <p className="mt-5 text-center">
        Already have an account?{" "}
        <Link href={signInHref} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}
