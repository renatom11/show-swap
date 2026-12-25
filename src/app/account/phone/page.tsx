import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/ui";
import { ROUTES } from "@/components/routes";
import Link from "@/components/Link";
import { requireUser } from "@/lib/auth";
import { isDemoAccount } from "@/lib/data";
import { ShowCode } from "./ShowCode";

export const metadata: Metadata = { title: "Use another phone", robots: { index: false } };

export default async function UsePhonePage() {
  const user = await requireUser(ROUTES.usePhone);
  return (
    <div className="page-narrow">
      <PageHeader title="Use another phone" subtitle={<>Sign in on a new or borrowed phone as <b className="text-ink wrap-anywhere">{user.name}</b>, without typing your password.</>} />
      <Panel>{isDemoAccount(user.email) ? <p>This is a demo account that visitors share, so it can’t be passed on from here. With an account of your own you can.</p> : <ShowCode />}</Panel>
      <p className="mt-4"><Link href={ROUTES.account} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Back to your account</Link></p>
    </div>
  );
}
