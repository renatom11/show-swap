import type { Metadata } from "next";
import { Forget } from "@/components/told/Forget";
import { Button, EmptyState } from "@/components/ui";

export const metadata: Metadata = { title: "Account deleted", robots: { index: false } };

export default function DeletedPage() {
  return (
    <div className="page-narrow">
      <Forget />
      <EmptyState title="Your account is deleted" action={<Button href="/shows">Look at the shows</Button>}>You are signed out. You can still look around, and sign up again whenever you like.</EmptyState>
    </div>
  );
}
