import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import { ROUTES } from "@/components/routes";
import { Button, PageHeader, Panel } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { HandoverCodeForm } from "./HandoverCodeForm";
import { KeepCards } from "./KeepCards";
import { waitingHolds } from "./holds";

export const metadata: Metadata = { title: "Add a card you just bought" };

async function HandoverPage() {
  const user = await getCurrentUser();
  const waiting = await waitingHolds();
  const next = `?next=${encodeURIComponent(ROUTES.handover)}`;
  return (
    <div className="page-narrow">
      <PageHeader title="Add a card you just bought" subtitle="The vendor marks it sold and shows you a code. The card lands in your collection complete, with its passport." />
      {waiting.length > 0 && (user ? <KeepCards /> : (
        <Panel title={waiting.length === 1 ? "A card is waiting for you" : `${waiting.length} cards are waiting for you`} className="mb-6">
          <ul className="list-disc pl-5">{waiting.map((h) => <li key={h.hold} className="wrap-anywhere">{h.title}</li>)}</ul>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button href={ROUTES.signUp + next}>Create an account</Button>
            <Button href={ROUTES.signIn + next} variant="secondary">Sign in</Button>
          </div>
        </Panel>
      ))}
      <Panel><HandoverCodeForm /></Panel>
    </div>
  );
}

export default withWordAlong(HandoverPage);
