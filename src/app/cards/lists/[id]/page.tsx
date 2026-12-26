import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { plural } from "@/components/format";
import { Button, EmptyState, Input, PageHeader, Panel, Select, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { NotAllowedError, NotFoundError, getList, listMyShows, ownValues, nowIso } from "@/lib/data";
import { formatDateRange, showPhase } from "@/lib/format";
import { ActionForm } from "../../_components/ActionForm";
import { LOCATION_OPTIONS, toId, type RouteProps } from "../../_lib/options";
import { deleteListAction, renameListAction, applyListAtShowAction } from "../actions";
import { ListCards } from "./ListCards";

function load(userId: number, id: string) {
  try {
    return getList(userId, toId(id) ?? 0);
  } catch (e) {
    // Someone else's list looks the same as a missing one.
    if (e instanceof NotFoundError || e instanceof NotAllowedError) return null;
    throw e;
  }
}

export async function generateMetadata({ params }: RouteProps<"id">): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser(`/cards/lists/${id}`);
  return { title: load(user.id, id)?.list.name ?? "List not found" };
}

export default async function ListPage({ params }: RouteProps<"id">) {
  const { id } = await params;
  const user = await requireUser(`/cards/lists/${id}`);
  const found = load(user.id, id);
  if (!found) notFound();
  const { list, cards } = found;
  const values = ownValues(cards.map((c) => c.id), user.id);
  const today = nowIso();
  const shows = listMyShows(user.id).filter((s) => showPhase(s, today) !== "past");

  return (
    <div className="page max-w-4xl!">
      <p className="mb-1 text-sm"><Link href="/cards/lists" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Lists</Link></p>
      <PageHeader title={list.name} subtitle={plural(cards.length, "card")} actions={<Button href={`/cards?list=${list.id}`} variant="secondary">Edit these in My cards</Button>} />

      <Panel title="Use this list at a show" className="mb-6">
        {cards.length === 0 ? (
          <p className="text-muted">Add cards to the list first.</p>
        ) : shows.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 basis-56 text-muted">You are not signed up for an upcoming show. Join one, then put this whole list in your case in one step.</p>
            <Button href="/my-shows">Find a show</Button>
          </div>
        ) : (
          <ActionForm action={applyListAtShowAction.bind(null, list.id)} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start">
            <Select label="Show" name="show" options={shows.map((s) => ({ value: String(s.id), label: `${s.name} (${formatDateRange(s.starts_on, s.ends_on)})` }))} />
            <Select
              label="Where will the cards be?" name="location" options={LOCATION_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              hint="You can move single cards afterwards. Cards already in the case are left as they are."
            />
            <SubmitButton pendingLabel="Adding…" className="md:mt-[1.625rem]">Add {plural(cards.length, "card")} to the case</SubmitButton>
          </ActionForm>
        )}
      </Panel>

      {cards.length === 0 ? (
        <EmptyState title="This list is empty" action={<Button href="/cards">Go to my cards</Button>}>
          In My cards, tick the cards you want, choose “To a list” and pick this list.
        </EmptyState>
      ) : (
        <ListCards
          listId={list.id}
          cards={cards.map((c) => ({
            id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year,
            variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade,
            image_url: c.image_url, intent: c.intent, value: values[c.id],
          }))}
        />
      )}

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Panel title="Rename">
          <ActionForm action={renameListAction.bind(null, list.id)} className="grid gap-3">
            <Input label="List name" name="name" defaultValue={list.name} key={list.name} required maxLength={80} />
            <div><SubmitButton variant="secondary" pendingLabel="Saving…">Save name</SubmitButton></div>
          </ActionForm>
        </Panel>
        <Panel title="Delete">
          <details>
            <summary className="font-bold text-danger-text">Delete this list</summary>
            <ActionForm action={deleteListAction.bind(null, list.id)} className="mt-3 space-y-3">
              <p>Only the list goes. The cards stay in your collection and in any show case.</p>
              <SubmitButton variant="danger" pendingLabel="Deleting…">Yes, delete the list</SubmitButton>
            </ActionForm>
          </details>
        </Panel>
      </div>
    </div>
  );
}
