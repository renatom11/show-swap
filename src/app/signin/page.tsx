import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ROUTES } from "@/components/routes";
import { PageHeader, Panel } from "@/components/ui";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { one } from "../_lib/form";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const rawNext = one((await searchParams).next);
  const next = safeNext(rawNext);
  if (await getCurrentUser()) redirect(next);
  const signUpHref = rawNext && next === rawNext ? `${ROUTES.signUp}?next=${encodeURIComponent(next)}` : ROUTES.signUp;
  return (
    <div className="page-narrow">
      <PageHeader title="Sign in" subtitle={next !== "/" ? "Sign in to keep going." : undefined} />
      <Panel>
        <SignInForm next={next} />
      </Panel>
      <p className="mt-5 text-center">
        New here?{" "}
        <Link href={signUpHref} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
          Create an account
        </Link>
      </p>
    </div>
  );
}
