import type { ReactNode } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { Panel, SubmitButton } from "@/components/ui";
import { endingOf } from "@/lib/data";
import type { Show } from "@/lib/types";
import { endShowAction } from "../../actions";

/** The last thing on the organizer's page: the show does not take place. What it does is said before it happens (src/lib/data/end-show.ts). */
export function EndShow({ userId, show }: { userId: number; show: Show }) {
  const end = endingOf(userId, show.id);
  if (!end) return null;
  if (end.off) {
    return (
      <Panel title="This show is called off" className="mt-6">
        <p className="mb-4 text-muted">Every page of it says so, and nobody can join or ask for a hold. Tables, cards and holds are as they were. If you put it back on, everybody who was told is told again.</p>
        <ActionForm action={endShowAction.bind(null, show.id, "on")}><SubmitButton variant="secondary" pendingLabel="One moment…">It takes place after all</SubmitButton></ActionForm>
      </Panel>
    );
  }
  const drop = end.tables === 0, n = plural(end.tables, "vendor");
  return (
    <Panel title="Not taking place?" className="mt-6">
      {!drop && <Ask label="Call the show off" button="Call it off" action={endShowAction.bind(null, show.id, "off")}>
        {n} with a table here and everybody who is going or has a hold here read that you called it off. Every page of the show says so, and nobody can join or ask for a hold. Nothing is deleted, and you can put it back on.
      </Ask>}
      {drop && <Ask label="Delete the show" button="Delete it for good" action={endShowAction.bind(null, show.id, "delete")}>
        Nobody else has a table here. The show, its map and its link are gone for good. If you have a table here yourself, its case goes too, and your cards stay in your collection. Whoever said they are going is told.
      </Ask>}
    </Panel>
  );
}
function Ask({ label, button, action, children }: { label: string; button: string; action: Parameters<typeof ActionForm>[0]["action"]; children: ReactNode }) {
  return (
    <details>
      <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4">{label}</summary>
      <ActionForm action={action} className="mt-2">
        <p className="mb-4">{children}</p>
        <SubmitButton variant="danger" pendingLabel="One moment…">{button}</SubmitButton>
      </ActionForm>
    </details>
  );
}
