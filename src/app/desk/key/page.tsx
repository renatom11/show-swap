import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { Input, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { atDesk, requireUser } from "@/lib/auth";
import { claimAction } from "../actions";

export const metadata: Metadata = { title: "Owner’s key", robots: { index: false } };

/** The same page for everybody who is signed in: it does not say whether there is an owner, or who. */
export default async function DeskKeyPage() {
  const user = await requireUser("/desk/key");
  if (await atDesk()) redirect("/desk");
  return (
    <div className="page-narrow">
      <PageHeader title="Owner’s key" subtitle={<>Signed in as <b className="break-all text-ink">{user.email}</b></>} />
      <Panel>
        <ActionForm action={claimAction} className="space-y-4">
          <Input name="key" type="password" label="Key" autoComplete="off" required maxLength={500} hint="The key from the site’s own settings. You type it once for this account, and once more on a device that you got into without your password." />
          <SubmitButton pendingLabel="Checking…">Continue</SubmitButton>
        </ActionForm>
      </Panel>
    </div>
  );
}
