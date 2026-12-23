import type { Metadata } from "next";
import { ROUTES } from "@/components/routes";
import { Button, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { signOutAction } from "./actions";
import { ProfileForm } from "./ProfileForm";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser(ROUTES.account);
  return (
    <div className="page-narrow">
      <PageHeader title="Account" subtitle={<>Signed in as <b className="break-all text-ink">{user.email}</b></>} />
      <div className="space-y-4">
        <Panel title="Profile">
          <ProfileForm name={user.name} bio={user.bio} />
        </Panel>
        <Panel title="Your stuff">
          <div className="flex flex-wrap gap-3">
            <Button href={ROUTES.myCards} variant="secondary">My cards</Button>
            <Button href={ROUTES.myShows} variant="secondary">My shows</Button>
            <Button href={ROUTES.newShow} variant="secondary">List a show</Button>
            <Button href={ROUTES.eyes} variant="secondary">Second looks</Button>
            <Button href={ROUTES.taste} variant="secondary">What ShowSwap thinks you like</Button>
          </div>
        </Panel>
        <Panel title="Sign out">
          <p className="mb-4 text-muted">You’ll need your email and password to get back in.</p>
          <form action={signOutAction}>
            <SubmitButton variant="secondary" pendingLabel="Signing out…">Sign out</SubmitButton>
          </form>
        </Panel>
      </div>
    </div>
  );
}
