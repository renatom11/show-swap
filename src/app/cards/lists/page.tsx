import type { Metadata } from "next";
import Link from "@/components/Link";
import { plural } from "@/components/format";
import { EmptyState, Input, Notice, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listLists } from "@/lib/data";
import { ActionForm } from "../_components/ActionForm";
import type { RouteProps } from "../_lib/options";
import { createListAction } from "./actions";

export const metadata: Metadata = { title: "My lists" };

export default async function ListsPage({ searchParams }: RouteProps) {
  const user = await requireUser("/cards/lists");
  const { deleted } = await searchParams;
  const lists = listLists(user.id);
  return (
    <div className="page max-w-3xl!">
      <p className="mb-1 text-sm"><Link href="/cards" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My cards</Link></p>
      <PageHeader
        title="Lists"
        subtitle="A list is a set of cards you bring to shows, like “Show stock” or “Vintage binder”. Make it once, then drop the whole list into your case at each show."
      />
      {deleted && <Notice tone="success" className="mb-4">List deleted. The cards are still in your collection.</Notice>}

      <Panel title="Make a list" className="mb-6">
        <ActionForm action={createListAction} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <Input label="Name" name="name" required maxLength={80} placeholder="Show stock" />
          <SubmitButton pendingLabel="Making…">Make list</SubmitButton>
        </ActionForm>
      </Panel>

      {lists.length === 0 ? (
        <EmptyState title="No lists yet">
          Name a list above. Then go to My cards, tick the cards you want and choose “To a list”.
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {lists.map((l) => (
            <li key={l.id} className="relative flex items-center justify-between gap-4 rounded-xl border border-line bg-surface p-4 hover:border-line-strong has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus">
              <h2 className="type-title min-w-0 text-lg wrap-break-word">
                <Link href={`/cards/lists/${l.id}`} className="outline-none after:absolute after:inset-0">{l.name}</Link>
              </h2>
              <span className="type-number shrink-0 rounded bg-sunken px-2 py-0.5">{plural(l.card_count, "card")}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
